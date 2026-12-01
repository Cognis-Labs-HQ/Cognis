import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml } from "../../../../ui/reuse/escape-html.js";
import { createDiagnosticFixture } from "../../../../tooling/reuse/diagnostic-fixture.ts";
import { loadTestModule } from "../../../../tooling/reuse/test-module.ts";

const i18n = { t: (key) => key };

function sharingFixture({ choice = "continue", isAvailable = true } = {}) {
    const dialogs = [];
    const shares = [];
    const { openMessagesShare, renderMessageShareButton } = loadTestModule(
        new URL("../ui/room-sharing.js", import.meta.url),
        {
            "/static/reuse/capabilities.js": createDiagnosticFixture(),
            "/static/reuse/escape-html.js": { escapeHtml },
            "/static/reuse/popup.js": {
                openPopup: async (options) => {
                    dialogs.push(options);
                    return choice;
                },
            },
            "/static/reuse/toast.js": { showToast: assert.fail },
            "/static/reuse/ui-ctx.js": {
                uiCtx: {
                    capabilities: {
                        get: () =>
                            isAvailable
                                ? (options) => shares.push(options)
                                : undefined,
                    },
                },
            },
        },
    );
    return {
        open: (options) =>
            openMessagesShare({
                roomId: "original-room",
                i18n,
                isCurrent: () => true,
                ...options,
            }),
        renderMessageShareButton,
        dialogs,
        shares,
    };
}

test("Messages opens the existing link-only popup for a message or room after confirmation", async () => {
    const sharing = sharingFixture();
    await sharing.open({ messageId: "own-message" });
    await sharing.open({});
    assert.deepEqual(
        sharing.shares.map((share) => [share.resourceType, share.resourceId]),
        [
            ["messages-message", "own-message"],
            ["messages-room", "original-room"],
        ],
    );
    for (const options of sharing.shares) {
        assert.equal(options.allowedPermissions.join(","), "read");
        assert.equal(options.allowedMethodIds.join(","), "link");
    }
    assert.match(sharing.dialogs[0].body, /share\.message\.confirm/);
    assert.match(sharing.dialogs[1].body, /share\.room\.confirm/);
});

test("dismissal and missing Share provider produce no links", async () => {
    for (const fixture of [
        sharingFixture({ choice: "cancel" }),
        sharingFixture({ isAvailable: false }),
    ]) {
        await fixture.open({});
        assert.deepEqual(fixture.shares, []);
    }
});

test("only readable message content receives a share control", () => {
    const sharing = sharingFixture();
    assert.match(
        sharing.renderMessageShareButton(
            { contentType: "text/plain", text: "Hello" },
            i18n,
        ),
        /data-share-message/,
    );
    assert.equal(
        sharing.renderMessageShareButton(
            { contentType: "text/plain", text: null },
            i18n,
        ),
        "",
    );
    assert.equal(
        sharing.renderMessageShareButton(
            {
                contentType: "application/vnd.cognis.room-event+json",
                text: "event",
            },
            i18n,
        ),
        "",
    );
});
