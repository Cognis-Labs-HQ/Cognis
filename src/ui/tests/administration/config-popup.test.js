import * as fileSize from "../../reuse/file-size.js";
import { createFormDirtyTracker } from "../../reuse/unsaved-changes.js";
import { requestDelivery } from "../../reuse/delivery-request.js";
import { createButtonCooldowns } from "../../reuse/button-countdown.js";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import { createAdapterSettingsPopup } from "../../app/administration/reuse/settings-popup.js";
import { escapeHtml } from "../../reuse/escape-html.js";
import { installI18nEnvironment } from "../../../tooling/reuse/i18n-environment.js";
import { createI18n, extendI18n } from "../../reuse/i18n.js";

class Element {
    listeners = new Map();
    attributes = new Map();
    setAttribute(name, value) {
        this.attributes.set(name, value);
    }
    removeAttribute(name) {
        this.attributes.delete(name);
    }
    toggleAttribute(name, present) {
        if (present) this.setAttribute(name, "");
        else this.removeAttribute(name);
    }
    addEventListener(type, handler) {
        this.listeners.set(type, handler);
    }
    dispatchEvent(event) {
        this.listeners.get(event.type)?.(event);
    }
    closest() {
        return null;
    }
}

class Input extends Element {}
class Select extends Element {}

function fixture(payload, i18n = { translate: (key) => `translated:${key}` }) {
    const fields = new Map();
    const tooltips = [];
    const requests = [];
    const notices = [];
    const logs = [];
    const form = new Element();
    const testRow = new Element();
    const testButton = new Element();
    testButton.textContent = "Test";
    testRow.querySelector = (selector) =>
        selector === ".provider-test-btn" ? testButton : null;
    testButton.click = () => testButton.dispatchEvent({ type: "click" });
    const content = new Element();
    const overlay = new Element();
    const opened = Promise.withResolvers();
    const closed = Promise.withResolvers();
    let opening;
    let options;
    let persisted = { limit: 7, ...payload.data };
    form.querySelector = (selector) => {
        if (selector === ".provider-test-row")
            return payload.supportsTest ? testRow : null;
        return selector === ".provider-enable-toggle"
            ? fields.get("enabled")
            : (fields.get(selector.match(/^\[name="(.*)"\]$/)?.[1]) ?? null);
    };
    form.querySelectorAll = (selector) =>
        [...fields.values()].filter((field) =>
            selector === "[data-size-storage]"
                ? false
                : selector === "[data-provider-test-field]"
                  ? field.testField
                  : !field.testField,
        );
    overlay.querySelector = (selector) =>
        selector === ".popup-body" ? content : form;
    const { createAdapterConfigPopup } = loadTestModule(
        new URL(
            "../../app/administration/adapter-config-popup.js",
            import.meta.url,
        ),
        {
            "../../reuse/file-size.js": fileSize,
            "../../reuse/delivery-request.js": { requestDelivery },
            "../../reuse/capabilities.js": {
                bindCapability:
                    () =>
                    (...args) =>
                        logs.push(args),
            },
            "../../reuse/button-countdown.js": { createButtonCooldowns },
            "./reuse/settings-popup.js": { createAdapterSettingsPopup },
            "../../reuse/i18n.js": { extendI18n },
            "../../reuse/info-tooltip.js": {
                renderInfoTooltip(text, ariaLabel) {
                    tooltips.push({ text, ariaLabel });
                    return "<span data-test-info-tooltip></span>";
                },
            },
            "../../reuse/popup.js": {
                markPopupFieldInvalid: () =>
                    assert.fail("Unexpected invalid field"),
                resolveFieldErrorId: () => null,
            },
        },
        {
            HTMLElement: Element,
            HTMLInputElement: Input,
            HTMLSelectElement: Select,
            CSS: { escape: String },
            Event,
        },
    );
    const popup = createAdapterConfigPopup({
        i18n,
        escapeHtml,
        apiFetch: async (url, request) => {
            if (!request?.method || request.method === "GET")
                return Response.json(payload);
            const patch = request.body && JSON.parse(request.body);
            if (url === "/example/test") {
                requests.push({ url, method: request.method, patch });
                if (payload.deliver) return payload.deliver(request);
                if (payload.failure) throw payload.failure;
                return Response.json(
                    { ok: true },
                    { headers: { "RateLimit-Reset": "15" } },
                );
            }
            requests.push({ method: request.method, patch });
            persisted =
                request.method === "DELETE"
                    ? { ...payload.envValues }
                    : { ...persisted, ...patch };
            return Response.json({ data: persisted });
        },
        openPopup: async (value) => {
            options = value;
            for (const [, attributes] of value.body.matchAll(
                /<input\s+([^>]+)>/g,
            )) {
                const field = new Input();
                field.name = attributes.match(/\bname="([^"]*)"/)?.[1];
                field.type =
                    attributes.match(/\btype="([^"]*)"/)?.[1] ?? "text";
                field.value = attributes.match(/\bvalue="([^"]*)"/)?.[1] ?? "";
                field.hasAttribute = (name) =>
                    attributes.split(/\s+/).includes(name);
                field.testField = attributes.includes(
                    "data-provider-test-field",
                );
                field.matches = (selector) =>
                    selector === "input[data-provider-test-field]" &&
                    field.testField;
                field.reportValidity = () => true;
                field.checked = /\bchecked\b/.test(attributes);
                fields.set(field.name, field);
            }
            value.onOpen(overlay, closed.resolve);
            opened.resolve();
            return closed.promise;
        },
        showToast: (text, notice) => notices.push({ text, ...notice }),
    });
    return {
        fields,
        form,
        testRow,
        testButton,
        requests,
        notices,
        logs,
        tooltips,
        open(signal) {
            opening = popup.openAdapterConfig("Example", {
                signal,
                gatewayId: "notify",
                adapterId: "smtp",
                configUrl: "/example/config",
                testUrl: "/example/test",
            });
            return Promise.race([opened.promise, opening]);
        },
        close() {
            closed.resolve();
            return opening;
        },
        body: () => options.body,
        action: (name) => options.onAction(name, overlay),
        persisted: () => persisted,
    };
}

function contract(data = {}, environmentValues = {}) {
    return {
        data,
        envValues: environmentValues,
        supportsReset: true,
        schema: [
            {
                key: "limit",
                type: "number",
                label: "example.limit",
                infoKey: "example.limit_help",
            },
            { key: "name", type: "text", label: "example.name" },
            { key: "secret", type: "password", label: "example.secret" },
        ],
    };
}

for (const value of ["", "  "]) {
    test(`blank numeric popup values ${JSON.stringify(value)} preserve the boundary-owned default on Save`, async () => {
        const host = fixture(contract());
        await host.open();
        assert.equal(host.fields.get("limit").value, "");
        host.fields.get("limit").value = value;
        host.fields.get("name").value = "Changed";
        assert.equal(await host.action("save"), true);
        assert.deepEqual(host.requests[0], {
            method: "PUT",
            patch: { enabled: false, name: "Changed" },
        });
        assert.equal(host.persisted().limit, 7);
        assert.equal(host.notices.at(-1).variant, "success");
    });
}

test("numeric values remain explicit numbers and clearing an existing value omits the patch field", async () => {
    const host = fixture(contract({ limit: 9 }));
    await host.open();
    assert.equal(host.fields.get("limit").value, "9");
    host.fields.get("limit").value = "12";
    await host.action("save");
    assert.equal(host.requests[0].patch.limit, 12);
    host.fields.get("limit").value = "";
    await host.action("save");
    assert.equal(host.persisted().limit, 12);
    host.fields.get("limit").value = "0";
    await host.action("save");
    assert.equal(host.requests.at(-1).patch.limit, 0);
});

test("reset previews the supplied environment default and saves through the reset contract", async () => {
    const host = fixture(contract({ limit: 12 }, { limit: 8 }));
    await host.open();
    assert.equal(await host.action("reset"), false);
    assert.equal(host.fields.get("limit").value, "8");
    assert.deepEqual(host.requests, []);
    assert.equal(await host.action("save"), true);
    assert.deepEqual(host.requests, [{ method: "DELETE", patch: undefined }]);
    assert.equal(host.persisted().limit, 8);
});

test("generic schema metadata renders localized help at the field label only when contributed", async () => {
    const host = fixture(contract());
    await host.open();
    assert.deepEqual(host.tooltips, [
        {
            text: "translated:example.limit_help",
            ariaLabel: "translated:ui.reuse.more_information",
        },
    ]);
    assert.match(
        host.body(),
        /provider-field-title"><label for="limit">translated:example.limit<\/label><span data-test-info-tooltip>/,
    );
    const withoutHelp = contract();
    delete withoutHelp.schema[0].infoKey;
    const unannotated = fixture(withoutHelp);
    await unannotated.open();
    assert.deepEqual(unannotated.tooltips, []);
});

for (const englishHelp of [true, false]) {
    test(`provider help honors preferred-language fallback with English availability ${englishHelp}`, async (context) => {
        const previous = new Map(
            ["localStorage", "window", "document", "DOMParser", "fetch"].map(
                (name) => [
                    name,
                    Object.getOwnPropertyDescriptor(globalThis, name),
                ],
            ),
        );
        context.after(() => {
            for (const [name, descriptor] of previous) {
                if (descriptor)
                    Object.defineProperty(globalThis, name, descriptor);
                else delete globalThis[name];
            }
        });
        installI18nEnvironment(async (path) => {
            if (path.startsWith("/static/languages/")) {
                return new Response(
                    await readFile(
                        new URL(
                            `../../languages/${path.split("/")[3]}/strings.xml`,
                            import.meta.url,
                        ),
                        "utf8",
                    ),
                );
            }
            const help =
                path.includes("/en/") && englishHelp
                    ? "Controls the provider limit."
                    : " ";
            return new Response(
                `<resources><string name="example.limit">Limit</string><string name="example.name">Name</string><string name="example.secret">Secret</string><string name="example.limit_help">${help}</string></resources>`,
            );
        });
        const i18n = await createI18n({
            preferredLanguages: ["de"],
            persistLocale: false,
        });
        const payload = {
            ...contract(),
            stringsBaseUrl: `/provider-help/${englishHelp}`,
        };
        const host = fixture(payload, i18n);
        if (englishHelp) {
            await host.open();
            assert.equal(host.tooltips[0].text, "Controls the provider limit.");
            assert.equal(
                host.tooltips[0].ariaLabel,
                i18n.translate("ui.reuse.more_information"),
            );
        } else {
            await assert.rejects(host.open(), {
                code: "missing_translation",
                key: "example.limit_help",
            });
            assert.deepEqual(host.tooltips, []);
        }
    });
}

test("test-field schema contributes the same neutral localized tooltip metadata", async () => {
    const payload = contract();
    payload.supportsTest = true;
    payload.testSchema = [
        {
            key: "destination",
            type: "email",
            label: "example.destination",
            infoKey: "example.destination_help",
        },
    ];
    const host = fixture(payload);
    await host.open();
    assert.equal(host.tooltips[1].text, "translated:example.destination_help");
    assert.match(
        host.body(),
        /<label for="destination">translated:example.destination<\/label><span data-test-info-tooltip>/,
    );
});

test("test delivery leaves the editor clean and preserves real edits and reset intent", async (context) => {
    context.mock.timers.enable({ apis: ["Date", "setInterval"], now: 1000 });
    const payload = contract({ name: "saved" }, { name: "environment" });
    payload.supportsTest = true;
    payload.testSchema = [
        { key: "destination", type: "email", label: "example.destination" },
    ];
    const host = fixture(payload);
    await host.open();
    const tracker = createFormDirtyTracker(
        { querySelectorAll: () => [...host.fields.values()] },
        { quiet: true },
    );
    context.after(() => tracker.destroy());
    const target = host.fields.get("destination");
    function typeRecipient(value) {
        target.value = value;
        host.form.dispatchEvent({ type: "input", target });
        tracker.sync();
    }
    typeRecipient("test@example.org");
    host.testButton.click();
    await new Promise((resolve) => setImmediate(resolve));
    tracker.sync();
    assert.equal(tracker.isAnyDirty(), false);
    assert.equal(host.requests.length, 1);
    assert.equal(host.requests[0].url, "/example/test");
    host.fields.get("name").value = "draft";
    typeRecipient("another@example.org");
    assert.equal(tracker.isAnyDirty(), true);
    await host.action("reset");
    typeRecipient("third@example.org");
    await host.action("save");
    assert.equal(host.requests.at(-1).method, "DELETE");
});

test("Enter in a test field runs Test once and prevents the popup Save shortcut", async (context) => {
    context.mock.timers.enable({ apis: ["Date", "setInterval"], now: 1000 });
    const payload = contract({ name: "saved" });
    payload.supportsTest = true;
    payload.testSchema = [
        { key: "destination", type: "email", label: "example.destination" },
    ];
    const host = fixture(payload);
    await host.open();
    host.fields.get("name").value = "draft";
    const target = host.fields.get("destination");
    target.value = "test@example.org";
    const enter = new Event("keydown", { cancelable: true, bubbles: true });
    Object.defineProperty(enter, "target", { value: target });
    enter.key = "Enter";
    host.testRow.dispatchEvent(enter);
    assert.equal(enter.defaultPrevented, true);
    assert.equal(enter.cancelBubble, true);
    assert.equal(host.persisted().name, "saved");
    enter.repeat = true;
    host.testRow.dispatchEvent(enter);
    assert.equal(host.testButton.disabled, true);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(host.testButton.textContent, "Test (15s)");
    enter.repeat = false;
    host.testRow.dispatchEvent(enter);
    const original = target.value;
    target.value = "another@example.org";
    host.testRow.dispatchEvent({ type: "input" });
    assert.equal(host.testButton.disabled, false);
    target.value = original;
    host.testRow.dispatchEvent({ type: "input" });
    assert.equal(host.testButton.disabled, true);
    context.mock.timers.tick(15000);
    assert.equal(host.testButton.disabled, false);
    assert.equal(host.testButton.textContent, "Test");
    assert.deepEqual(host.requests, [
        {
            url: "/example/test",
            method: "POST",
            patch: {
                destination: target.value,
                config: { enabled: false, name: "draft" },
            },
        },
    ]);
});

for (const name of ["TypeError", "TimeoutError", "AbortError"])
    test(
        "adapter test handles " + name + " without exposing form values",
        async () => {
            const payload = contract({ name: "private" });
            payload.supportsTest = true;
            payload.testSchema = [
                {
                    key: "destination",
                    type: "email",
                    label: "example.destination",
                },
            ];
            payload.failure = Object.assign(new Error("private@example.test"), {
                name,
            });
            const host = fixture(payload);
            await host.open();
            host.fields.get("destination").value = "private@example.test";
            host.testButton.click();
            await new Promise((resolve) => setImmediate(resolve));
            assert.equal(host.testButton.disabled, false);
            if (name === "AbortError") {
                assert.equal(host.logs.length, 0);
                assert.equal(host.notices.length, 0);
                return;
            }
            assert.equal(host.notices.at(-1).variant, "error");
            assert.deepEqual(JSON.parse(JSON.stringify(host.logs)), [
                [
                    "error",
                    "adapter_test_request_failed",
                    {
                        component: "administration",
                        operation: "testAdapter",
                        gatewayId: "notify",
                        adapterId: "smtp",
                        errorName: name,
                    },
                ],
            ]);
        },
    );

for (const exit of ["close", "unmount"]) {
    test("adapter test stops pending continuations on " + exit, async () => {
        const controller = new AbortController();
        const pending = Promise.withResolvers();
        const polling = Promise.withResolvers();
        const accepted = () =>
            Response.json(
                { data: { operationId: "test-operation" } },
                { status: 202 },
            );
        const host = fixture({
            ...contract(),
            supportsTest: true,
            testSchema: [
                {
                    key: "destination",
                    type: "email",
                    label: "example.destination",
                },
            ],
            deliver(request) {
                if (!JSON.parse(request.body).operationId) return accepted();
                polling.resolve(request.signal);
                return pending.promise;
            },
        });
        await host.open(exit === "unmount" ? controller.signal : undefined);
        host.fields.get("destination").value = "test@example.org";
        host.testButton.click();
        const signal = await polling.promise;
        assert.equal(signal.aborted, false);
        if (exit === "unmount") controller.abort();
        else await host.close();
        assert.equal(signal.aborted, true);
        pending.resolve(
            exit === "close" ? accepted() : Response.json({ ok: true }),
        );
        await new Promise(setImmediate);
        assert.equal(host.requests.length, 2);
        assert.deepEqual(host.notices, []);
        assert.deepEqual(host.logs, []);
        await host.close();
    });
}
