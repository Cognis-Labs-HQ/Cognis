import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
    findChromium,
    launchChromium,
} from "../../../tests/integration/chromium.js";
import { serveBrowserFixture } from "../../../tests/integration/fixture-server.js";

const executable = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();
const skip =
    !executable && "Enable COGNIS_BROWSER_TESTS=1 with Chromium installed.";

async function setup(context) {
    const server = await serveBrowserFixture(
        fileURLToPath(new URL("./fixtures/gestures/", import.meta.url)),
    );
    context.after(() => server.close());
    const browser = await launchChromium(executable);
    context.after(() => browser.close());
    await browser.resize(900, 700);
    await browser.command("Page.navigate", { url: server.url });
    await browser.waitFor("Boolean(window.fixture)");
    return browser;
}

function mouse(browser, type, clientX, clientY, pressed) {
    return browser.command("Input.dispatchMouseEvent", {
        type,
        x: clientX,
        y: clientY,
        button: type === "mouseMoved" && !pressed ? "none" : "left",
        buttons: pressed ? 1 : 0,
        clickCount: 1,
    });
}

function touch(browser, type, touchPoints) {
    return browser.command("Input.dispatchTouchEvent", { type, touchPoints });
}

function point(id, clientX, clientY) {
    return { id, x: clientX, y: clientY, radiusX: 2, radiusY: 2 };
}

test(
    "native pointer capture loss stops a drag and abort retains caller content",
    { skip, timeout: 30000 },
    async (context) => {
        const browser = await setup(context);
        const initial = await browser.evaluate("fixture.rectangle()");
        const clientX = initial.x + 80;
        const clientY = initial.y + 40;
        await mouse(browser, "mousePressed", clientX, clientY, true);
        assert.equal(await browser.evaluate("fixture.captured[0].held"), true);
        await mouse(browser, "mouseMoved", clientX - 50, clientY - 30, true);
        const moved = await browser.evaluate("fixture.rectangle()");
        assert.equal(moved.x, initial.x - 50);
        assert.equal(moved.y, initial.y - 30);
        await browser.evaluate("fixture.loseCapture()");
        await mouse(browser, "mouseMoved", clientX - 65, clientY - 25, true);
        await browser.waitFor(
            "fixture.events.some(event => event.type === 'lostpointercapture' && event.target === 'handle')",
        );
        assert.deepEqual(await browser.evaluate("fixture.rectangle()"), moved);
        await mouse(
            browser,
            "mouseReleased",
            clientX - 65,
            clientY - 25,
            false,
        );
        await mouse(browser, "mousePressed", moved.x + 80, moved.y + 40, true);
        assert.equal(
            await browser.evaluate("fixture.captured.at(-1).held"),
            true,
        );
        await browser.evaluate("fixture.abort()");
        assert.equal(
            await browser.evaluate("fixture.captured.at(-1).held"),
            false,
        );
        assert.equal(await browser.evaluate("fixture.closeCount"), 0);
        assert.equal(
            await browser.evaluate(
                "document.querySelector('#panel #action').isConnected",
            ),
            true,
        );
        assert.equal(
            await browser.evaluate(
                "document.querySelector('.floating-window-toolbar')",
            ),
            null,
        );
        await mouse(
            browser,
            "mouseReleased",
            moved.x + 80,
            moved.y + 40,
            false,
        );
        assert.equal(
            browser.events.filter(
                (event) => event.method === "Runtime.exceptionThrown",
            ).length,
            0,
        );
    },
);

for (const peerKind of ["move", "resize"])
    test(
        `native second ${peerKind} touch cannot replace a moving pointer or end its gesture`,
        { skip, timeout: 30000 },
        async (context) => {
            const browser = await setup(context);
            await browser.command("Emulation.setTouchEmulationEnabled", {
                enabled: true,
                maxTouchPoints: 2,
            });
            const initial = await browser.evaluate("fixture.rectangle()");
            const clientX = initial.x + 80;
            const clientY = initial.y + 40;
            const first = point(1, clientX, clientY);
            await touch(browser, "touchStart", [first]);
            assert.equal(
                await browser.evaluate("fixture.captured[0].held"),
                true,
            );
            const next = point(1, clientX - 35, clientY - 20);
            await touch(browser, "touchMove", [next]);
            await browser.waitFor(
                `fixture.rectangle().x === ${initial.x - 35}`,
            );
            const moved = await browser.evaluate("fixture.rectangle()");
            assert.equal(moved.x, initial.x - 35);
            const peer =
                peerKind === "resize"
                    ? point(
                          2,
                          moved.x + moved.width - 10,
                          moved.y + moved.height - 10,
                      )
                    : point(2, moved.x + 120, moved.y + 40);
            await touch(browser, "touchStart", [next, peer]);
            assert.equal(await browser.evaluate("fixture.pointers.length"), 2);
            assert.equal(
                await browser.evaluate("fixture.pointers[1].target"),
                peerKind === "resize" ? "bottom-right" : "handle",
            );
            await touch(browser, "touchMove", [
                next,
                point(2, peer.x + 70, peer.y + 25),
            ]);
            await browser.waitFor(
                "fixture.events.some(event => event.type === 'pointermove' && event.id === fixture.pointers[1].id)",
            );
            assert.deepEqual(
                await browser.evaluate("fixture.rectangle()"),
                moved,
            );
            await touch(browser, "touchEnd", [
                point(2, peer.x + 70, peer.y + 25),
            ]);
            await browser.waitFor(
                "fixture.events.some(event => event.type === 'pointerup' && event.id === fixture.pointers[1].id)",
            );
            const last = point(1, clientX - 75, clientY - 45);
            await touch(browser, "touchMove", [last]);
            await browser.waitFor(
                `fixture.rectangle().x === ${initial.x - 75}`,
            );
            const final = await browser.evaluate("fixture.rectangle()");
            assert.equal(final.x, initial.x - 75);
            assert.equal(final.y, initial.y - 45);
            await touch(browser, "touchCancel", []);
            await browser.waitFor(
                "fixture.events.some(event => event.type === 'pointercancel' && event.id === fixture.pointers[0].id)",
            );
            assert.equal(
                await browser.evaluate(
                    "fixture.captured.some(({ held }) => held)",
                ),
                false,
            );
            assert.deepEqual(
                await browser.evaluate("fixture.rectangle()"),
                final,
            );
            assert.equal(await browser.evaluate("fixture.closeCount"), 0);
            assert.equal(
                browser.events.filter(
                    (event) => event.method === "Runtime.exceptionThrown",
                ).length,
                0,
            );
        },
    );
