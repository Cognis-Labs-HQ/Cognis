/**
 * Owns the active page mount across direct loads, SPA navigation and document restoration.
 * @example const owner = documentPageLifecycle(window).begin(() => remount());
 */
const lifecycleKey = Symbol.for("cognis.documentPageLifecycle");

export function documentPageLifecycle(window) {
    if (window[lifecycleKey]) return window[lifecycleKey];

    let current;
    let restore;
    let suspended = false;
    let generation = 0;

    window.addEventListener("pagehide", (event) => {
        if (suspended) {
            if (!event?.persisted) restore = undefined;
            return;
        }
        generation += 1;
        suspended = true;
        restore =
            event?.persisted && current && !current.controller.signal.aborted
                ? current.remount
                : undefined;
        const owner = current;
        current = undefined;
        owner?.controller.abort();
    });
    window.addEventListener("pageshow", (event) => {
        if (!event.persisted || !suspended) return;
        const remount = restore;
        restore = undefined;
        suspended = false;
        generation += 1;
        return remount?.();
    });

    const lifecycle = {
        get generation() {
            return generation;
        },
        isCurrent(snapshot) {
            return !suspended && snapshot === generation;
        },
        begin(remount) {
            if (suspended) return null;
            const previous = current;
            const controller = new AbortController();
            current = { controller, remount };
            previous?.controller.abort();
            return controller;
        },
    };
    window[lifecycleKey] = lifecycle;
    return lifecycle;
}
