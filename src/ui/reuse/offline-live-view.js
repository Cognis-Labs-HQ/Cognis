/** Keep an explicitly registered, mounted live view suspended while disconnected.
 * This does not grant offline navigation, cached reads or mutation delivery.
 */
export function createLiveViewRegistry({
    getPath,
    getIdentity,
    isOffline,
    events,
    observe,
    report,
}) {
    const owners = new WeakMap();

    function restore(owner) {
        owner.observer?.disconnect();
        owner.observer = null;
        for (const [view, previous] of owner.masked) {
            view.hidden = previous.hidden;
            view.inert = previous.inert;
            if (previous.display)
                view.style.setProperty(
                    "display",
                    previous.display,
                    previous.priority,
                );
            else view.style.removeProperty("display");
        }
        owner.masked.clear();
    }

    function mask(owner) {
        const view = owner.view();
        if (!view || view === owner.root || !owner.root.contains(view))
            return false;
        if (!owner.masked.has(view)) {
            owner.masked.set(view, {
                hidden: view.hidden,
                inert: view.inert,
                display: view.style.getPropertyValue("display"),
                priority: view.style.getPropertyPriority("display"),
            });
            view.hidden = true;
            view.inert = true;
            view.style.setProperty("display", "none", "important");
        }
        return true;
    }

    function current(owner, path) {
        return (
            owners.get(owner.root) === owner &&
            !owner.signal.aborted &&
            owner.path === path &&
            path === getPath() &&
            owner.identity === getIdentity()
        );
    }

    function register(root, { signal, active, view }) {
        signal.throwIfAborted();
        if (!root || typeof active !== "function" || typeof view !== "function")
            throw new TypeError("invalid_live_view");
        owners.get(root)?.dispose();
        const owner = {
            root,
            signal,
            active,
            view,
            path: getPath(),
            identity: getIdentity(),
            masked: new Map(),
            observer: null,
        };
        function resume() {
            if (!isOffline() && current(owner, owner.path)) restore(owner);
        }
        function dispose() {
            events.removeEventListener("cognis:connection-restored", resume);
            signal.removeEventListener("abort", dispose);
            owner.observer?.disconnect();
            if (owners.get(root) !== owner) return;
            // Retired or replaced accounts must never expose the masked view.
            if (!isOffline() && owner.identity === getIdentity())
                restore(owner);
            owners.delete(root);
        }
        owner.dispose = dispose;
        owners.set(root, owner);
        events.addEventListener("cognis:connection-restored", resume);
        signal.addEventListener("abort", dispose, { once: true });
        return dispose;
    }

    function hold(root, path) {
        const owner = owners.get(root);
        if (!isOffline() || !owner || !current(owner, path)) return false;
        try {
            if (!owner.active() || !mask(owner)) return false;
            owner.observer ??= observe(owner.root, () => {
                try {
                    if (isOffline() && current(owner, path)) mask(owner);
                } catch (error) {
                    report(error);
                }
            });
            return true;
        } catch (error) {
            report(error);
            return false;
        }
    }

    return { register, hold };
}

/** Publish the single document registry for mounted online-only live pages. */
export function installLiveViewRegistry(
    ctx,
    { getPath, isOffline, events, report },
) {
    if (ctx.capabilities.get("offline:registerLiveView")) return;
    const liveViews = createLiveViewRegistry({
        getPath,
        getIdentity: () => {
            const identity = ctx.capabilities.get(
                "session:getVerifiedIdentity",
            )?.();
            return JSON.stringify([
                identity?.sub,
                identity?.purpose,
                globalThis.localStorage?.getItem("cognis_account"),
            ]);
        },
        isOffline,
        events,
        observe(root, callback) {
            const observer = new MutationObserver(callback);
            observer.observe(root, { childList: true, subtree: true });
            return observer;
        },
        report,
    });
    ctx.capabilities.contribute("offline:registerLiveView", liveViews.register);
    ctx.capabilities.contribute("offline:holdLiveView", liveViews.hold);
}
