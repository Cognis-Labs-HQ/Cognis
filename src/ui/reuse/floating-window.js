/**
 * Adds reusable, viewport-constrained moving and resizing to floating UI.
 *
 * Public exports:
 * - `makeFloatingWindow` — makes an element movable by a handle and resizable.
 *
 * Also contributes `ui:makeFloatingWindow` so external components can use the
 * host-owned behavior through `uiCtx` without importing Cognis internals.
 *
 * @example
 * const release = makeFloatingWindow(panel, {
 *     handle: panel.querySelector("[data-window-handle]"),
 *     signal,
 * });
 * release.updateMinimumSize({ width: 320, height: 180 });
 *
 * @param {HTMLElement} element - Floating window to control.
 * @param {{handle?: HTMLElement | null, boundaryElement?: HTMLElement | null, signal?: AbortSignal, minWidth?: number, minHeight?: number, width?: string, height?: string, right?: string, bottom?: string, zIndex?: number, portal?: boolean, topLayer?: boolean, preserveBrowsingContext?: boolean, allowOrientationSwap?: boolean, closeButton?: {label: string, onClose: () => void}}} options
 * @returns {(() => void) & {updateMinimumSize: (size: {width: number, height: number}) => boolean}} Idempotent cleanup with a minimum-size updater.
 */
import { uiCtx } from "./ui-ctx.js";

const FLOATING_WINDOW_STYLESHEET = "/static/styles/reuse/floating-window.css";
const ORIENTATION_HYSTERESIS = 0.1;
const MANAGED_STYLE_PROPERTIES = [
    "position",
    "left",
    "top",
    "right",
    "bottom",
    "width",
    "height",
    "minWidth",
    "minHeight",
    "zIndex",
];

function ensureFloatingWindowStyles() {
    if (typeof document === "undefined" || !document.head) return;
    if (document.querySelector(`link[href="${FLOATING_WINDOW_STYLESHEET}"]`))
        return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FLOATING_WINDOW_STYLESHEET;
    document.head.append(link);
}

function movePreservingState(
    parent,
    element,
    before = null,
    requireStatePreservation = false,
) {
    if (
        !parent ||
        !element ||
        parent === element ||
        element.contains?.(parent)
    ) {
        return false;
    }
    const validSibling = before?.parentNode === parent ? before : null;
    if (typeof parent?.moveBefore === "function") {
        try {
            parent.moveBefore(element, validSibling);
            return true;
        } catch (error) {
            if (error?.name !== "HierarchyRequestError") throw error;
        }
    }
    if (requireStatePreservation) return false;
    try {
        if (validSibling) {
            parent.insertBefore(element, validSibling);
        } else {
            parent.append(element);
        }
        return true;
    } catch (error) {
        if (error?.name !== "HierarchyRequestError") throw error;
        return false;
    }
}

function createFloatingWindowChrome(element, closeButton, release) {
    if (typeof document === "undefined" || !document.createElement) {
        return { toolbar: null, resizeHandles: [], remove: () => {} };
    }
    const toolbar = document.createElement("div");
    toolbar.className = "floating-window-toolbar";
    toolbar.setAttribute("aria-hidden", "true");
    let closeControl = null;
    if (closeButton?.label && typeof closeButton.onClose === "function") {
        closeControl = document.createElement("button");
        closeControl.type = "button";
        closeControl.className = "floating-window-close btn-close btn-neutral";
        closeControl.setAttribute("aria-label", closeButton.label);
        closeControl.setAttribute("title", closeButton.label);
        closeControl.addEventListener("click", () => {
            release();
            closeButton.onClose();
        });
    }
    const createResizeHandle = (edge) => {
        const resizeHandle = document.createElement("div");
        resizeHandle.className = `floating-window-resize-handle floating-window-resize-handle--${edge}`;
        resizeHandle.dataset.resizeEdge = edge;
        resizeHandle.setAttribute("aria-hidden", "true");
        if (typeof document.createElementNS === "function") {
            const svg = document.createElementNS(
                "http://www.w3.org/2000/svg",
                "svg",
            );
            svg.setAttribute("viewBox", "0 0 18 18");
            svg.setAttribute("focusable", "false");
            const path = document.createElementNS(
                "http://www.w3.org/2000/svg",
                "path",
            );
            path.setAttribute("d", "M4 16 16 4M9 16l7-7M14 16l2-2");
            svg.append(path);
            resizeHandle.append(svg);
        }
        return resizeHandle;
    };
    const resizeHandles = [
        createResizeHandle("top-left"),
        createResizeHandle("bottom-right"),
    ];
    element.append(toolbar, ...resizeHandles);
    if (closeControl) element.append(closeControl);
    return {
        toolbar,
        resizeHandles,
        remove: () => {
            toolbar.remove();
            closeControl?.remove();
            for (const resizeHandle of resizeHandles) resizeHandle.remove();
        },
    };
}

export function makeFloatingWindow(
    element,
    {
        handle = element,
        boundaryElement = null,
        signal,
        minWidth: initialMinWidth = 240,
        minHeight: initialMinHeight = 160,
        width = "min(32vw, 24rem)",
        height = "min(32vh, 15rem)",
        right = "1rem",
        bottom = "1rem",
        zIndex = 1201,
        portal = !boundaryElement,
        topLayer = portal,
        preserveBrowsingContext = false,
        allowOrientationSwap = true,
        closeButton,
    } = {},
) {
    if (!element || !handle) {
        const release = () => {};
        release.updateMinimumSize = () => false;
        return release;
    }
    const controller = new AbortController();
    let minWidth = initialMinWidth;
    let minHeight = initialMinHeight;
    let minimumOrientation = "horizontal";
    let gesture = null;
    let released = false;
    const hadPopoverAttribute = element.hasAttribute?.("popover") ?? false;
    const previousPopoverValue = element.getAttribute?.("popover");
    let shownInTopLayer = false;
    const originalParent = element.parentNode ?? element.parentElement;
    const portalElement = originalParent?.matches?.(".component-page-stage")
        ? originalParent
        : element;
    const portalParent =
        portalElement.parentNode ?? portalElement.parentElement;
    const portalNextSibling = portalElement.nextSibling;
    const previousStyles = Object.fromEntries(
        MANAGED_STYLE_PROPERTIES.map((property) => [
            property,
            element.style[property] ?? "",
        ]),
    );

    ensureFloatingWindowStyles();
    let portalMoved = false;
    if (portal && document.body && portalElement.parentNode !== document.body) {
        portalMoved = movePreservingState(
            document.body,
            portalElement,
            null,
            preserveBrowsingContext,
        );
    }
    let releaseFloatingWindow = () => {};
    const chrome = createFloatingWindowChrome(element, closeButton, () =>
        releaseFloatingWindow(),
    );
    element.classList.add("floating-window");
    handle.classList.add("floating-window-handle");
    chrome.toolbar?.classList.add("floating-window-handle");
    element.style.position = boundaryElement ? "absolute" : "fixed";
    element.style.right = right;
    element.style.bottom = bottom;
    element.style.width = width;
    element.style.height = height;
    element.style.minWidth = `${minWidth}px`;
    element.style.minHeight = `${minHeight}px`;
    element.style.zIndex = String(zIndex);
    if (topLayer && typeof element.showPopover === "function") {
        element.setAttribute("popover", "manual");
        try {
            element.showPopover();
            shownInTopLayer = true;
        } catch {
            if (hadPopoverAttribute) {
                element.setAttribute("popover", previousPopoverValue ?? "");
            } else {
                element.removeAttribute("popover");
            }
        }
    }

    const getBoundary = () => {
        if (boundaryElement) {
            const bounds = boundaryElement.getBoundingClientRect();
            return {
                element: boundaryElement,
                left:
                    bounds.left +
                    boundaryElement.clientLeft -
                    boundaryElement.scrollLeft,
                top:
                    bounds.top +
                    boundaryElement.clientTop -
                    boundaryElement.scrollTop,
                width: boundaryElement.clientWidth,
                height: Math.max(
                    boundaryElement.clientHeight,
                    boundaryElement.scrollHeight,
                ),
            };
        }
        if (shownInTopLayer) {
            return {
                element: null,
                left: 0,
                top: 0,
                width: window.innerWidth,
                height: window.innerHeight,
            };
        }
        const stage = element.closest?.(".component-page-stage");
        const stageRectangle = stage?.getBoundingClientRect?.();
        if (stageRectangle?.width > 0 && stageRectangle?.height > 0) {
            return {
                element: stage,
                left: stageRectangle.left,
                top: stageRectangle.top,
                width: stageRectangle.width,
                height: stageRectangle.height,
            };
        }
        return {
            element: null,
            left: 0,
            top: 0,
            width: window.innerWidth,
            height: window.innerHeight,
        };
    };
    const constrain = () => {
        const rectangle = element.getBoundingClientRect();
        const boundary = getBoundary();
        element.style.minWidth = `${Math.min(minWidth, boundary.width)}px`;
        element.style.minHeight = `${Math.min(minHeight, boundary.height)}px`;
        const convertAnchors =
            element.style.right !== "auto" || element.style.bottom !== "auto";
        const width = Math.min(rectangle.width, boundary.width);
        const height = Math.min(rectangle.height, boundary.height);
        const viewportLeft = Math.max(
            boundary.left,
            Math.min(rectangle.left, boundary.left + boundary.width - width),
        );
        const viewportTop = Math.max(
            boundary.top,
            Math.min(rectangle.top, boundary.top + boundary.height - height),
        );
        const left = viewportLeft - boundary.left;
        const top = viewportTop - boundary.top;
        if (Math.abs(rectangle.width - width) > 0.5)
            element.style.width = `${width}px`;
        if (Math.abs(rectangle.height - height) > 0.5)
            element.style.height = `${height}px`;
        if (convertAnchors || Math.abs(rectangle.left - left) > 0.5)
            element.style.left = `${left}px`;
        if (convertAnchors || Math.abs(rectangle.top - top) > 0.5)
            element.style.top = `${top}px`;
        element.style.right = "auto";
        element.style.bottom = "auto";
    };
    const updateMinimumSize = ({ width: nextWidth, height: nextHeight }) => {
        if (
            released ||
            !Number.isFinite(nextWidth) ||
            nextWidth <= 0 ||
            !Number.isFinite(nextHeight) ||
            nextHeight <= 0
        )
            return false;
        const rectangle = element.getBoundingClientRect();
        minWidth = nextWidth;
        minHeight = nextHeight;
        minimumOrientation = "horizontal";
        element.style.minWidth = `${minWidth}px`;
        element.style.minHeight = `${minHeight}px`;
        if (rectangle.width >= minWidth && rectangle.height >= minHeight)
            return true;
        const boundary = getBoundary();
        const width = Math.min(
            Math.max(rectangle.width, minWidth),
            boundary.width,
        );
        const height = Math.min(
            Math.max(rectangle.height, minHeight),
            boundary.height,
        );
        const viewportLeft = Math.max(
            boundary.left,
            Math.min(rectangle.left, boundary.left + boundary.width - width),
        );
        const viewportTop = Math.max(
            boundary.top,
            Math.min(rectangle.top, boundary.top + boundary.height - height),
        );
        element.style.width = `${width}px`;
        element.style.height = `${height}px`;
        element.style.left = `${viewportLeft - boundary.left}px`;
        element.style.top = `${viewportTop - boundary.top}px`;
        element.style.right = "auto";
        element.style.bottom = "auto";
        return true;
    };
    const applyResizeOrientation = (requestedWidth, requestedHeight) => {
        if (!allowOrientationSwap) return;
        const horizontalMinWidth =
            minimumOrientation === "horizontal" ? minWidth : minHeight;
        const horizontalMinHeight =
            minimumOrientation === "horizontal" ? minHeight : minWidth;
        const widthScale = requestedWidth / horizontalMinWidth;
        const heightScale = requestedHeight / horizontalMinHeight;
        const shouldUseVerticalMinimum =
            minimumOrientation === "horizontal" &&
            widthScale < heightScale * (1 - ORIENTATION_HYSTERESIS);
        const shouldUseHorizontalMinimum =
            minimumOrientation === "vertical" &&
            widthScale > heightScale * (1 + ORIENTATION_HYSTERESIS);
        if (!shouldUseVerticalMinimum && !shouldUseHorizontalMinimum) return;
        [minWidth, minHeight] = [minHeight, minWidth];
        minimumOrientation = shouldUseVerticalMinimum
            ? "vertical"
            : "horizontal";
        element.style.minWidth = `${minWidth}px`;
        element.style.minHeight = `${minHeight}px`;
    };
    const stopGesture = (event) => {
        const current = gesture;
        if (!current || (event && event.pointerId !== current.pointerId))
            return;
        if (event?.type === "lostpointercapture") {
            if (event.target !== current.captureElement) return;
            try {
                if (
                    current.captureElement.hasPointerCapture?.(
                        current.pointerId,
                    )
                )
                    return;
            } catch (error) {
                uiCtx.capabilities.get("ui:log")?.(
                    "error",
                    "floating_window_capture_failed",
                    {
                        component: "floating-window",
                        operation: "inspect",
                        errorName: error?.name,
                    },
                );
            }
        }
        gesture = null;
        if (event?.type === "lostpointercapture" || !current.captured) return;
        try {
            if (current.captureElement.hasPointerCapture?.(current.pointerId)) {
                current.captureElement.releasePointerCapture?.(
                    current.pointerId,
                );
            }
        } catch (error) {
            uiCtx.capabilities.get("ui:log")?.(
                "error",
                "floating_window_capture_failed",
                {
                    component: "floating-window",
                    operation: "release",
                    errorName: error?.name,
                },
            );
        }
    };
    const startGesture = (event, kind, captureElement, edge) => {
        if (released || gesture) return false;
        const rectangle = element.getBoundingClientRect();
        gesture = {
            kind,
            edge,
            captureElement,
            captured: false,
            pointerId: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            left: rectangle.left,
            top: rectangle.top,
            width: rectangle.width,
            height: rectangle.height,
        };
        try {
            if (typeof captureElement?.setPointerCapture === "function") {
                gesture.captured = true;
                captureElement.setPointerCapture(event.pointerId);
            }
        } catch (error) {
            gesture = null;
            uiCtx.capabilities.get("ui:log")?.(
                "error",
                "floating_window_capture_failed",
                {
                    component: "floating-window",
                    operation: "capture",
                    errorName: error?.name,
                },
            );
            return false;
        }
        return true;
    };
    const startDragging = (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        if (event.target?.closest?.(".floating-window-resize-handle")) return;
        if (event.target?.closest?.("button, a, input, select, textarea"))
            return;
        if (!startGesture(event, "drag", event.currentTarget)) return;
        event.preventDefault?.();
    };
    const moveDragging = (event) => {
        const drag = gesture;
        if (drag?.kind !== "drag" || event.pointerId !== drag.pointerId) return;
        const boundary = getBoundary();
        const viewportLeft = Math.max(
            boundary.left,
            Math.min(
                drag.left + event.clientX - drag.x,
                boundary.left + boundary.width - drag.width,
            ),
        );
        const viewportTop = Math.max(
            boundary.top,
            Math.min(
                drag.top + event.clientY - drag.y,
                boundary.top + boundary.height - drag.height,
            ),
        );
        element.style.left = `${viewportLeft - boundary.left}px`;
        element.style.top = `${viewportTop - boundary.top}px`;
        element.style.right = "auto";
        element.style.bottom = "auto";
    };
    const dragHandles = [handle, chrome.toolbar].filter(
        (entry, index, entries) => entry && entries.indexOf(entry) === index,
    );
    for (const dragHandle of dragHandles) {
        dragHandle.addEventListener("pointerdown", startDragging, {
            signal: controller.signal,
        });
        dragHandle.addEventListener("pointermove", moveDragging, {
            signal: controller.signal,
        });
        dragHandle.addEventListener("pointerup", stopGesture, {
            signal: controller.signal,
        });
        dragHandle.addEventListener("lostpointercapture", stopGesture, {
            signal: controller.signal,
        });
        dragHandle.addEventListener("pointercancel", stopGesture, {
            signal: controller.signal,
        });
    }
    window.addEventListener("pointerup", stopGesture, {
        signal: controller.signal,
    });
    window.addEventListener("pointercancel", stopGesture, {
        signal: controller.signal,
    });
    for (const resizeHandle of chrome.resizeHandles) {
        resizeHandle.addEventListener(
            "pointerdown",
            (event) => {
                if (event.button !== undefined && event.button !== 0) return;
                if (
                    !startGesture(
                        event,
                        "resize",
                        resizeHandle,
                        resizeHandle.dataset.resizeEdge,
                    )
                )
                    return;
                event.stopPropagation?.();
                event.preventDefault?.();
            },
            { signal: controller.signal },
        );
        resizeHandle.addEventListener(
            "pointermove",
            (event) => {
                const resizeDrag = gesture;
                if (
                    resizeDrag?.kind !== "resize" ||
                    event.pointerId !== resizeDrag.pointerId
                )
                    return;
                event.stopPropagation?.();
                const boundary = getBoundary();
                const deltaX = event.clientX - resizeDrag.x;
                const deltaY = event.clientY - resizeDrag.y;
                const requestedWidth =
                    resizeDrag.width +
                    (resizeDrag.edge === "top-left" ? -deltaX : deltaX);
                const requestedHeight =
                    resizeDrag.height +
                    (resizeDrag.edge === "top-left" ? -deltaY : deltaY);
                applyResizeOrientation(requestedWidth, requestedHeight);
                if (resizeDrag.edge === "top-left") {
                    const fixedRight = resizeDrag.left + resizeDrag.width;
                    const fixedBottom = resizeDrag.top + resizeDrag.height;
                    const nextLeft = Math.max(
                        boundary.left,
                        Math.min(
                            resizeDrag.left + deltaX,
                            fixedRight -
                                Math.min(minWidth, fixedRight - boundary.left),
                        ),
                    );
                    const nextTop = Math.max(
                        boundary.top,
                        Math.min(
                            resizeDrag.top + deltaY,
                            fixedBottom -
                                Math.min(minHeight, fixedBottom - boundary.top),
                        ),
                    );
                    element.style.left = `${nextLeft - boundary.left}px`;
                    element.style.top = `${nextTop - boundary.top}px`;
                    element.style.width = `${fixedRight - nextLeft}px`;
                    element.style.height = `${fixedBottom - nextTop}px`;
                } else {
                    const maximumWidth =
                        boundary.left + boundary.width - resizeDrag.left;
                    const maximumHeight =
                        boundary.top + boundary.height - resizeDrag.top;
                    element.style.width = `${Math.max(
                        Math.min(minWidth, maximumWidth),
                        Math.min(resizeDrag.width + deltaX, maximumWidth),
                    )}px`;
                    element.style.height = `${Math.max(
                        Math.min(minHeight, maximumHeight),
                        Math.min(resizeDrag.height + deltaY, maximumHeight),
                    )}px`;
                }
                element.style.right = "auto";
                element.style.bottom = "auto";
                event.preventDefault?.();
            },
            { signal: controller.signal },
        );
        resizeHandle.addEventListener("pointerup", stopGesture, {
            signal: controller.signal,
        });
        resizeHandle.addEventListener("pointercancel", stopGesture, {
            signal: controller.signal,
        });
        resizeHandle.addEventListener("lostpointercapture", stopGesture, {
            signal: controller.signal,
        });
    }
    window.addEventListener("resize", constrain, { signal: controller.signal });
    const resizeObserver =
        typeof ResizeObserver === "function"
            ? new ResizeObserver(constrain)
            : null;
    resizeObserver?.observe(element);
    if (!shownInTopLayer && element.parentElement) {
        resizeObserver?.observe(element.parentElement);
    }
    const parentObserver =
        !shownInTopLayer &&
        element.parentElement &&
        typeof MutationObserver === "function"
            ? new MutationObserver(constrain)
            : null;
    parentObserver?.observe(element.parentElement, {
        attributes: true,
        attributeFilter: ["class"],
        childList: true,
    });
    constrain();

    const release = () => {
        if (released) return;
        released = true;
        stopGesture();
        controller.abort();
        resizeObserver?.disconnect();
        parentObserver?.disconnect();
        signal?.removeEventListener("abort", release);
        element.classList.remove("floating-window");
        handle.classList.remove("floating-window-handle");
        chrome.remove();
        for (const [property, value] of Object.entries(previousStyles)) {
            element.style[property] = value;
        }
        if (shownInTopLayer) {
            try {
                if (
                    typeof element.matches !== "function" ||
                    element.matches(":popover-open")
                ) {
                    element.hidePopover?.();
                }
            } catch {
                // Popover state changed during beforetoggle; handled by the
                // popover-attribute-restoration block immediately below.
            }
        }
        // popover-attribute-restoration
        if (hadPopoverAttribute) {
            element.setAttribute("popover", previousPopoverValue ?? "");
        } else {
            element.removeAttribute?.("popover");
        }
        if (portalMoved && portalParent && portalParent.isConnected !== false) {
            movePreservingState(portalParent, portalElement, portalNextSibling);
        }
    };
    releaseFloatingWindow = release;
    release.updateMinimumSize = updateMinimumSize;
    signal?.addEventListener("abort", release, { once: true });
    if (signal?.aborted) release();
    return release;
}

ensureFloatingWindowStyles();
uiCtx.capabilities.contribute("ui:makeFloatingWindow", makeFloatingWindow);
