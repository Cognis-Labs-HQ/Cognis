import { createI18n } from "/static/reuse/i18n.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import { shareUiClient } from "./client.js";

uiCtx.capabilities.contribute("share:uiClient", shareUiClient);

let revision = 0;

async function registerSharesMenuEntry() {
    const dropdown = document.querySelector("#profile-dropdown");
    if (!(dropdown instanceof HTMLUListElement)) return;
    const request = ++revision;
    const i18n = await createI18n({
        componentStringBaseUrls: ["/static/gateways/share/languages"],
    });
    if (request !== revision || !dropdown.isConnected) return;
    const label = i18n.translate("share.shares.title");
    const existing = dropdown.querySelector('a[href="/shares"]');
    if (existing) {
        existing.textContent = label;
        return;
    }
    const entry = document.createElement("li");
    const link = document.createElement("a");
    link.className = "dropdown-item";
    link.href = "/shares";
    link.textContent = label;
    entry.appendChild(link);
    const logoutItem =
        dropdown.querySelector("#profile-logout")?.closest("li") ?? null;
    dropdown.insertBefore(entry, logoutItem);
}

if (typeof document !== "undefined") {
    void registerSharesMenuEntry();
    window.addEventListener("cognis:navbar-refresh", () => {
        void registerSharesMenuEntry();
    });
}
