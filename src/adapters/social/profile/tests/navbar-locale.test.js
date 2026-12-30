import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { mountNavbar } from "../../../../tooling/reuse/navbar-locale-fixture.js";

test("availability follows the shell language, including live status changes", async (context) => {
    let publish;
    const { document, refresh } = mountNavbar(
        context,
        new URL("../ui/navbar.js", import.meta.url),
        new URL("../ui/languages/", import.meta.url),
        {
            "./navbar-avatar-provider.js": {
                createNavbarAvatarProvider: () => ({}),
            },
            "/static/reuse/capabilities.js": {
                bindCapability:
                    () =>
                    (_level, _message, { error }) => {
                        throw error;
                    },
            },
            "./provider.js": {},
            "./profile-avatar.js": {
                ensureProfileAvatarStyles: async () => {},
            },
            "./profile-preview.js": { bindProfilePreviews() {} },
            "./search/index.js": {
                registerSearchIndexing() {
                    return () => {};
                },
            },
            "./availability.js": {
                availabilityIndicatorMarkup: () =>
                    '<span class="availability-indicator"></span>',
                fetchAvailability: async () => ({ status: "free" }),
                refreshAvailabilityIndicators: async () => {},
                subscribeAvailabilityUpdates(callback) {
                    publish = callback;
                    return () => {};
                    return () => {};
                },
                STATUS_OPTIONS: ["free", "busy", "tentative"],
            },
        },
        {
            fetch: async () =>
                new Response(
                    readFileSync(
                        new URL(
                            "../ui/availability-menu.html",
                            import.meta.url,
                        ),
                    ),
                ),
        },
    );
    await refresh();
    const value = document.querySelector(".availability-menu-value");
    const indicator = document.querySelector(".availability-indicator");
    assert.equal(value.textContent, "Free");
    await refresh("ja");
    assert.equal(value.textContent, "空き");
    assert.deepEqual(
        Array.from(
            document.querySelectorAll("[data-availability-label]"),
            (option) => option.textContent,
        ),
        ["空き", "取り込み中", "仮予定"],
    );
    publish({ status: "busy" });
    assert.equal(value.textContent, "取り込み中");
    assert.equal(indicator.getAttribute("aria-label"), value.textContent);
    await refresh("en");
    assert.equal(value.textContent, "Busy");
    assert.equal(indicator.title, "Busy");
    assert.equal(
        document.querySelectorAll(".availability-menu-item").length,
        1,
    );
});
