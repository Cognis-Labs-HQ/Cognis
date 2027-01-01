/**
 * Decorative action icons retain their caller-supplied labels when unavailable.
 * @returns {void}
 */

import { bindCapability } from "../capabilities.js";

const log = bindCapability("ui:log");

export function bindPopupActionIcons(overlay) {
    for (const image of overlay.querySelectorAll(
        ".popup-header-action-icon img",
    )) {
        image.addEventListener(
            "error",
            () => {
                const button = image.closest(".popup-header-action");
                if (!button) return;
                button.textContent = button.getAttribute("aria-label");
                button.classList.add("popup-header-action--text");
                void log("info", "[popup] action icon unavailable", {
                    operation: "renderActionIcon",
                });
            },
            { once: true },
        );
    }
}

/** Owner-controlled heading accessories and reversible visual/accessibility concealment. */
export function createPopupContentApi(overlay, refitHeading) {
    const concealedState = new WeakMap();
    return {
        appendHeadingAccessory(element) {
            const heading = overlay.querySelector(".popup-heading");
            if (!heading || !element?.classList)
                throw new TypeError("popup_heading_accessory_unavailable");
            element.classList.add("popup-heading-accessory");
            heading.append(element);
            refitHeading();
        },
        setContentConcealed(concealed) {
            for (const element of overlay.querySelectorAll(
                ".popup-heading, .popup-body",
            )) {
                if (concealed) {
                    if (!concealedState.has(element)) {
                        concealedState.set(element, {
                            inert: element.inert,
                            ariaHidden: element.getAttribute("aria-hidden"),
                        });
                    }
                    element.inert = true;
                    element.setAttribute("aria-hidden", "true");
                    element.classList.add("popup-content--concealed");
                } else if (concealedState.has(element)) {
                    const previous = concealedState.get(element);
                    element.inert = previous.inert;
                    if (previous.ariaHidden === null)
                        element.removeAttribute("aria-hidden");
                    else
                        element.setAttribute(
                            "aria-hidden",
                            previous.ariaHidden,
                        );
                    element.classList.remove("popup-content--concealed");
                    concealedState.delete(element);
                }
            }
        },
    };
}

export function fitPopupHeading(overlay, stackTitleDetailOnOverflow) {
    const heading = overlay.querySelector(".popup-heading");
    const titleElement = heading?.querySelector(".popup-title");
    const detailElement = heading?.querySelector(".popup-title-detail");
    if (!heading || !titleElement) return;
    heading.classList.remove("popup-heading--stacked-detail");
    heading.style.setProperty("--popup-title-scale", "1");
    heading.style.setProperty("--popup-title-detail-scale", "1");
    const window = overlay.ownerDocument.defaultView;
    const style = window.getComputedStyle(heading);
    const gap = Number.parseFloat(style.columnGap || style.gap) || 0;
    const contentWidth = () =>
        Array.from(heading.children).reduce(
            (width, element) => width + element.scrollWidth,
            gap * Math.max(0, heading.children.length - 1),
        );
    let detailScale = 1;
    while (
        detailElement &&
        contentWidth() > heading.clientWidth &&
        detailScale > 0.5
    ) {
        detailScale = Math.max(0.5, detailScale - 0.05);
        heading.style.setProperty(
            "--popup-title-detail-scale",
            String(detailScale),
        );
    }
    let titleScale = 1;
    while (contentWidth() > heading.clientWidth && titleScale > 0.7) {
        titleScale = Math.max(0.7, titleScale - 0.05);
        heading.style.setProperty("--popup-title-scale", String(titleScale));
    }
    const detailIsStressed = Array.from(detailElement?.children ?? []).some(
        (element) => {
            const elementStyle = window.getComputedStyle(element);
            const lineHeight = Number.parseFloat(elementStyle.lineHeight);
            return (
                element.scrollWidth > element.clientWidth + 1 ||
                (Number.isFinite(lineHeight) &&
                    element.scrollHeight > lineHeight * 1.5)
            );
        },
    );
    if (
        stackTitleDetailOnOverflow &&
        (titleElement.scrollWidth > titleElement.clientWidth + 1 ||
            detailIsStressed)
    ) {
        heading.classList.add("popup-heading--stacked-detail");
        heading.style.setProperty("--popup-title-scale", "1");
        heading.style.setProperty("--popup-title-detail-scale", "1");
    }
}
