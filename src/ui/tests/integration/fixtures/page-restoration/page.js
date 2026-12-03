import { initializeRouter } from "/static/reuse/app-router.js";
import { mountLiveClock } from "/static/reuse/clock-display.js";
import { mountWhenDirect } from "/static/reuse/page-entry.js";

const fixture = {
    documentId: crypto.randomUUID(),
    mounts: [],
    releases: 0,
    updates: 0,
    restored: 0,
};
window.fixture = fixture;
window.addEventListener("pageshow", (event) => {
    if (event.persisted) fixture.restored += 1;
});

export async function mount(root, { signal }) {
    const path = location.pathname;
    fixture.mounts.push(path);
    root.innerHTML = '<output id="fixture-clock"></output>';
    mountLiveClock({
        root,
        displayId: "fixture-clock",
        renderClock: () => String(++fixture.updates),
        signal,
    });
    signal.addEventListener("abort", () => fixture.releases++, { once: true });
}

initializeRouter(document.querySelector("#app"));
await mountWhenDirect(mount, { public: true });
