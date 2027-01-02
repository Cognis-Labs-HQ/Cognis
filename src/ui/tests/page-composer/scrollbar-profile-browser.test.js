import test from "node:test";
import assert from "node:assert/strict";
import { skip, startFixture } from "./reuse/browser.js";
import { settleEditor } from "./reuse/editor-pointer.js";
import { assertDocumentScrollbar } from "../integration/reuse/document-scrollbar.js";

const profiles = Object.fromEntries(
    Array.from({ length: 24 }, (_, index) => {
        const columns = index + 1;
        return [
            `cols-${columns}`,
            {
                hidden: [],
                placements: [
                    {
                        id: "form",
                        col: 0,
                        row: 0,
                        w: Math.min(columns, columns % 2 ? 3 : 2),
                        h: 2,
                    },
                    {
                        id: "content",
                        col: 0,
                        row: 2,
                        w: Math.min(columns, 2),
                        h: 2,
                    },
                ],
            },
        ];
    }),
);

async function dimensions(browser) {
    await settleEditor(browser);
    return browser.evaluate(`(() => {
        const card = document.querySelector('.widget-card[data-composer-element="form"]');
        const grid = card.parentElement;
        const width = grid.getBoundingClientRect().width;
        const sheet = getComputedStyle(grid);
        return { width, cols: Number(sheet.getPropertyValue('--grid-cols')), card: card.getBoundingClientRect().width, placement: card.style.gridColumn, viewport: innerWidth, client: document.documentElement.clientWidth, pageWidth: document.documentElement.scrollWidth };
    })()`);
}

function assertProfile(state) {
    const expected = profiles[`cols-${state.cols}`].placements[0];
    assert.equal(state.placement, `1 / span ${expected.w}`);
    assert.ok(state.pageWidth <= state.client + 1);
}

for (const mode of ["grid", "nested"]) {
    for (const [width, overlay] of [
        [390, true],
        [390, false],
        [844, false],
        [1440, false],
    ]) {
        test(
            `${mode} retains profile across ${overlay ? "overlay" : "classic"} document overflow at ${width}px`,
            { skip, timeout: 60000 },
            async (context) => {
                const preference =
                    mode === "nested"
                        ? "responsive-nested-grid"
                        : "responsive-grid";
                const { browser, server } = await startFixture(
                    context,
                    `?mode=${mode}&scenario=feedback`,
                    [width, 1200],
                    {
                        apiHandler(request, response, url) {
                            if (
                                !url.pathname.endsWith(
                                    `/preferences/${preference}`,
                                ) ||
                                request.method !== "GET"
                            )
                                return false;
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
                async function resize(next) {
                    if (!overlay) return browser.resize(next, 1200);
                    await browser.command(
                        "Emulation.setDeviceMetricsOverride",
                        {
                            width: next,
                            height: 1200,
                            deviceScaleFactor: 1,
                            mobile: true,
                        },
                    );
                    await browser.waitFor(`innerWidth === ${next}`);
                    await settleEditor(browser);
                }
                if (overlay) await resize(width);
                await browser.waitFor(
                    "Boolean(document.querySelector('.widget-card[data-composer-element=form]')?.style.gridColumn)",
                );
                const before = await dimensions(browser);
                assertProfile(before);
                await assertDocumentScrollbar(browser, { fits: true });
                await browser.evaluate(
                    "document.querySelector('.workspace').style.minHeight = '120vh'",
                );
                await browser.waitFor(
                    "document.scrollingElement.scrollHeight > document.documentElement.clientHeight + 2",
                );
                const overflowing = await dimensions(browser);
                assertProfile(overflowing);
                if (overlay)
                    assert.equal(overflowing.client, overflowing.viewport);
                else assert.ok(overflowing.client < overflowing.viewport);
                assert.equal(overflowing.cols, before.cols);
                assert.ok(Math.abs(overflowing.width - before.width) < 1);
                assert.ok(Math.abs(overflowing.card - before.card) < 1);
                await assertDocumentScrollbar(browser, { fits: false });
                await browser.evaluate("void fixture.openFixturePopup()");
                await browser.waitFor(
                    "Boolean(document.querySelector('.popup-overlay--visible'))",
                );
                const locked = await dimensions(browser);
                assertProfile(locked);
                assert.equal(locked.cols, before.cols);
                assert.ok(Math.abs(locked.width - before.width) < 1);
                assert.ok(Math.abs(locked.card - before.card) < 1);
                if (!overlay && width === 1440) {
                    await resize(1280);
                    await browser.waitFor(
                        `Number(getComputedStyle(document.querySelector('.widget-card[data-composer-element=form]').parentElement).getPropertyValue('--grid-cols')) !== ${before.cols}`,
                    );
                    assertProfile(await dimensions(browser));
                    await resize(width);
                    await browser.waitFor(
                        `Number(getComputedStyle(document.querySelector('.widget-card[data-composer-element=form]').parentElement).getPropertyValue('--grid-cols')) === ${before.cols}`,
                    );
                    const restoredLock = await dimensions(browser);
                    assert.ok(Math.abs(restoredLock.width - before.width) < 1);
                }
                await browser.evaluate(
                    "document.querySelector('[data-popup-action=close]').click()",
                );
                await browser.waitFor(
                    "!document.querySelector('.popup-overlay')",
                );
                assert.deepEqual(await dimensions(browser), overflowing);
                await browser.evaluate(
                    "document.querySelector('.workspace').style.removeProperty('min-height')",
                );
                await browser.waitFor(
                    "document.documentElement.clientWidth === innerWidth",
                );
                const returned = await dimensions(browser);
                assert.deepEqual(returned, before);
                if (mode === "nested" && !overlay) {
                    await browser.evaluate(
                        "document.querySelector('.sub-composer-inner').parentElement.style.maxWidth = '65%'",
                    );
                    await browser.waitFor(
                        `Number(getComputedStyle(document.querySelector('.sub-composer-inner')).getPropertyValue('--grid-cols')) !== ${before.cols}`,
                    );
                    const local = await dimensions(browser);
                    assertProfile(local);
                    assert.equal(local.viewport, before.viewport);
                    assert.ok(local.cols < before.cols);
                    await browser.evaluate(
                        "document.querySelector('.sub-composer-inner').parentElement.style.removeProperty('max-width')",
                    );
                    await browser.waitFor(
                        `Number(getComputedStyle(document.querySelector('.sub-composer-inner')).getPropertyValue('--grid-cols')) === ${before.cols}`,
                    );
                    assert.deepEqual(await dimensions(browser), before);
                }
                await resize(width === 1440 ? 1280 : width === 390 ? 540 : 700);
                await browser.waitFor(
                    `Number(getComputedStyle(document.querySelector('.widget-card[data-composer-element=form]').parentElement).getPropertyValue('--grid-cols')) !== ${before.cols}`,
                );
                const resized = await dimensions(browser);
                assertProfile(resized);
                assert.notEqual(resized.cols, before.cols);
                await resize(width);
                await browser.waitFor(
                    `Number(getComputedStyle(document.querySelector('.widget-card[data-composer-element=form]').parentElement).getPropertyValue('--grid-cols')) === ${before.cols}`,
                );
                assert.deepEqual(await dimensions(browser), before);
                assert.equal(
                    server.requests.filter(
                        (request) => request.method === "PUT",
                    ).length,
                    0,
                );
            },
        );
    }
}

test(
    "an embedded component shell retains its local width ratio",
    { skip, timeout: 30000 },
    async (context) => {
        const { browser } = await startFixture(context, "", [1440, 1200]);
        const measured = await browser.evaluate(`(() => {
        const component = document.createElement("div");
        component.className = "component-page-window";
        component.style.width = "600px";
        const shell = document.createElement("section");
        shell.className = "app-shell";
        const workspace = document.createElement("div");
        workspace.className = "workspace";
        shell.append(workspace);
        component.append(shell);
        document.body.append(component);
        try {
            return { shell: shell.getBoundingClientRect().width, workspace: workspace.getBoundingClientRect().width };
        } finally {
            component.remove();
        }
    })()`);
        assert.equal(measured.shell, 600);
        assert.ok(Math.abs(measured.workspace - 576) < 1);
    },
);
