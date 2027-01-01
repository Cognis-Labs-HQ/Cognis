import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import {
    createPopupContentApi,
    bindPopupActionIcons,
    fitPopupHeading,
} from "../../popup/content.js";

test("missing decorative icons preserve the localized action label", () => {
    let failed;
    const button = {
        getAttribute: () => "Zeichnen",
        classList: {
            add: (name) => assert.equal(name, "popup-header-action--text"),
        },
    };
    const image = {
        closest: () => button,
        addEventListener: (type, callback) => {
            assert.equal(type, "error");
            failed = callback;
        },
    };
    bindPopupActionIcons({ querySelectorAll: () => [image] });
    failed();
    assert.equal(button.textContent, "Zeichnen");
});

function contentElement({ inert = false, ariaHidden = null } = {}) {
    const classes = new Set();
    const attributes = new Map(
        ariaHidden === null ? [] : [["aria-hidden", ariaHidden]],
    );
    return {
        inert,
        classes,
        classList: {
            add: (name) => classes.add(name),
            remove: (name) => classes.delete(name),
        },
        children: [],
        append(element) {
            this.children.push(element);
        },
        getAttribute: (name) => attributes.get(name) ?? null,
        setAttribute: (name, value) => attributes.set(name, value),
        removeAttribute: (name) => attributes.delete(name),
    };
}

test("popup accessories use the owning heading and refit without changing the caller's control", () => {
    const heading = contentElement();
    const accessory = contentElement();
    let fitted = 0;
    const api = createPopupContentApi(
        { querySelector: () => heading },
        () => fitted++,
    );
    api.appendHeadingAccessory(accessory);
    assert.equal(heading.children[0], accessory);
    assert.equal(accessory.classes.has("popup-heading-accessory"), true);
    assert.equal(fitted, 1);
});

test("popup concealment blurs and blocks its content while preserving prior accessibility state", () => {
    const heading = contentElement();
    const body = contentElement({ inert: true, ariaHidden: "false" });
    const api = createPopupContentApi(
        { querySelectorAll: () => [heading, body] },
        () => {},
    );
    api.setContentConcealed(true);
    api.setContentConcealed(true);
    for (const element of [heading, body]) {
        assert.equal(element.inert, true);
        assert.equal(element.getAttribute("aria-hidden"), "true");
        assert.equal(element.classes.has("popup-content--concealed"), true);
    }
    api.setContentConcealed(false);
    assert.equal(heading.inert, false);
    assert.equal(heading.getAttribute("aria-hidden"), null);
    assert.equal(body.inert, true);
    assert.equal(body.getAttribute("aria-hidden"), "false");
    for (const element of [heading, body])
        assert.equal(element.classes.has("popup-content--concealed"), false);
});

test("heading fit scales detail before the title and restores a wide row", (context) => {
    const { window } = new JSDOM(
        '<div id="overlay"><div class="popup-heading"><h2 class="popup-title">Title</h2><h4 class="popup-title-detail"><span>Detail</span></h4></div></div>',
    );
    context.after(() => window.close());
    const overlay = window.document.querySelector("#overlay");
    const heading = overlay.querySelector(".popup-heading");
    const title = heading.querySelector(".popup-title");
    const detail = heading.querySelector(".popup-title-detail");
    const fragment = detail.firstElementChild;
    const titleScale = () =>
        Number(heading.style.getPropertyValue("--popup-title-scale"));
    const detailScale = () =>
        Number(heading.style.getPropertyValue("--popup-title-detail-scale"));
    let width = 175;
    Object.defineProperty(heading, "clientWidth", { get: () => width });
    Object.defineProperty(title, "scrollWidth", {
        get: () => 100 * titleScale(),
    });
    Object.defineProperty(title, "clientWidth", {
        get: () => Math.min(width, 100 * titleScale()),
    });
    Object.defineProperty(detail, "scrollWidth", {
        get: () => 100 * detailScale(),
    });
    Object.defineProperty(fragment, "scrollWidth", {
        get: () => 100 * detailScale(),
    });
    Object.defineProperty(fragment, "clientWidth", {
        get: () => Math.min(width, 100 * detailScale()),
    });

    fitPopupHeading(overlay, true);
    assert.equal(titleScale(), 1);
    assert.ok(detailScale() < 1 && detailScale() > 0.5);
    assert.equal(
        heading.classList.contains("popup-heading--stacked-detail"),
        false,
    );
    width = 30;
    fitPopupHeading(overlay, false);
    assert.equal(detailScale(), 0.5);
    assert.equal(titleScale(), 0.7);
    assert.equal(
        heading.classList.contains("popup-heading--stacked-detail"),
        false,
    );
    fitPopupHeading(overlay, true);
    assert.equal(
        heading.classList.contains("popup-heading--stacked-detail"),
        true,
    );
    assert.equal(titleScale(), 1);
    assert.equal(detailScale(), 1);
    width = 250;
    fitPopupHeading(overlay, true);
    assert.equal(
        heading.classList.contains("popup-heading--stacked-detail"),
        false,
    );
    assert.equal(titleScale(), 1);
    assert.equal(detailScale(), 1);
});
