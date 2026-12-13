import test from "node:test";
import assert from "node:assert/strict";
import { loadTestModule } from "../../../../tooling/reuse/test-module.ts";

test("share dialog waits for final results and retries only failed addresses", async () => {
    const requests = [];
    const notices = [];
    const tags = {};
    const fields = {};
    const button = { disabled: false, textContent: "Send" };
    const events = {};
    const overlay = {
        querySelector(selector) {
            if (selector === ".share-email-tags") return tags;
            if (selector === ".share-email-popup") return fields;
            return button;
        },
        addEventListener(type, handler) {
            events[type] = handler;
        },
    };
    class Input {
        id = "share-email-input";
    }
    const page = loadTestModule(
        new URL("../page.js", import.meta.url),
        {
            "/static/reuse/button-countdown.js": loadTestModule(
                new URL(
                    "../../../../ui/reuse/button-countdown.js",
                    import.meta.url,
                ),
                {},
            ),
            "/static/reuse/capabilities.js": { bindCapability: () => () => {} },
            "/static/reuse/toast.js": {
                showToast: (text) => notices.push(text),
            },
            "/static/reuse/api-client.js": {
                apiFetch: async (path, options) => {
                    assert.equal(path, "/api/v1/share/tokens/my%20share/email");
                    requests.push(JSON.parse(options.body));
                    assert.equal(button.disabled, true);
                    assert.equal(fields.inert, true);
                    if (requests.length <= 2)
                        return Response.json(
                            { data: { operationId: "pending" } },
                            { status: 202 },
                        );
                    if (requests.length === 3)
                        return Response.json(
                            {
                                error: {
                                    failedRecipients: ["failed@example.test"],
                                },
                            },
                            { status: 502 },
                        );
                    return Response.json({ data: { sent: 1 } });
                },
            },
            "/static/reuse/popup.js": {
                openPopup: async (popup) => {
                    popup.onOpen(overlay);
                    for (const value of [
                        "ok@example.test",
                        "failed@example.test",
                    ]) {
                        events.keydown({
                            target: Object.assign(new Input(), { value }),
                            key: "Enter",
                            preventDefault() {},
                            stopPropagation() {},
                        });
                    }
                    assert.equal(await popup.onAction("send", overlay), false);
                    assert.equal(fields.inert, false);
                    assert.doesNotMatch(tags.innerHTML, /ok@example/);
                    assert.match(tags.innerHTML, /failed@example/);
                    assert.equal(await popup.onAction("send", overlay), true);
                },
            },
        },
        { HTMLInputElement: Input, AbortController },
    );
    await page.openEmailPopup({
        share: { id: "my share" },
        labels: { emailSent: "sent", emailFailed: "failed" },
        escapeHtml: (value) => value,
    });
    assert.deepEqual(requests, [
        { poll: true, recipients: ["ok@example.test", "failed@example.test"] },
        { operationId: "pending" },
        { operationId: "pending" },
        { poll: true, recipients: ["failed@example.test"] },
    ]);
    assert.deepEqual(notices, ["failed", "sent"]);
});
