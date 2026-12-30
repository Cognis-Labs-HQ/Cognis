import { createI18n } from "/static/reuse/i18n.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import { shouldShowInviteMenuEntry } from "./invite-menu-visibility.js";
import { createUsersLeadingControls } from "./users-controls.js";

uiCtx.capabilities.contribute(
    "users:getLeadingControls",
    createUsersLeadingControls,
);

async function loadRegistrationState() {
    try {
        const token = localStorage.getItem("cognis_access_token");
        if (!token || uiCtx.capabilities.get("session:isGuest")?.() === true)
            return null;
        const response = await fetch("/api/v1/registration/state", {
            headers: {
                authorization: `Bearer ${token}`,
            },
        });
        if (!response.ok) return null;
        const payload = await response.json();
        return payload?.data ?? null;
    } catch {
        return null;
    }
}

async function registerInviteMenuEntry() {
    const role = localStorage.getItem("cognis_role");
    const isFounder = localStorage.getItem("cognis_is_founder") === "true";
    const registrationState = await loadRegistrationState();
    if (
        !shouldShowInviteMenuEntry({
            role,
            isFounder,
            gatewayEnabled: registrationState?.gatewayEnabled,
            inviteEnabled: registrationState?.inviteEnabled,
            canInvite: registrationState?.canInvite,
        })
    ) {
        return;
    }

    const dropdown = document.querySelector("#profile-dropdown");
    if (!(dropdown instanceof HTMLUListElement)) return;
    if (dropdown.querySelector('a[href="/invite"]')) return;

    const i18n = await createI18n().catch(() => null);
    if (!i18n) return;
    const label = i18n.translate("ui.reuse.invite");
    const entry = document.createElement("li");
    const link = document.createElement("a");
    link.className = "dropdown-item";
    link.href = "/invite";
    link.textContent = label;
    entry.appendChild(link);

    const logoutItem =
        dropdown.querySelector("#profile-logout")?.closest("li") ?? null;
    if (logoutItem) {
        dropdown.insertBefore(entry, logoutItem);
        return;
    }
    dropdown.appendChild(entry);
}

if (typeof window !== "undefined" && typeof localStorage !== "undefined") {
    registerInviteMenuEntry();
}
