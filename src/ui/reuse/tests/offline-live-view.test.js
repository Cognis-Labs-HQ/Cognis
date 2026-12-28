import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createLiveViewRegistry } from "../offline-live-view.js";

function fixture(context) {
    const { window } = new JSDOM(
        '<main><section style="display:grid">Live</section><aside>Shell</aside></main>',
    );
    context.after(() => window.close());
    const root = window.document.querySelector("main");
    const signal = new AbortController();
    let path = "/live";
    let identity = "synthetic-account";
    let offline = false;
    let active = true;
    const registry = createLiveViewRegistry({
        getPath: () => path,
        getIdentity: () => identity,
        isOffline: () => offline,
        events: window,
        observe(element, callback) {
            const observer = new window.MutationObserver(callback);
            observer.observe(element, { childList: true, subtree: true });
            return observer;
        },
        report: assert.fail,
    });
    registry.register(root, {
        signal: signal.signal,
        active: () => active,
        view: () => root.querySelector("section"),
    });
    return {
        window,
        root,
        registry,
        signal,
        offline(value) {
            offline = value;
        },
        active(value) {
            active = value;
        },
        path(value) {
            path = value;
        },
        identity(value) {
            identity = value;
        },
        restore() {
            window.dispatchEvent(
                new window.Event("cognis:connection-restored"),
            );
        },
    };
}

test("a live view remains mounted but is hidden and inert until shared recovery completes", async (context) => {
    const host = fixture(context);
    const view = host.root.querySelector("section");
    assert.equal(host.registry.hold(host.root, "/live"), false);
    host.offline(true);
    assert.equal(host.registry.hold(host.root, "/live"), true);
    assert.equal(host.root.querySelector("section"), view);
    assert.equal(view.hidden, true);
    assert.equal(view.inert, true);
    assert.equal(view.style.getPropertyPriority("display"), "important");
    assert.equal(host.root.querySelector("aside").hidden, false);

    const replacement = host.window.document.createElement("section");
    replacement.style.display = "flex";
    view.replaceWith(replacement);
    await new Promise(setImmediate);
    assert.equal(replacement.hidden, true);
    assert.equal(replacement.inert, true);
    host.offline(false);
    assert.equal(replacement.hidden, true);
    host.restore();
    assert.equal(replacement.hidden, false);
    assert.equal(replacement.inert, undefined);
    assert.equal(replacement.style.display, "flex");
    assert.equal(view.style.display, "grid");
});

test("retention is bound to one active path, identity and mount lifetime", (context) => {
    const host = fixture(context);
    const view = host.root.querySelector("section");
    host.offline(true);
    host.active(false);
    assert.equal(host.registry.hold(host.root, "/live"), false);
    host.active(true);
    host.path("/other");
    assert.equal(host.registry.hold(host.root, "/other"), false);
    host.path("/live");
    host.identity("other-account");
    assert.equal(host.registry.hold(host.root, "/live"), false);
    host.identity("synthetic-account");
    assert.equal(host.registry.hold(host.root, "/live"), true);
    host.identity("other-account");
    host.offline(false);
    host.restore();
    assert.equal(view.hidden, true);
    host.signal.abort();
    assert.equal(host.registry.hold(host.root, "/live"), false);
    host.identity("synthetic-account");
    host.restore();
    assert.equal(view.hidden, true);
});
