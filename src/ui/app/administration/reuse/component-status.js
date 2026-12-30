export async function changeComponentStatus(
    { i18n, showToast, log },
    { kind, id, name, action },
    request,
) {
    const message = (key) =>
        i18n.translate(key).replace("{{component}}", () => name || id);
    let dismiss;
    const timer = setTimeout(() => {
        dismiss = showToast(message("ui.app.admin.component_changing"), {
            variant: "info",
            permanent: true,
        });
    }, 400);
    let response;
    try {
        response = await request();
        if (!response.ok) throw new Error("component_status_rejected");
    } catch {
        log?.("error", "administration_component_status_failed", {
            component: "administration",
            operation: action,
            kind,
            componentId: id,
            status: response?.status,
        });
        showToast(
            message(
                action === "enable"
                    ? "ui.app.admin.component_enable_failed"
                    : "ui.app.admin.component_disable_failed",
            ),
            { variant: "error" },
        );
        return false;
    } finally {
        clearTimeout(timer);
        dismiss?.();
    }
    reportComponentChange({ i18n, showToast }, { kind, id, name, action });
    return true;
}
/** Publish an acknowledged change to the user and lifecycle listeners. */
export function reportComponentChange(
    { i18n, showToast },
    { kind, id, name, action },
) {
    const message = (key) =>
        i18n.translate(key).replace("{{component}}", () => name || id);
    showToast(
        message(
            action === "enable"
                ? "ui.app.admin.component_enabled"
                : "ui.app.admin.component_disabled",
        ),
        { variant: "success" },
    );
    globalThis.window?.dispatchEvent?.(
        new CustomEvent(
            kind === "module"
                ? "cognis:module-lifecycle-changed"
                : "cognis:component-lifecycle-changed",
            {
                detail: {
                    kind,
                    id,
                    action,
                    status: action === "enable" ? "enabled" : "disabled",
                    ...(kind === "module" ? { moduleId: id } : {}),
                },
            },
        ),
    );
    if (kind === "module")
        globalThis.window?.dispatchEvent?.(
            new Event("cognis:navbar-plugins-refresh"),
        );
}

/** Report each committed change, including dependencies and gateway cascades.
 * Confirmation and setup checks run before a request starts. */
export function bindComponentToggle(toggle, controls, run) {
    toggle.addEventListener("change", async () => {
        if (toggle.disabled) return;
        const previous = !toggle.checked;
        toggle.disabled = true;
        const { i18n, gatewayById, moduleById } = controls.getState();
        const { showToast, log } = controls;
        let attempted = false;
        let reported = false;

        async function change(kind, id, name, action, request) {
            attempted = true;
            const changed = await changeComponentStatus(
                { i18n, showToast, log },
                { kind, id, name, action },
                request,
            );
            if (!changed) {
                reported = true;
                throw new Error("component_change_stopped");
            }
        }

        try {
            await run({
                toggleGateway: (id, action) =>
                    change(
                        "gateway",
                        id,
                        gatewayById.get(id)?.name,
                        action,
                        () => controls.toggleGateway(id, action),
                    ),
                toggleModule: (id, action) =>
                    change("module", id, moduleById.get(id)?.name, action, () =>
                        controls.toggleModule(id, action),
                    ),
                toggleAdapter: (gateway, id, action, adapter) =>
                    change("adapter", id, adapter?.name, action, () =>
                        controls.toggleAdapter(gateway, id, action, adapter),
                    ),
            });
        } catch {
            toggle.checked = previous;
            if (!reported) {
                log?.("error", "administration_component_controls_failed", {
                    component: "administration",
                    operation: "changeStatus",
                });
                showToast(i18n.translate("ui.reuse.load_failed"), {
                    variant: "error",
                });
            }
            if (attempted) {
                try {
                    await controls.reconcile();
                } catch {
                    log?.("error", "administration_component_refresh_failed", {
                        component: "administration",
                        operation: "refreshStatus",
                    });
                    if (reported)
                        showToast(i18n.translate("ui.reuse.load_failed"), {
                            variant: "error",
                        });
                }
            }
        } finally {
            toggle.disabled = false;
        }
    });
}
