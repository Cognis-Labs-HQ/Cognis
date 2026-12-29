/** Authorize direct, embedded and SPA pages after session resolution, before mount. */
import { apiFetch } from "./api-client.js";
import { uiCtx } from "./ui-ctx.js";

const flow = "page:authorize";
uiCtx.extendFlow(
    flow,
    "check",
    { id: "ui:requestAccess" },
    async ({ input }) => {
        const { path, signal } = input;
        if (uiCtx.capabilities.get("offline:state")?.isOffline())
            return {
                allowed:
                    uiCtx.capabilities.get("offline:accessPolicy")?.allows() ===
                    true,
            };
        const response = await apiFetch("/api/v1/ui/page-access", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ path }),
            signal,
            suppressAccessDeniedEvent: true,
            suppressConnectionRecoveryToast: true,
            cache: "no-store",
        });
        if (response.status === 403) {
            const { redirectTo } = await response.json();
            return { allowed: false, redirectTo };
        }
        if (!response.ok || (await response.json()).data?.allowed !== true)
            throw new Error("page_access_unavailable");
        return { allowed: true };
    },
);

export async function authorizePage(destination, signal, navigate) {
    if (signal?.aborted) return false;
    const path = new URL(
        destination,
        globalThis.window?.location?.origin ?? "http://localhost",
    ).pathname;
    const { stageResults } = await uiCtx.runFlow(flow, { path, signal });
    if (signal?.aborted) return false;
    if (!stageResults.check.length) throw new Error("page_access_unavailable");
    for (const result of stageResults.check) {
        if (result?.allowed === true) continue;
        if (
            navigate &&
            result?.redirectTo &&
            navigate(result.redirectTo, { signal })
        )
            return false;
        throw new Error("page_access_denied");
    }
    return true;
}
