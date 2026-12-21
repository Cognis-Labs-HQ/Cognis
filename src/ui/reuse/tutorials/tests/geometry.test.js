import test from "node:test";
import assert from "node:assert/strict";
import {
    clipRectangle,
    calloutViewport,
    shadeRegions,
    tutorialViewport,
    visibleTargetRectangle,
} from "../geometry.js";

const viewport = { offsetLeft: 60, offsetTop: 150, width: 390, height: 400 };

test("short-screen explanations reclaim header space without moving the footer boundary", () => {
    const short = { offsetLeft: 0, offsetTop: 126, width: 568, height: 138 };
    assert.deepEqual(calloutViewport(short, {}), {
        offsetLeft: 0,
        offsetTop: 0,
        width: 568,
        height: 264,
    });
    assert.deepEqual(
        calloutViewport(short, { visualViewport: { offsetTop: 20 } }),
        { offsetLeft: 0, offsetTop: 20, width: 568, height: 244 },
    );
    assert.equal(calloutViewport(viewport, {}), viewport);
});

function target(bounds, parent) {
    return {
        getBoundingClientRect: () => bounds,
        contains: () => false,
        parentElement: parent,
        ownerDocument: {
            defaultView: { getComputedStyle: (element) => element.style },
        },
    };
}

test("visible highlighting clips oversized areas to an offset visual viewport", () => {
    const element = target({
        left: -1000,
        top: -900,
        right: 3000,
        bottom: 4000,
    });
    assert.deepEqual(visibleTargetRectangle(element, viewport, 12), {
        left: 68,
        top: 158,
        right: 442,
        bottom: 542,
        width: 374,
        height: 384,
    });
});

test("scrolling ancestors clip highlights per axis without growing padding beyond the visible content", () => {
    const scroller = {
        style: { overflowX: "hidden", overflowY: "auto" },
        clientLeft: 2,
        clientTop: 2,
        clientWidth: 200,
        clientHeight: 240,
        getBoundingClientRect: () => ({
            left: 80,
            top: 200,
            right: 284,
            bottom: 444,
        }),
        parentElement: null,
    };
    const element = target(
        { left: 70, top: 100, right: 400, bottom: 1500 },
        scroller,
    );
    assert.deepEqual(visibleTargetRectangle(element, viewport, 10), {
        left: 82,
        top: 202,
        right: 282,
        bottom: 442,
        width: 200,
        height: 240,
    });
    scroller.style.overflowX = "visible";
    assert.equal(visibleTargetRectangle(element, viewport, 10).width, 342);
});

test("fully clipped and offscreen targets have no misleading highlight", () => {
    assert.equal(
        visibleTargetRectangle(
            target({ left: 0, top: 900, right: 200, bottom: 1000 }),
            viewport,
        ),
        null,
    );
    assert.equal(
        clipRectangle(
            { left: 10, top: 10, right: 20, bottom: 20 },
            { left: 20, top: 0, right: 30, bottom: 100 },
        ),
        null,
    );
});

test("page targets avoid shell chrome while header targets retain their own viewport", () => {
    const element = { contains: () => false };
    const header = {
        contains: (candidate) => candidate === header,
        getBoundingClientRect: () => ({
            left: 0,
            top: 4,
            right: 800,
            bottom: 140,
            width: 800,
            height: 136,
        }),
    };
    const footer = {
        contains: () => false,
        getBoundingClientRect: () => ({
            left: 0,
            top: 560,
            right: 800,
            bottom: 600,
            width: 800,
            height: 40,
        }),
    };
    const window = { innerWidth: 800, innerHeight: 600 };
    const document = {
        querySelector: (selector) =>
            selector === ".site-header" ? header : footer,
    };
    assert.deepEqual(tutorialViewport(window, document, element), {
        offsetLeft: 0,
        offsetTop: 140,
        width: 800,
        height: 420,
    });
    assert.deepEqual(tutorialViewport(window, document, header), {
        offsetLeft: 0,
        offsetTop: 0,
        width: 800,
        height: 560,
    });
});

test("shade excludes controls and targets even when their regions overlap or extend offscreen", () => {
    const bounds = { left: 0, top: 0, right: 120, bottom: 100 };
    for (const highlight of [
        { left: 10, top: 10, right: 110, bottom: 30 },
        { left: -20, top: -20, right: 140, bottom: 85 },
    ]) {
        const menu = { left: 35, top: 75, right: 85, bottom: 95 };
        const regions = shadeRegions(bounds, [highlight, menu]);
        for (let row = 0; row < 100; row++) {
            for (let column = 0; column < 120; column++) {
                const contains = (rectangle) =>
                    column >= rectangle.left &&
                    column < rectangle.right &&
                    row >= rectangle.top &&
                    row < rectangle.bottom;
                assert.equal(
                    regions.filter(contains).length,
                    contains(highlight) || contains(menu) ? 0 : 1,
                );
            }
        }
    }
});

test("broadcast notices reserve visible space for callouts while retaining header highlights", () => {
    const banner = {
        contains: () => false,
        getBoundingClientRect: () => ({
            left: 0,
            top: 0,
            right: 800,
            bottom: 64,
            width: 800,
            height: 64,
        }),
    };
    const document = {
        querySelector: (selector) =>
            selector === "#site-top-banners" ? banner : null,
    };
    const window = { innerWidth: 800, innerHeight: 600 };
    const viewport = tutorialViewport(window, document, {
        contains: () => false,
    });
    assert.equal(viewport.offsetTop, 64);
    assert.equal(viewport.height, 536);
    assert.deepEqual(
        shadeRegions({ left: 0, top: 0, right: 800, bottom: 600 }, [
            banner.getBoundingClientRect(),
        ]),
        [{ left: 0, top: 64, right: 800, bottom: 600 }],
    );
});

test("floating dock highlights follow actual control height below the reserved footer boundary", () => {
    for (const buttons of [1, 2, 3]) {
        const bounds = {
            left: 330,
            right: 374,
            top: 600 - 18 - buttons * 44 - (buttons - 1) * 10,
            bottom: 582,
        };
        const element = target(bounds);
        element.closest = () => element;
        element.ownerDocument.defaultView.innerHeight = 600;
        const visible = visibleTargetRectangle(
            element,
            { offsetLeft: 0, offsetTop: 80, width: 390, height: 480 },
            8,
        );
        assert.equal(visible.top, bounds.top - 8);
        assert.equal(visible.bottom, bounds.bottom + 8);
        assert.equal(visible.height, bounds.bottom - bounds.top + 16);
    }
});

test("overlay input highlights retain their full height when covering shell chrome", () => {
    const header = {
        contains: () => false,
        getBoundingClientRect: () => ({
            left: 0,
            right: 800,
            top: 0,
            bottom: 140,
            width: 800,
            height: 140,
        }),
    };
    const document = {
        querySelector: (selector) =>
            selector === ".site-header" ? header : null,
    };
    const window = { innerWidth: 800, innerHeight: 600 };
    const input = target({ left: 100, right: 620, top: 100, bottom: 144 });
    const overlayViewport = tutorialViewport(
        window,
        document,
        input,
        "overlay",
    );
    assert.equal(overlayViewport.offsetTop, 0);
    const highlight = visibleTargetRectangle(input, overlayViewport, 8);
    assert.equal(highlight.top, 92);
    assert.equal(highlight.bottom, 152);
    assert.equal(highlight.height, 60);
    assert.equal(tutorialViewport(window, document, input).offsetTop, 140);
});

test("open popovers escape page clipping but still clip their own content", () => {
    const page = {
        style: { overflowX: "hidden", overflowY: "hidden" },
        clientLeft: 0,
        clientTop: 0,
        clientWidth: 100,
        clientHeight: 100,
        getBoundingClientRect: () => ({ left: 80, top: 180 }),
    };
    let open = false;
    const popover = {
        ...page,
        ...target({ left: 220, top: 300, right: 320, bottom: 400 }, page),
        showPopover() {
            open = true;
        },
        matches: (selector) => selector === ":popover-open" && open,
    };
    assert.equal(visibleTargetRectangle(popover, viewport, 8), null);
    popover.showPopover();
    assert.deepEqual(visibleTargetRectangle(popover, viewport, 8), {
        left: 212,
        top: 292,
        right: 328,
        bottom: 408,
        width: 116,
        height: 116,
    });
    const child = target(
        { left: 200, top: 320, right: 300, bottom: 370 },
        popover,
    );
    assert.deepEqual(visibleTargetRectangle(child, viewport), {
        left: 220,
        top: 320,
        right: 300,
        bottom: 370,
        width: 80,
        height: 50,
    });
});
