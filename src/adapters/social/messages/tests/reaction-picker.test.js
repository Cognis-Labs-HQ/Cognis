import { createDiagnosticFixture } from "../../../../tooling/reuse/diagnostic-fixture.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { loadTestModule } from "../../../../tooling/reuse/test-module.ts";
import { escapeHtml } from "../../../../ui/reuse/escape-html.js";
import * as reactionRecord from "../ui/reuse/reaction/record.js";
import { resolveMemberDisplayName } from "../../../../ui/reuse/member-display-name.js";

const reactionMarkup = loadTestModule(
    new URL("../ui/reuse/reaction/markup.js", import.meta.url),
    {
        "/static/reuse/escape-html.js": { escapeHtml },
        "/static/reuse/member-display-name.js": { resolveMemberDisplayName },
    },
);

for (const usageFails of [false, true]) {
    test(`the reusable reaction picker applies the reaction when usage recording ${usageFails ? "fails" : "succeeds"}`, async () => {
        const requests = [],
            updated = [],
            logs = [];
        const diagnostics = createDiagnosticFixture();
        let selected;
        class Button {
            dataset = { emoji: "♥" };
        }
        const { createMessageReactionsController } = loadTestModule(
            new URL("../ui/reactions.js", import.meta.url),
            {
                "/static/reuse/capabilities.js": diagnostics,
                "./reuse/reaction/record.js": reactionRecord,
                "./reuse/reaction/markup.js": reactionMarkup,
                "./reaction-state.js": {
                    nextReactionState: (messageId, emoji) => {
                        assert.equal(messageId, "message");
                        assert.equal(emoji, "♥");
                        return true;
                    },
                },
                "./emoji-catalog.js": {
                    fetchEmojiCatalog: async () => [
                        { emoji: "♥", name: "heart" },
                    ],
                },
                "./offline-client.js": {
                    messagesFetch: (path, options) => {
                        const body = JSON.parse(options.body);
                        requests.push({ path, body });
                        if (usageFails && path.endsWith("emoji-usage"))
                            throw new Error("usage_unavailable");
                        return Promise.resolve(Response.json({ data: {} }));
                    },
                },
                "/static/reuse/popup.js": {
                    createAnchoredPopup: () => ({ destroy() {}, hide() {} }),
                    openPopup: async ({ onOpen }) =>
                        onOpen({
                            querySelector: (selector) => {
                                if (selector === ".messages-emoji-grid")
                                    return {
                                        addEventListener: (_name, callback) => {
                                            selected = callback;
                                        },
                                    };
                                if (selector === "[data-popup-action]")
                                    return { click() {} };
                                return { addEventListener() {}, focus() {} };
                            },
                        }),
                },
                "/static/reuse/escape-html.js": { escapeHtml },
            },
            {
                HTMLButtonElement: Button,
                console: {
                    error: (...args) => logs.push(args),
                },
            },
        );
        const controller = createMessageReactionsController({
            i18n: { translate: (key) => key },
            onReactionUpdated: (value) => updated.push(value),
        });
        await controller.openEmojiPickerPopup("room", "message");
        await selected({ target: { closest: () => new Button() } });
        await new Promise(setImmediate);
        assert.deepEqual(
            requests.find(({ path }) => path.endsWith("emoji-usage")).body,
            { emoji: "♥" },
        );
        assert.deepEqual(
            requests.find(({ path }) => path.endsWith("reactions")).body,
            { emoji: "♥", active: true },
        );
        assert.equal(updated.length, 1);
        assert.equal(diagnostics.entries.length, usageFails ? 1 : 0);
        assert.equal(logs.length, 0);
        controller.destroy();
    });
}
