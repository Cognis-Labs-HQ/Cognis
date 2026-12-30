import test from "node:test";
import assert from "node:assert/strict";
import { skip, startFixture } from "./reuse/browser.js";
import { settleEditor } from "./reuse/editor-pointer.js";

for (const mode of ["grid", "nested"]) {
    for (const viewport of [
        [390, 844],
        [844, 900],
        [1440, 900],
    ]) {
        test(
            `${mode} ${viewport[0]}px preserves remainder widths through Done and reload`,
            { skip, timeout: 60000 },
            async (context) => {
                const key =
                    mode === "nested"
                        ? "responsive-nested-grid"
                        : "responsive-grid";
                const profiles = Object.fromEntries(
                    Array.from({ length: 24 }, (_, index) => {
                        const columns = index + 2;
                        const split = Math.floor(columns / 2);
                        return [
                            `cols-${columns}`,
                            {
                                hidden: [],
                                placements: [
                                    {
                                        id: "first",
                                        col: 0,
                                        row: 0,
                                        w: split,
                                        h: 3,
                                    },
                                    {
                                        id: "fill",
                                        col: split,
                                        row: 0,
                                        w: columns - split,
                                        h: 3,
                                    },
                                ],
                            },
                        ];
                    }),
                );
                let initialRead = true;
                const { browser, server } = await startFixture(
                    context,
                    `?mode=${mode}&scenario=remainder-width&empty-toolbar`,
                    viewport,
                    {
                        apiHandler(request, response, url) {
                            if (
                                !initialRead ||
                                request.method !== "GET" ||
                                !url.pathname.endsWith(`/preferences/${key}`)
                            )
                                return false;
                            initialRead = false;
                            response.end(
                                JSON.stringify({
                                    data: {
                                        layoutJson: JSON.stringify({
                                            layoutsByGrid: profiles,
                                        }),
                                    },
                                }),
                            );
                            return true;
                        },
                    },
                );
                const before = await sharedRow(browser);
                await browser.evaluate(
                    `document.querySelector('#composer-edit-toggle').click()`,
                );
                await browser.waitFor(
                    `Boolean(document.querySelector('.composer-cell[data-composer-element="fill"]'))`,
                );
                const editing = await sharedRow(browser);
                assert.ok(
                    Math.abs(editing.width - before.width) <= 1,
                    "Entering editing retains the fill card width",
                );
                await resizeWithKeyboard(browser, "ArrowLeft");
                const narrower = await sharedRow(browser);
                assert.ok(
                    narrower.width < editing.width,
                    "Keyboard input can shrink a fill card",
                );
                await resizeWithKeyboard(browser, "ArrowRight");
                const restored = await sharedRow(browser);
                assert.ok(
                    Math.abs(restored.width - editing.width) <= 1,
                    "Keyboard input restores the authored remainder width",
                );
                await browser.evaluate(
                    `document.querySelector('.composer-done-btn').click()`,
                );
                await browser.waitFor(
                    `!document.querySelector('.composer-cell')`,
                );
                const saved = server.layouts.get(key);
                assert.ok(saved, "Done persists through the preferences API");
                assert.deepEqual(
                    saved.layoutsByGrid,
                    profiles,
                    "Done preserves both cards' authored geometry",
                );
                await sharedRow(browser);
                await browser.command("Page.reload");
                await browser.waitFor(`Boolean(window.fixture?.ready)`);
                const reloaded = await sharedRow(browser);
                assert.ok(
                    Math.abs(reloaded.width - before.width) <= 1,
                    "Reload restores the same remainder width",
                );
                assert.equal(
                    browser.events.filter(
                        (event) => event.method === "Runtime.exceptionThrown",
                    ).length,
                    0,
                );
            },
        );
    }
}

async function sharedRow(browser) {
    await browser.waitFor(
        `Boolean(document.querySelector('[data-composer-element="fill"]'))`,
    );
    await settleEditor(browser);
    const geometry = await browser.evaluate(`(() => {
        const card = document.querySelector('[data-composer-element="fill"]');
        const first = document.querySelector('[data-composer-element="first"]');
        const bounds = card.getBoundingClientRect();
        const other = first.getBoundingClientRect();
        const grid = card.parentElement.getBoundingClientRect();
        return {
            width: bounds.width,
            gridWidth: grid.width,
            top: bounds.top,
            firstTop: other.top,
            left: bounds.left,
            firstRight: other.right,
            right: bounds.right,
            gridRight: grid.right,
        };
    })()`);
    assert.ok(
        geometry.width < geometry.gridWidth,
        "Fill consumes the remainder rather than a full row",
    );
    assert.ok(
        Math.abs(geometry.top - geometry.firstTop) <= 1,
        "Cards share their authored row",
    );
    assert.ok(
        geometry.left >= geometry.firstRight - 1,
        "Cards remain disjoint",
    );
    assert.ok(
        geometry.right <= geometry.gridRight + 1,
        "Fill stays within the grid",
    );
    return geometry;
}

async function resizeWithKeyboard(browser, key) {
    await browser.callFunction(
        `function(key) {
            document.querySelector('.composer-cell[data-composer-element="fill"]').dispatchEvent(
                new KeyboardEvent('keydown', { key, shiftKey: true, bubbles: true, cancelable: true }),
            );
        }`,
        [key],
    );
    await settleEditor(browser);
}
