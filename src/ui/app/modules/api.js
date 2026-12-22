import { uiCtx } from "../../reuse/ui-ctx.js";
import { apiFetch } from "../../reuse/api-client.js";

const MODULE_INSTALL_POLL_MS = 500;

async function data(response) {
    if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        const detail = payload?.error;
        const error = new Error(
            detail?.message ?? `Request failed with HTTP ${response.status}`,
        );
        error.code = detail?.code;
        error.status = response.status;
        error.conflict = detail?.conflict;
        error.integrityFailures = detail?.integrityFailures;
        error.integrityToken = detail?.integrityToken;
        throw error;
    }
    if (response.status === 204) return null;
    return (await response.json()).data;
}

/** Revalidate displayed marketplace state without downloading unchanged catalogs. */
export async function loadMarketplaceState(etag, { signal } = {}) {
    const response = await apiFetch("/api/v1/modules/marketplace-state", {
        signal,
        cache: "no-store",
        headers: etag ? { "if-none-match": etag } : {},
    });
    if (response.status === 304) return null;
    return { etag: response.headers.get("etag"), ...(await data(response)) };
}

export async function loadModuleConfig(moduleId) {
    return data(
        await apiFetch(
            `/api/v1/modules/${encodeURIComponent(moduleId)}/config`,
        ),
    );
}

export async function saveModuleConfig(moduleId, values) {
    return data(
        await apiFetch(
            `/api/v1/modules/${encodeURIComponent(moduleId)}/config`,
            {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(values),
            },
        ),
    );
}

export async function deleteModuleConfig(moduleId) {
    const response = await apiFetch(
        `/api/v1/modules/${encodeURIComponent(moduleId)}/config`,
        { method: "DELETE" },
    );
    if (response.status === 404) return null;
    return data(response);
}

export async function loadModuleSources() {
    return data(await apiFetch("/api/v1/modules/sources"));
}

export async function loadModuleMarketplaceSettings() {
    return data(await apiFetch("/api/v1/modules/settings"));
}

export async function saveModuleMarketplaceSettings(settings) {
    return data(
        await apiFetch("/api/v1/modules/settings", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(settings),
        }),
    );
}

export async function saveModuleSource(source) {
    return data(
        await apiFetch("/api/v1/modules/sources", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(source),
        }),
    );
}

export async function removeModuleSource(uuid) {
    return data(
        await apiFetch(`/api/v1/modules/sources/${encodeURIComponent(uuid)}`, {
            method: "DELETE",
        }),
    );
}

export async function loadAvailableModules(
    sourceUuids,
    forceRefresh = false,
    { signal, automatic = false } = {},
) {
    const response = await apiFetch("/api/v1/modules/catalog", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceUuids, forceRefresh, automatic }),
    });
    if (!response.ok) await data(response);
    const payload = await response.json();
    return {
        modules: Array.isArray(payload?.data) ? payload.data : [],
        sourceFailures: Array.isArray(payload?.meta?.sourceFailures)
            ? payload.meta.sourceFailures
            : [],
    };
}

export async function saveModuleReleaseChannel(moduleUuid, branch) {
    return data(
        await apiFetch(
            `/api/v1/modules/catalog/${encodeURIComponent(moduleUuid)}/channel`,
            {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ branch }),
            },
        ),
    );
}

export async function loadModuleAsset(assetUrl, { signal } = {}) {
    const log = uiCtx.capabilities.get("ui:log");
    try {
        const response = await apiFetch(assetUrl, {
            signal,
            suppressAccessDeniedEvent: true,
        });
        if (!response.ok) {
            log?.("error", "module_image_request_rejected", {
                component: "module-marketplace",
                operation: "loadAsset",
                assetUrl,
                status: response.status,
            });
            return null;
        }
        return URL.createObjectURL(await response.blob());
    } catch (error) {
        if (error?.name === "AbortError") return null;
        log?.("error", "module_image_request_failed", {
            component: "module-marketplace",
            operation: "loadAsset",
            assetUrl,
            reason: error?.message,
        });
        return null;
    }
}

export async function loadModuleTasks(signal) {
    return data(
        await apiFetch("/api/v1/modules/tasks", { signal, cache: "no-cache" }),
    );
}

export async function installModule(module, branch, wasEnabled, action) {
    const job = await data(
        await apiFetch("/api/v1/modules/install", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ module, branch, wasEnabled, action }),
            suppressConnectionRecoveryToast: true,
        }),
    );
    return awaitModuleTask(job, "install");
}

async function awaitModuleTask(job, path = "tasks") {
    if (!job?.jobId) return job;
    while (true) {
        await new Promise((resolve) =>
            setTimeout(resolve, MODULE_INSTALL_POLL_MS),
        );
        const response = await apiFetch(
            `/api/v1/modules/${path}/${encodeURIComponent(job.jobId)}`,
            { suppressConnectionRecoveryToast: true },
        );
        const result = await data(response);
        if (result.status === "succeeded") return result.data;
    }
}

export async function setModuleEnabled(
    moduleId,
    enabled,
    { integrityAcknowledgementToken = "", preserveEnabledState = false } = {},
) {
    return awaitModuleTask(
        await data(
            await apiFetch(
                `/api/v1/modules/${encodeURIComponent(moduleId)}/${enabled ? "enable" : "disable"}`,
                {
                    method: "POST",
                    headers: {
                        prefer: "respond-async",
                        ...(enabled
                            ? {
                                  "x-cognis-external-module-disclaimer":
                                      "accepted",
                                  ...(integrityAcknowledgementToken
                                      ? {
                                            "x-cognis-module-integrity-risk": `accepted:${integrityAcknowledgementToken}`,
                                        }
                                      : {}),
                              }
                            : preserveEnabledState
                              ? {
                                    "x-cognis-module-lifecycle":
                                        "temporary-update",
                                }
                              : undefined),
                    },
                },
            ),
        ),
    );
}

export async function uninstallModule(
    moduleUuid,
    { deleteContent = false } = {},
) {
    return awaitModuleTask(
        await data(
            await apiFetch(
                `/api/v1/modules/${encodeURIComponent(moduleUuid)}/uninstall`,
                {
                    method: "DELETE",
                    headers: {
                        prefer: "respond-async",
                        "content-type": "application/json",
                    },
                    body: JSON.stringify({ deleteContent }),
                },
            ),
        ),
    );
}

export async function runModuleConfigAction(moduleId, action, values, signal) {
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(action.id))
        throw new Error("invalid_config_action");
    const response = await apiFetch(
        `/api/v1/modules/${encodeURIComponent(moduleId)}/config/${encodeURIComponent(action.id)}`,
        {
            method: "POST",
            signal,
            headers: { "content-type": "application/json" },
            body: JSON.stringify(values),
        },
    );
    if (action.result !== "audio") return data(response);
    if (!response.ok) throw new Error("module_config_action_failed");
    return response.blob();
}
