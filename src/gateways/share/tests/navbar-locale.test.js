import assert from "node:assert/strict";
import test from "node:test";
import { mountNavbar } from "../../../tooling/reuse/navbar-locale-fixture.js";

test("Shares refreshes the mounted navigation link in each language", async (context) => {
    const { document, refresh } = mountNavbar(
        context,
        new URL("../ui/navbar.js", import.meta.url),
        new URL("../languages/", import.meta.url),
        { "./client.js": { shareUiClient: {} } },
    );
    await refresh();
    const link = document.querySelector('a[href="/shares"]');
    assert.equal(link.textContent, "Shares");
    for (const [language, label] of Object.entries({
        ja: "共有",
        de: "Freigaben",
        id: "Berbagi",
        en: "Shares",
    })) {
        await refresh(language);
        assert.equal(document.querySelectorAll('a[href="/shares"]').length, 1);
        assert.equal(link.textContent, label);
    }
});
