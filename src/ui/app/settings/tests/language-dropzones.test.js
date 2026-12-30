import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { initializeLanguagePreferences } from "../language-prefs.js";
import { saveUiPreferences } from "../../../reuse/ui-preferences.js";
import { uiCtx } from "../../../reuse/ui-ctx.js";

async function fixture(
    context,
    { stacked = false, priority = ["de", "en"] } = {},
) {
    const dom = new JSDOM(
        '<main><table id="available-languages" class="language-table"></table><table id="preferred-languages" class="language-table"></table></main>',
        { url: "https://cognis.test/settings" },
    );
    const previous = new Map();
    for (const name of ["window", "document", "localStorage", "navigator"]) {
        previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
        Object.defineProperty(globalThis, name, {
            configurable: true,
            value: dom.window[name],
        });
    }
    const catalog = {
        load: async () =>
            ["en", "de", "ja", "id"].map((iso_code) => ({
                iso_code,
                name: iso_code,
            })),
    };
    assert.equal(
        uiCtx.capabilities.contribute("ui:languageCatalog", catalog),
        true,
    );
    const abort = new dom.window.AbortController();
    const dirty = [];
    const errors = [];
    dom.window.addEventListener("error", (event) => errors.push(event.error));
    const root = dom.window.document.querySelector("main");
    const preferences = initializeLanguagePreferences(root, priority, {
        signal: abort.signal,
        onDirtyChange: (value) => dirty.push(value),
    });
    context.after(() => {
        abort.abort();
        uiCtx.capabilities.remove("ui:languageCatalog", catalog);
        dom.window.close();
        for (const [name, descriptor] of previous) {
            if (descriptor) Object.defineProperty(globalThis, name, descriptor);
            else delete globalThis[name];
        }
        assert.deepEqual(errors, []);
    });
    await preferences.init();
    function layout() {
        for (const [index, table] of [
            ...root.querySelectorAll("table"),
        ].entries()) {
            const left = stacked ? 0 : index * 200;
            const top = stacked ? index * 160 : 0;
            table.getBoundingClientRect = () => ({
                left,
                right: left + 180,
                top,
                bottom: top + 120,
                height: 120,
            });
            for (const [rowIndex, row] of [...table.children].entries()) {
                row.getBoundingClientRect = () => ({
                    left,
                    right: left + 180,
                    top: top + rowIndex * 40,
                    bottom: top + (rowIndex + 1) * 40,
                    height: 40,
                });
                row.lastElementChild.setPointerCapture = () => {};
                row.lastElementChild.releasePointerCapture = () => {};
                row.lastElementChild.hasPointerCapture = () => true;
            }
        }
    }
    layout();
    function pointer(
        node,
        type,
        horizontalPosition = 250,
        verticalPosition = 5,
        extra = {},
    ) {
        const event = new dom.window.Event(type, {
            bubbles: true,
            cancelable: true,
        });
        Object.assign(event, {
            pointerType: "touch",
            pointerId: 1,
            clientX: horizontalPosition,
            clientY: verticalPosition,
            button: 0,
            isPrimary: true,
            ...extra,
        });
        node.dispatchEvent(event);
        return event;
    }
    const handle = (iso) =>
        root.querySelector(`[data-lang-row="${iso}"] .drag-handle`);
    function native(
        node,
        type,
        horizontalPosition = 250,
        verticalPosition = 5,
    ) {
        return pointer(node, type, horizontalPosition, verticalPosition, {
            dataTransfer: { setData() {}, getData: () => "ja" },
        });
    }
    return {
        root,
        prefs: preferences,
        abort,
        dirty,
        pointer,
        native,
        handle,
        layout,
        dom,
    };
}

test("touch transfer inserts at the row in the destination table", async (context) => {
    const { prefs: preferences, pointer, handle } = await fixture(context);
    const source = handle("id");
    pointer(source, "pointerdown", 50, 45);
    pointer(source, "pointerup", 250, 5);
    assert.deepEqual(preferences.getPriority(), ["id", "de", "en"]);
});

test("pointer cancellation leaves language priority and mode unchanged", async (context) => {
    const {
        prefs: preferences,
        pointer,
        handle,
        dirty,
    } = await fixture(context);
    const source = handle("id");
    pointer(source, "pointerdown", 50, 45);
    pointer(source, "pointercancel", 250, 5);
    assert.deepEqual(preferences.getPriority(), ["de", "en"]);
    assert.equal(preferences.getPendingMode(), null);
    assert.deepEqual(dirty, []);
});

for (const ending of [
    "lostpointercapture",
    "outside",
    "abort",
    "rerender",
    "pagehide",
    "blur",
    "escape",
    "remove",
]) {
    test(`interrupted pointer gesture is discarded on ${ending}`, async (context) => {
        const {
            root,
            prefs: preferences,
            pointer,
            handle,
            abort,
            dom,
            dirty,
        } = await fixture(context);
        const source = handle("id");
        pointer(source, "pointerdown", 50, 45);
        pointer(source, "pointermove", 250, 5);
        assert.ok(root.querySelector(".drop-target-before"));
        if (ending === "lostpointercapture") pointer(source, ending);
        if (ending === "abort") abort.abort();
        if (ending === "rerender") preferences.renderTables();
        if (["pagehide", "blur"].includes(ending))
            dom.window.dispatchEvent(new dom.window.Event(ending));
        if (ending === "escape")
            root.dispatchEvent(
                new dom.window.KeyboardEvent("keydown", {
                    key: "Escape",
                    bubbles: true,
                }),
            );
        if (ending === "remove") {
            source.closest("tr").remove();
            await Promise.resolve();
        }
        pointer(source, "pointerup", ending === "outside" ? 600 : 250, 5);
        assert.deepEqual(preferences.getPriority(), ["de", "en"]);
        assert.equal(preferences.getPendingMode(), null);
        assert.deepEqual(dirty, []);
        assert.equal(
            root.querySelector(".drop-target-before, .language-row-dragging"),
            null,
        );
    });
}

for (const stacked of [false, true]) {
    test(`repeated touch transfers and reorder with ${stacked ? "stacked" : "side-by-side"} rectangles`, async (context) => {
        const {
            prefs: preferences,
            pointer,
            handle,
            layout,
            dirty,
        } = await fixture(context, { stacked });
        const horizontalPosition = stacked ? 50 : 250;
        const top = stacked ? 160 : 0;
        let source = handle("id");
        pointer(source, "pointerdown", 50, 45);
        pointer(source, "pointerup", horizontalPosition, top + 5);
        layout();
        assert.deepEqual(preferences.getPriority(), ["id", "de", "en"]);
        source = handle("en");
        pointer(source, "pointerdown", horizontalPosition, top + 85);
        pointer(source, "pointerup", horizontalPosition, top + 35);
        layout();
        assert.deepEqual(preferences.getPriority(), ["id", "en", "de"]);
        source = handle("id");
        pointer(source, "pointerdown", horizontalPosition, top + 5);
        pointer(source, "pointerup", 50, 5);
        layout();
        assert.deepEqual(preferences.getPriority(), ["en", "de"]);
        assert.deepEqual(dirty, [true, true, true]);
        pointer(source, "pointerup", horizontalPosition, top + 5);
        assert.deepEqual(preferences.getPriority(), ["en", "de"]);
    });
}

for (const child of ["td:first-child", ".drag-handle", null]) {
    test(`native drop accepts destination ${child ?? "table boundary"} exactly once`, async (context) => {
        const {
            root,
            prefs: preferences,
            native,
            handle,
            dirty,
        } = await fixture(context);
        const table = root.querySelector("#preferred-languages");
        const target = child ? table.querySelector(child) : table;
        native(handle("id"), "dragstart", 50, 45);
        assert.equal(
            native(target, "dragover", 250, child ? 5 : 115).defaultPrevented,
            true,
        );
        native(target, "drop", 250, child ? 5 : 115);
        native(target, "drop", 250, child ? 5 : 115);
        assert.deepEqual(
            preferences.getPriority(),
            child ? ["id", "de", "en"] : ["de", "en", "id"],
        );
        assert.deepEqual(dirty, [true]);
    });
}

test("self drop and external text do not change the draft or manual mode", async (context) => {
    const {
        prefs: preferences,
        native,
        handle,
        dirty,
    } = await fixture(context);
    native(handle("de"), "drop");
    native(handle("de"), "dragstart");
    native(handle("de"), "drop");
    assert.deepEqual(preferences.getPriority(), ["de", "en"]);
    assert.equal(preferences.getPendingMode(), null);
    assert.deepEqual(dirty, []);
});

test("secondary pointers do not complete or cancel the primary gesture", async (context) => {
    const { prefs: preferences, pointer, handle } = await fixture(context);
    const source = handle("id");
    pointer(source, "pointerdown", 50, 45);
    pointer(source, "pointercancel", 250, 5, { pointerId: 2 });
    pointer(source, "pointerup", 250, 5, { pointerId: 2 });
    assert.deepEqual(preferences.getPriority(), ["de", "en"]);
    pointer(source, "pointerup", 250, 5);
    assert.deepEqual(preferences.getPriority(), ["id", "de", "en"]);
});

test("english remains enrolled and dropping into an empty available table works", async (context) => {
    const {
        root,
        prefs: preferences,
        pointer,
        handle,
        layout,
    } = await fixture(context, {
        priority: ["de", "ja", "id", "en"],
    });
    assert.equal(root.querySelector("#available-languages").children.length, 1);
    let source = handle("en");
    pointer(source, "pointerdown");
    pointer(source, "pointerup", 50, 5);
    assert.deepEqual(preferences.getPriority(), ["de", "ja", "id", "en"]);
    layout();
    source = handle("de");
    pointer(source, "pointerdown");
    pointer(source, "pointerup", 50, 5);
    layout();
    assert.deepEqual(preferences.getPriority(), ["ja", "id", "en"]);
});

test("discard and commit remain explicit owner operations after drag", async (context) => {
    const {
        prefs: preferences,
        pointer,
        handle,
        layout,
    } = await fixture(context);
    let source = handle("id");
    pointer(source, "pointerdown", 50, 45);
    pointer(source, "pointerup", 250, 5);
    assert.equal(preferences.isDirty(), true);
    preferences.discard();
    layout();
    assert.deepEqual(preferences.getPriority(), ["de", "en"]);
    source = handle("id");
    pointer(source, "pointerdown", 50, 45);
    pointer(source, "pointerup", 250, 5);
    preferences.commit();
    preferences.discard();
    assert.deepEqual(preferences.getPriority(), ["id", "de", "en"]);
    assert.equal(preferences.isDirty(), false);
});

test("offline preferences permit reordering but reject enrollment changes", async (context) => {
    const {
        root,
        dom,
        prefs: preferences,
        pointer,
        handle,
        layout,
    } = await fixture(context);
    Object.defineProperty(dom.window.navigator, "onLine", {
        value: false,
        configurable: true,
    });
    preferences.renderTables();
    layout();
    const available = root.querySelector("#available-languages");
    assert.equal(available.getAttribute("aria-disabled"), "true");
    assert.equal(handle("id").closest("tr").getAttribute("draggable"), "false");
    assert.equal(handle("en").closest("tr").getAttribute("draggable"), "true");
    let source = handle("id");
    pointer(source, "pointerdown", 50, 45);
    pointer(source, "pointerup", 250, 5);
    assert.deepEqual(preferences.getPriority(), ["de", "en"]);
    source = handle("en");
    pointer(source, "pointerdown", 250, 45);
    pointer(source, "pointerup", 250, 5);
    layout();
    assert.deepEqual(preferences.getPriority(), ["en", "de"]);
    source = handle("de");
    pointer(source, "pointerdown", 250, 45);
    pointer(source, "pointerup", 50, 5);
    assert.deepEqual(preferences.getPriority(), ["en", "de"]);
    preferences.syncFromBrowser();
    assert.deepEqual(preferences.getPriority(), ["en", "de"]);
    Object.defineProperty(dom.window.navigator, "onLine", {
        value: true,
        configurable: true,
    });
    dom.window.dispatchEvent(
        new dom.window.Event("cognis:connectivity-changed"),
    );
    assert.equal(available.getAttribute("aria-disabled"), "false");
    assert.equal(handle("id").closest("tr").getAttribute("draggable"), "true");
});

test("rejected public preference persistence leaves the language draft retryable", async (context) => {
    const { dom, prefs: preferences, pointer, handle } = await fixture(context);
    dom.window.localStorage.setItem(
        "cognis_account",
        "00000000-0000-4000-8000-000000000001",
    );
    dom.window.localStorage.setItem("cognis_access_token", "fixture-token");
    let rejected = true;
    const writes = [];
    const request = async (path, options) => {
        assert.match(path, /preferences\/ui-preferences$/);
        if (options?.method !== "PUT")
            return {
                ok: true,
                json: async () => ({
                    data: {
                        layoutJson: JSON.stringify({
                            languagePriority: ["de", "en"],
                        }),
                    },
                }),
            };
        writes.push(JSON.parse(options.body).layout.languagePriority);
        return { ok: !rejected, status: rejected ? 503 : 200 };
    };
    uiCtx.capabilities.contribute("social:profileRequest", request);
    context.after(() =>
        uiCtx.capabilities.remove("social:profileRequest", request),
    );
    const source = handle("id");
    pointer(source, "pointerdown", 50, 45);
    pointer(source, "pointerup", 250, 5);
    await assert.rejects(
        saveUiPreferences({ languagePriority: preferences.getPriority() }),
        /ui_preferences_save_failed:503/,
    );
    assert.equal(preferences.isDirty(), true);
    assert.equal(preferences.getPendingMode(), "manual");
    assert.deepEqual(preferences.getPriority(), ["id", "de", "en"]);
    rejected = false;
    await saveUiPreferences({ languagePriority: preferences.getPriority() });
    preferences.commit();
    assert.equal(preferences.isDirty(), false);
    assert.deepEqual(writes, [
        ["id", "de", "en"],
        ["id", "de", "en"],
    ]);
});

test("keyboard transfers preserve focus on the moved language", async (context) => {
    const {
        dom,
        prefs: preferences,
        handle,
        dirty,
        abort,
    } = await fixture(context);
    const row = (code) => handle(code).closest("tr");
    const transfer = (key, repeat = false) => {
        const event = new dom.window.KeyboardEvent("keydown", {
            key,
            repeat,
            bubbles: true,
            cancelable: true,
        });
        dom.window.document.activeElement.dispatchEvent(event);
        return event.defaultPrevented;
    };
    assert.equal(row("en").tabIndex, -1);
    assert.equal(row("de").tabIndex, 0);
    assert.equal(row("ja").tabIndex, 0);
    row("ja").focus();
    assert.equal(transfer("Enter"), true);
    assert.deepEqual(preferences.getPriority(), ["de", "en", "ja"]);
    assert.equal(preferences.getPendingMode(), "manual");
    assert.equal(dom.window.document.activeElement, row("ja"));
    transfer("Enter", true);
    assert.equal(transfer(" "), true);
    assert.deepEqual(preferences.getPriority(), ["de", "en"]);
    assert.equal(dom.window.document.activeElement, row("ja"));
    assert.deepEqual(dirty, [true, false]);
    abort.abort();
    transfer("Enter");
    assert.deepEqual(dirty, [true, false]);
});

test("language gestures leave native section drags alone and reject offline additions", async (context) => {
    const {
        root,
        native,
        dom,
        handle,
        prefs: preferences,
    } = await fixture(context);
    const section = dom.window.document.createElement("section");
    section.draggable = true;
    root.append(section);
    assert.equal(native(section, "dragstart").defaultPrevented, false);
    Object.defineProperty(dom.window.navigator, "onLine", {
        value: false,
        configurable: true,
    });
    preferences.renderTables();
    for (const code of ["ja", "de"]) {
        const row = handle(code).closest("tr");
        assert.equal(row.tabIndex, -1);
        row.dispatchEvent(
            new dom.window.KeyboardEvent("keydown", {
                key: "Enter",
                bubbles: true,
            }),
        );
    }
    assert.equal(native(handle("ja"), "dragstart").defaultPrevented, true);
    assert.deepEqual(preferences.getPriority(), ["de", "en"]);
});
