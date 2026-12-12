import assert from "node:assert/strict";

/** Checks the document scrollbar without affecting scrollable panes inside the page. */
export async function assertDocumentScrollbar(browser, { fits } = {}) {
    const state = await browser.evaluate(`(() => {
        const root = document.documentElement;
        const rootStyle = getComputedStyle(root);
        const bodyStyle = getComputedStyle(document.body);
        return {
            path: location.pathname,
            overflow: document.scrollingElement.scrollHeight - root.clientHeight,
            gutter: innerWidth - root.clientWidth,
            gutterStyle: rootStyle.scrollbarGutter,
            overflowStyle: rootStyle.overflowY === "visible" ? bodyStyle.overflowY : rootStyle.overflowY,
            fitsPane: Boolean(document.querySelector(".app-shell--viewport-pane")),
            color: rootStyle.scrollbarColor,
        };
    })()`);
    const details = JSON.stringify(state);
    assert.equal(state.gutterStyle, "auto", details);
    assert.notEqual(state.overflowStyle, "scroll", details);
    if (fits ?? state.fitsPane) assert.equal(state.overflow, 0, details);
    if (fits === false) assert.ok(state.overflow > 0, details);
    if (state.overflow <= 0) {
        assert.equal(state.gutter, 0, details);
    } else {
        assert.ok(
            state.overflow > 2,
            `Document has only a few pixels of scroll: ${details}`,
        );
        assert.ok(["auto", "visible"].includes(state.overflowStyle), details);
        assert.notEqual(state.color, "auto", details);
    }
    return state;
}
