/**
 * Build a local composer link and reveal its ordered targets after mounting.
 * @example targetUrl({path: "/administration", sectionId: "components", targetIds: ["auth:example"]})
 */
const validId = (id) =>
    typeof id === "string" && /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,159}$/.test(id);
const validTargets = (ids) =>
    Array.isArray(ids) && ids.length <= 32 && ids.every(validId);

/** @param {object} options Local page path, optional sectionId and ordered targetIds.
 * @returns {string|null} A relative navigation URL, or null for unsafe input. */
export function targetUrl(options) {
    const { path, sectionId, targetIds = [] } = options ?? {};
    if (
        typeof path !== "string" ||
        !/^\/(?:[\w-]+(?:\/[\w-]+)*)?$/.test(path) ||
        (sectionId !== undefined && !validId(sectionId)) ||
        !validTargets(targetIds) ||
        (!sectionId && !targetIds.length)
    )
        return null;
    const query = new URLSearchParams();
    for (const id of targetIds) query.append("target", id);
    return (
        path +
        (targetIds.length ? "?" + query : "") +
        (sectionId ? "#" + sectionId : "")
    );
}

/** @param {HTMLElement} root Composer root.
 * @param {AbortSignal} signal Mount lifetime.
 * @param {boolean} reducedMotion User motion preference.
 * @returns {void} Expands matching details and scrolls to the final target once. */
export function revealPageTargets(root, signal, reducedMotion) {
    const ids = new URLSearchParams(window.location.search).getAll("target");
    if (!ids.length || !validTargets(ids) || signal?.aborted) return;
    let observer;
    function reveal() {
        const targets = ids.map((id) =>
            root.querySelector(
                `[data-composer-target="${id}"],[data-collapsible-section="${id}"],[data-composer-element="${id}"],[id="${id}"]`,
            ),
        );
        if (targets.some((target) => !target)) return false;
        observer?.disconnect();
        for (const target of targets) {
            for (let row = target; row && row !== root; row = row.parentElement)
                if (row.tagName === "DETAILS") row.open = true;
        }
        const last = targets.at(-1);
        requestAnimationFrame(() => {
            if (signal?.aborted || !last.isConnected) return;
            (last.querySelector(":scope > summary") ?? last).focus?.({
                preventScroll: true,
            });
            last.scrollIntoView({
                block: "center",
                inline: "nearest",
                behavior: reducedMotion ? "instant" : "smooth",
            });
        });
        return true;
    }
    if (reveal()) return;
    // Nested sections and data-backed elements may be rendered after page:mounted.
    observer = new MutationObserver(reveal);
    observer.observe(root, { subtree: true, childList: true });
    signal.addEventListener("abort", () => observer.disconnect(), {
        once: true,
    });
}
