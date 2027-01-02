import assert from "node:assert/strict";
import test from "node:test";
import { createCipheriv, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { serveBrowserFixture } from "../../../../../ui/tests/integration/fixture-server.js";
import {
    findChromium,
    launchChromium,
} from "../../../../../ui/tests/integration/chromium.js";

const executable = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "live reader avatar changes hydrate the new authorized image without replacing selected message text or other readers",
    { skip: !executable && "Requires Chromium", timeout: 30000 },
    async (context) => {
        const key = randomBytes(32);
        const initializationVector = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, initializationVector);
        const ciphertext = Buffer.concat([
            cipher.update("**Selected message** remains unchanged", "utf8"),
            cipher.final(),
            cipher.getAuthTag(),
        ]).toString("hex");
        const readers = [
            {
                accountId: "alice",
                handle: "alice",
                displayName: "Alice",
                avatarKey: "alice-old",
            },
            {
                accountId: "bob",
                handle: "bob",
                displayName: "Bob",
                avatarKey: "bob-avatar",
            },
        ];
        const imageColors = {
            "alice-old": "red",
            "alice-new": "green",
            "bob-avatar": "blue",
        };
        const authorized = [];
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("../fixtures/receipts/", import.meta.url)),
            {
                staticRoots: {
                    "/static/adapters/social/messages/": fileURLToPath(
                        new URL("../../ui/", import.meta.url),
                    ),
                    "/static/adapters/social/profile/": fileURLToPath(
                        new URL("../../../profile/ui/", import.meta.url),
                    ),
                },
                apiHandler(request, response, url) {
                    const path = url.pathname;
                    if (
                        path === "/api/v1/social/messages/rooms/room/messages"
                    ) {
                        response.end(
                            JSON.stringify({
                                data: [
                                    {
                                        id: "message",
                                        senderId: "fixture",
                                        senderHandle: "fixture",
                                        senderDisplayName: "Fixture",
                                        createdAt: "2026-11-14T12:00:00.000Z",
                                        ciphertext,
                                        iv: initializationVector.toString(
                                            "hex",
                                        ),
                                        readBy: readers,
                                        reactions: [],
                                    },
                                ],
                            }),
                        );
                        return true;
                    }
                    const reader = readers.find(
                        ({ handle }) =>
                            path === `/api/v1/social/users/${handle}/avatar`,
                    );
                    const avatarKey = path.startsWith("/api/v1/files/profile/")
                        ? path.split("/").at(-1)
                        : null;
                    if (!reader && !Object.hasOwn(imageColors, avatarKey))
                        return false;
                    if (
                        request.headers.authorization !== "Bearer fixture-token"
                    ) {
                        response.writeHead(401).end();
                        return true;
                    }
                    authorized.push(path);
                    if (reader) response.end(JSON.stringify({ data: reader }));
                    else {
                        response.setHeader("content-type", "image/svg+xml");
                        response.end(
                            `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="${imageColors[avatarKey]}"/></svg>`,
                        );
                    }
                    return true;
                },
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(executable);
        context.after(() => browser.close());
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("document.readyState === 'complete'");
        await browser.callFunction(
            `async function (keyBytes) {
                localStorage.setItem("cognis_account", "fixture");
                localStorage.setItem("cognis_access_token", "fixture-token");
                const { uiCtx } = await import("/static/reuse/ui-ctx.js");
                const { apiFetch } = await import("/static/reuse/api-client.js");
                await import("/static/adapters/social/profile/profile-avatar.js");
                const { renderThread } = await import("/static/adapters/social/messages/message-render.js");
                uiCtx.capabilities.contribute("social:messagesRequest", apiFetch);
                const roomKey = await crypto.subtle.importKey("raw", new Uint8Array(keyBytes), "AES-GCM", false, ["decrypt"]);
                const list = document.querySelector(".messages-thread-list");
                window.refreshReceipts = () => renderThread("room", roomKey, list, { translate: String }, "fixture");
                await window.refreshReceipts();
            }`,
            [Array.from(key)],
        );
        await browser.waitFor(
            `Array.from(document.querySelectorAll(".messages-status-avatar img")).filter(image => image.complete && image.naturalWidth > 0).length === 2`,
        );
        await browser.evaluate(`(() => {
            const receipts = Array.from(document.querySelectorAll(".messages-status-avatar"));
            const body = document.querySelector(".messages-message-body");
            const text = body.querySelector("strong").firstChild;
            document.getSelection().setBaseAndExtent(text, 1, text, 8);
            window.savedReceipt = { alice: receipts[0], bob: receipts[1], bobImage: receipts[1].querySelector("img"), body, text, selection: document.getSelection().toString() };
        })()`);
        readers[0].avatarKey = "alice-new";
        await browser.evaluate("window.refreshReceipts()");
        await browser.waitFor(
            `document.querySelector('.messages-status-avatar img[data-avatar-key="alice-new"]')?.naturalWidth > 0`,
        );
        const result = await browser.evaluate(`(() => {
            const receipts = Array.from(document.querySelectorAll(".messages-status-avatar"));
            const saved = window.savedReceipt;
            return {
                replaced: receipts[0] !== saved.alice,
                retained: receipts[1] === saved.bob && receipts[1].querySelector("img") === saved.bobImage,
                body: document.querySelector(".messages-message-body") === saved.body,
                selection: document.getSelection().anchorNode === saved.text && document.getSelection().toString() === saved.selection,
            };
        })()`);
        assert.deepEqual(result, {
            replaced: true,
            retained: true,
            body: true,
            selection: true,
        });
        assert.ok(authorized.includes("/api/v1/files/profile/alice-old"));
        assert.ok(authorized.includes("/api/v1/files/profile/alice-new"));
        assert.equal(
            authorized.filter(
                (path) => path === "/api/v1/social/users/bob/avatar",
            ).length,
            1,
        );
        readers[0].avatarKey = null;
        await browser.evaluate("window.refreshReceipts()");
        await browser.waitFor(
            `document.querySelector(".messages-status-avatar .messages-status-avatar-fallback") && document.querySelectorAll(".messages-status-avatar img").length === 1`,
        );
        assert.equal(
            await browser.evaluate(
                `document.querySelectorAll(".messages-status-avatar")[1] === window.savedReceipt.bob && document.getSelection().anchorNode === window.savedReceipt.text`,
            ),
            true,
        );
    },
);
