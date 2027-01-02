import "/static/reuse/floating-window.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";

const panel = document.querySelector("#panel");
const handle = document.querySelector("#handle");
const controller = new AbortController();
const events = [];
for (const type of [
    "pointerdown",
    "pointerup",
    "pointercancel",
    "pointermove",
    "gotpointercapture",
    "lostpointercapture",
]) {
    document.addEventListener(
        type,
        (event) =>
            events.push({
                type,
                id: event.pointerId,
                target:
                    event.target.closest("[data-resize-edge]")?.dataset
                        .resizeEdge ?? event.target.id,
            }),
        true,
    );
}
let closeCount = 0;
uiCtx.capabilities.get("ui:makeFloatingWindow")(panel, {
    handle,
    signal: controller.signal,
    portal: false,
    topLayer: false,
    width: "280px",
    height: "220px",
    right: "160px",
    bottom: "140px",
    closeButton: {
        label: "Close",
        onClose() {
            closeCount++;
        },
    },
});

window.fixture = {
    get pointers() {
        return events.filter(({ type }) => type === "pointerdown");
    },
    events,
    get closeCount() {
        return closeCount;
    },
    rectangle() {
        const {
            x: left,
            y: top,
            width,
            height,
        } = panel.getBoundingClientRect();
        return { x: left, y: top, width, height };
    },
    get captured() {
        return this.pointers.map(({ id }) => ({
            id,
            held: handle.hasPointerCapture(id),
        }));
    },
    loseCapture() {
        handle.releasePointerCapture(this.pointers.at(-1).id);
    },
    abort() {
        controller.abort();
    },
};
