/**
 * Owns save acknowledgement, protected drafts and pending layout controls.
 * Export: createLayoutEditSession supplies save, discard and teardown actions.
 * @example const session = createLayoutEditSession(options); await session.save();
 * @param {object} options State, persistence, rendering and lifetime callbacks.
 * @returns {object} One editor's save and discard lifecycle.
 */
import { stageLayoutReset } from "./layout-save.js";
import { showToast } from "../toast.js";
import { freezeLayoutControls } from "./save-controls.js";

export function createLayoutEditSession({
    state,
    i18n,
    saveLayoutByKey,
    cloneLayoutData,
    initialize,
    render,
    endEditMode,
    getControls,
    isMounted,
    log,
}) {
    let disposed = false;
    let releaseControls = null;
    let feedbackKey = null;
    let dismissFeedbackToast = null;

    function dismissFeedback() {
        const dismiss = dismissFeedbackToast;
        dismissFeedbackToast = null;
        dismiss?.();
    }

    function syncControls() {
        const mounted = !disposed && isMounted();
        if (!mounted || !state.editing) dismissFeedback();
        if (disposed || !state.editing) feedbackKey = null;
        releaseControls?.();
        releaseControls =
            state.savePending && mounted
                ? freezeLayoutControls({
                      ...getControls(),
                      label: i18n.translate("ui.reuse.saving"),
                  })
                : null;
        if (feedbackKey && mounted) {
            const message = i18n.translate(feedbackKey);
            feedbackKey = null;
            dismissFeedback();
            dismissFeedbackToast = showToast(message, { variant: "error" });
        }
    }

    async function save() {
        if (disposed || state.savePending || !state.editing) return;
        feedbackKey = null;
        dismissFeedback();
        const metadata = {
            component: "page-composer",
            operation: "saveLayout",
            preferenceKey: state.preferenceKey,
        };
        state.savePending = true;
        let submittedLayout;
        let profiles;
        let failure;
        let requested = false;
        let acknowledged = false;
        try {
            syncControls();
            submittedLayout = cloneLayoutData(state.layout);
            metadata.columns = state.gridColumns;
            log?.("info", "Layout save submitted.", metadata);
            requested = true;
            profiles = await saveLayoutByKey(
                state.preferenceKey,
                state.layoutProfiles,
                metadata.columns,
                submittedLayout,
            );
            acknowledged = profiles != null;
        } catch (error) {
            failure = error;
        }
        if (disposed) return;
        state.savePending = false;
        syncControls();
        if (!acknowledged) {
            const outcome =
                failure?.layoutSaveOutcome ??
                (requested ? "unknown" : "preparation");
            log?.("error", "layout_save_was_not_acknowledged", {
                ...metadata,
                outcome,
                status: failure?.httpStatus,
            });
            feedbackKey =
                outcome === "rejected" || outcome === "preparation"
                    ? "ui.reuse.layout_save_rejected"
                    : outcome === "unavailable"
                      ? "ui.reuse.layout_save_unavailable"
                      : "ui.reuse.layout_save_unconfirmed";
            syncControls();
            return;
        }
        state.layoutProfiles = profiles;
        state.layout = cloneLayoutData(submittedLayout);
        state.layoutSnapshot = cloneLayoutData(submittedLayout);
        state.editing = false;
        endEditMode();
        log?.("info", "Layout save acknowledged.", metadata);
        if (isMounted()) render();
    }

    function reset() {
        if (disposed || state.savePending || !state.editing) return;
        feedbackKey = null;
        dismissFeedback();
        try {
            stageLayoutReset({ state, initialize, render });
        } catch (error) {
            log?.("error", "layout_reset_preparation_failed", {
                component: "page-composer",
                operation: "resetLayout",
                preferenceKey: state.preferenceKey,
                outcome: "preparation",
                errorName: error?.name,
            });
            feedbackKey = "ui.reuse.layout_reset_failed";
            syncControls();
        }
    }

    function discard() {
        if (disposed || state.savePending || !state.editing) return;
        feedbackKey = null;
        dismissFeedback();
        state.layout = cloneLayoutData(state.layoutSnapshot);
        state.editing = false;
        endEditMode();
        if (isMounted()) render();
    }

    function destroy() {
        if (disposed) return;
        disposed = true;
        feedbackKey = null;
        dismissFeedback();
        releaseControls?.();
        releaseControls = null;
        state.savePending = false;
        if (state.editing) {
            state.editing = false;
            endEditMode();
        }
    }

    return { save, reset, discard, syncControls, destroy };
}
