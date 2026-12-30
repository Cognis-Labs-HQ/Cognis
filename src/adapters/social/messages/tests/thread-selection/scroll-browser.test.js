import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { serveBrowserFixture } from "../../../../../ui/tests/integration/fixture-server.js";
import {
    findChromium,
    launchChromium,
} from "../../../../../ui/tests/integration/chromium.js";

const executable = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "an offset thread keeps its first visible message fixed when an earlier row grows",
    { skip: !executable && "Requires Chromium", timeout: 30000 },
    async (context) => {
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("../fixtures/responsive/", import.meta.url)),
            {
                staticRoots: {
                    "/static/adapters/social/messages/": fileURLToPath(
                        new URL("../../ui/", import.meta.url),
                    ),
                },
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(executable);
        context.after(() => browser.close());
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("window.fixtureReady === true");
        for (const mode of ["none", "auto"]) {
            const result = await browser.callFunction(
                `async function (mode) {
                    const { createThreadView } = await import("/static/adapters/social/messages/thread-dom.js");
                    const list = document.querySelector(".messages-thread-list");
                    list.style.overflowAnchor = mode;
                    const header = list.closest(".messages-thread").querySelector(".messages-thread-topbar");
                    header.style.height = "124px";
                    const messages = Array.from({ length: 32 }, (_, index) => ({ id: String(index) }));
                    const view = createThreadView(list, { roomId: "test" });
                    function publish(extraHeight) {
                        const rows = messages.map(({ id }) => {
                            const height = 48 + (id === "6" ? extraHeight : 0);
                            return '<div class="messages-message-row" data-message-id="' + id +
                                '" data-thread-key="' + id + '"><div style="height:' + height +
                                'px">' + id + '</div></div>';
                        });
                        view.publish(rows.join(""), { messages, remoteCoverage: [] });
                    }
                    publish(0);
                    const anchor = list.children[7];
                    const top = () => anchor.getBoundingClientRect().top - list.getBoundingClientRect().top;
                    list.scrollTop += top() + 12;
                    const before = top();
                    publish(36);
                    view.finish();
                    return { before, after: top(), external: anchor.offsetParent !== list };
                }`,
                [mode],
            );
            assert.equal(result.external, true);
            assert.ok(Math.abs(result.before + 12) < 1);
            assert.ok(
                Math.abs(result.after - result.before) < 1,
                JSON.stringify({ mode, ...result }),
            );
        }
    },
);
