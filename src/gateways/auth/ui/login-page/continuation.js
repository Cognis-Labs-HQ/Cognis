import {
    getPendingLoginAttempt,
    cancelPendingLoginAttempt,
} from "../login-client.js";

const resumeFlow = "auth:loginContinuation:resume";
const cancelFlow = "auth:loginContinuation:cancel";

const activeFlowScopes = new WeakMap();

function registerContinuationFlows(ctx) {
    const removers = [];
    const dispose = () => {
        for (const remove of removers.splice(0).reverse()) remove();
    };
    try {
        removers.push(ctx.registerFlow(resumeFlow, ["retrieve", "apply"]));
        ctx.extendFlow(
            resumeFlow,
            "retrieve",
            { id: "auth:retrieveContinuation" },
            async ({ input, data }) => {
                if (input.isCurrent()) data.pending = await input.retrieve();
            },
        );
        ctx.extendFlow(
            resumeFlow,
            "apply",
            { id: "auth:applyContinuation" },
            async ({ input, data }) => {
                if (!input.isCurrent()) return;
                if (data.pending)
                    await input.apply(data.pending, input.isCurrent);
                else input.onUnavailable();
            },
        );
        removers.push(ctx.registerFlow(cancelFlow, ["cancel", "navigate"]));
        ctx.extendFlow(
            cancelFlow,
            "cancel",
            { id: "auth:cancelContinuation" },
            async ({ input, data }) => {
                if (!input.isCurrent()) return;
                await input.cancel();
                data.cancelled = true;
            },
        );
        ctx.extendFlow(
            cancelFlow,
            "navigate",
            { id: "auth:navigateAfterCancellation" },
            ({ input, data }) => {
                if (data.cancelled && input.isCurrent()) input.onCancelled();
            },
        );
        return dispose;
    } catch (error) {
        dispose();
        throw error;
    }
}

function retainContinuationFlows(ctx, signal) {
    if (signal.aborted) return;
    let scope = activeFlowScopes.get(ctx);
    if (!scope) {
        scope = { count: 0, dispose: registerContinuationFlows(ctx) };
        activeFlowScopes.set(ctx, scope);
    }
    scope.count++;
    signal.addEventListener(
        "abort",
        () => {
            if (--scope.count !== 0) return;
            scope.dispose();
            activeFlowScopes.delete(ctx);
        },
        { once: true },
    );
}

export function scopeLoginMount(mountPage) {
    return async (root, { signal } = {}) => {
        const lifetime = new AbortController();
        const scopedSignal = signal
            ? AbortSignal.any([signal, lifetime.signal])
            : lifetime.signal;
        if (scopedSignal.aborted) return;
        root.ownerDocument?.defaultView?.addEventListener(
            "cognis:route-will-change",
            () => lifetime.abort(),
            { once: true, signal: scopedSignal },
        );
        try {
            await mountPage(root, { signal: scopedSignal });
        } catch (error) {
            lifetime.abort();
            throw error;
        }
    };
}

export function createLoginContinuation({
    ctx,
    signal,
    apply,
    onError,
    onCancelled,
    onExpired,
    retrieveAttempt = getPendingLoginAttempt,
    cancelAttempt = cancelPendingLoginAttempt,
}) {
    retainContinuationFlows(ctx, signal);
    let revision = 0;
    let currentAttemptId = null;
    let cancelling = false;
    const begin = () => {
        const expected = ++revision;
        return () => !signal?.aborted && revision === expected;
    };
    return {
        begin,
        isCancelling: () => cancelling,
        invalidate() {
            begin();
            currentAttemptId = null;
        },
        isAttemptCurrent(id) {
            return !signal?.aborted && !cancelling && currentAttemptId === id;
        },
        setAttempt(loginAttemptId) {
            currentAttemptId = loginAttemptId;
        },
        complete(id) {
            if (signal?.aborted || cancelling || currentAttemptId !== id)
                return false;
            begin();
            currentAttemptId = null;
            return true;
        },
        async resume() {
            if (cancelling || signal?.aborted) return;
            const isCurrent = begin();
            try {
                await ctx.runFlow(resumeFlow, {
                    isCurrent,
                    retrieve: () => retrieveAttempt({ signal }),
                    onUnavailable() {
                        if (currentAttemptId === null) return;
                        currentAttemptId = null;
                        onExpired?.();
                    },
                    apply(data, current) {
                        currentAttemptId = data.loginAttemptId;
                        return apply(data, current);
                    },
                });
            } catch (error) {
                if (isCurrent()) onError(error);
            }
        },
        async cancel() {
            if (cancelling || !currentAttemptId || signal?.aborted) return;
            cancelling = true;
            const isRevisionCurrent = begin();
            const expected = currentAttemptId;
            const isCurrent = () =>
                isRevisionCurrent() && currentAttemptId === expected;
            try {
                await ctx.runFlow(cancelFlow, {
                    isCurrent,
                    cancel: () => cancelAttempt(expected, { signal }),
                    onCancelled() {
                        currentAttemptId = null;
                        onCancelled();
                    },
                });
            } catch (error) {
                if (isCurrent()) onError(error);
            } finally {
                cancelling = false;
            }
        },
    };
}

export function hideLoginContinuationControls(root) {
    root.querySelector("#login-assurance-fields")?.replaceChildren();
    for (const selector of [
        "#login-continuation-retry",
        "#login-continuation-cancel",
        "#login-assurance-fields",
    ]) {
        const control = root.querySelector(selector);
        if (control) control.hidden = true;
    }
}

export function bindLoginContinuationControls(
    root,
    { continuation, canResume, tutorials, guide, log, i18n, showToast },
) {
    root.querySelector("#login-continuation-cancel")?.addEventListener(
        "click",
        () => continuation.cancel(),
    );
    const retry = root.querySelector("#login-continuation-retry");
    retry?.addEventListener("click", () => {
        retry.hidden = true;
        if (canResume()) void continuation.resume();
    });
    root.querySelector("#login-continuation-help")?.addEventListener(
        "click",
        () =>
            tutorials
                ?.start(`${guide.owner}:${guide.definitions[0].id}`)
                .catch((error) => {
                    void log(
                        "error",
                        "auth_login_continuation_tutorial_failed",
                        {
                            component: "auth",
                            operation: "startContinuationTutorial",
                            errorName: error?.name,
                        },
                    );
                    showToast(i18n.translate("ui.tutorial.error"), {
                        variant: "error",
                    });
                }),
    );
}

export function reportLoginContinuationFailure(
    { root, log, i18n, showToast, hasAttempt },
    error,
) {
    void log("error", "auth_login_continuation_presentation_failed", {
        component: "auth",
        operation: "presentLoginContinuation",
        errorName: error?.name,
    });
    const retry = root.querySelector("#login-continuation-retry");
    if (retry) retry.hidden = false;
    if (hasAttempt()) {
        for (const selector of [
            "#login-form-submit",
            "#login-assurance-fields",
        ]) {
            const control = root.querySelector(selector);
            if (control) control.hidden = true;
        }
    }
    showToast(
        i18n.translate("ui.app.login.error.verification_prompt_unavailable"),
        {
            variant: "error",
        },
    );
}

export function finishLoginContinuationPresentation(root) {
    const retry = root.querySelector("#login-continuation-retry");
    if (retry) retry.hidden = true;
    const submit = root.querySelector("#login-form-submit");
    if (submit) submit.hidden = false;
}

export function resetLoginContinuationPresentation(root, i18n) {
    hideLoginContinuationControls(root);
    const heading = root.querySelector(".auth-heading");
    if (heading) heading.textContent = i18n.translate("ui.app.login.title");
    const credentials = root.querySelector("#login-credential-fields");
    if (credentials) credentials.hidden = false;
    const sso = root.querySelector("#sso-buttons");
    if (sso) sso.hidden = false;
    const submit = root.querySelector("#login-form-submit");
    if (submit) submit.hidden = false;
    const signup = root.querySelector("#login-signup-callout");
    if (signup) signup.hidden = false;
}

export function renderLoginHeading(i18n, escapeHtml) {
    return `
      <div class="auth-heading-row">
        <h2 class="auth-heading">${escapeHtml(i18n.translate("ui.app.login.title"))}</h2>
        <button type="button" id="login-continuation-help" class="tutorial-help btn-neutral" aria-label="${escapeHtml(i18n.translate("gateway.auth.tutorial.login.continuation.title"))}">
          <span class="tutorial-help-icon" aria-hidden="true"></span>
        </button>
      </div>
    `;
}

export function renderLoginContinuationActions(i18n, escapeHtml) {
    return `
      <div class="auth-continuation-actions">
        <button type="button" id="login-continuation-retry" class="btn-neutral" hidden>${escapeHtml(i18n.translate("ui.reuse.retry"))}</button>
        <button type="button" id="login-continuation-cancel" class="btn-cancel" hidden>${escapeHtml(i18n.translate("ui.reuse.cancel"))}</button>
      </div>
    `;
}

export function showLoginChallenge(
    root,
    client,
    data,
    continuation,
    onAuthenticated,
) {
    const provider = root.querySelector("#auth-provider-toggle");
    if (provider) provider.hidden = true;
    const sso = root.querySelector("#sso-buttons");
    if (sso) sso.hidden = true;
    return client.showChallenge(data, (session) => {
        if (continuation.complete(data.loginAttemptId))
            return onAuthenticated(session);
    });
}
