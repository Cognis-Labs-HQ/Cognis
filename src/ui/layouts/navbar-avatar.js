import {
    currentUserInitials,
    rememberNavbarProfile,
} from "../reuse/profile-initials.js";
import { bindCapability } from "../reuse/capabilities.js";

import { uiCtx } from "../reuse/ui-ctx.js";

const log = bindCapability("ui:log");

/**
 * Refreshes the navbar avatar through the optional profile-owned CTX provider.
 * Keeps unchanged avatar nodes mounted and ignores superseded provider results.
 */
let avatarRefreshSequence = 0;
const mountedAvatars = new WeakMap();

export async function updateNavbarAvatar() {
    const refreshSequence = ++avatarRefreshSequence;
    const avatarButton = document.querySelector(".avatar-button");
    const profileLink = document.querySelector("[data-profile-link]");
    if (!avatarButton) return;
    const handle = localStorage.getItem("cognis_account") ?? "";
    const accessToken = localStorage.getItem("cognis_access_token");

    const availabilityIndicator = avatarButton.querySelector(
        ".availability-indicator",
    );

    let profileAvailable = false;
    let avatarBlobUrl = null;
    let profile;
    const avatarProvider = uiCtx.capabilities.get("ui:navbarAvatarProvider");

    if (avatarProvider) {
        try {
            const result = await avatarProvider();
            profileAvailable = result?.profileAvailable ?? false;
            avatarBlobUrl = result?.avatarBlobUrl ?? null;
            profile = result?.profile;
        } catch (error) {
            void log("error", "[dashboard-layout]:avatar-provider-failed", {
                error,
            });
            profileAvailable = false;
        }
    }

    if (
        refreshSequence !== avatarRefreshSequence ||
        !avatarButton.isConnected ||
        handle !== (localStorage.getItem("cognis_account") ?? "") ||
        accessToken !== localStorage.getItem("cognis_access_token") ||
        avatarProvider !== uiCtx.capabilities.get("ui:navbarAvatarProvider")
    )
        return;

    const previous = mountedAvatars.get(avatarButton);
    const sameViewer =
        handle &&
        accessToken &&
        previous?.handle === handle &&
        previous.accessToken === accessToken;
    // Provider registration can briefly disappear while switching module pages.
    if (!profile && !avatarBlobUrl && sameViewer) {
        profile = previous.profile;
        avatarBlobUrl = previous.avatarBlobUrl;
    }
    mountedAvatars.set(avatarButton, {
        handle,
        accessToken,
        profile,
        avatarBlobUrl,
    });
    rememberNavbarProfile(profile);
    if (profileLink) {
        profileLink.closest("li")?.toggleAttribute("hidden", !profileAvailable);
    }

    if (avatarBlobUrl) {
        if (
            avatarButton.querySelector(".avatar-image")?.getAttribute("src") ===
            avatarBlobUrl
        )
            return;
        const image = document.createElement("img");
        image.className = "avatar-image";
        image.alt = "";
        image.src = avatarBlobUrl;
        avatarButton.replaceChildren(image);
        if (availabilityIndicator) avatarButton.append(availabilityIndicator);
        return;
    }

    renderNavbarFallback(avatarButton, availabilityIndicator);
}

/** Refresh a mounted fallback without replacing a loaded profile photo. */
export function refreshNavbarFallback() {
    const button = document.querySelector(".avatar-button");
    if (button?.querySelector(".avatar-initials"))
        renderNavbarFallback(
            button,
            button.querySelector(".availability-indicator"),
        );
}

function renderNavbarFallback(avatarButton, availabilityIndicator) {
    const markup = currentUserInitials();
    const existingInitials = avatarButton.querySelector(".avatar-initials");
    if (existingInitials?.innerHTML === markup) return;
    const initialsElement = document.createElement("span");
    initialsElement.className = "avatar-initials";
    initialsElement.innerHTML = markup;
    avatarButton.replaceChildren(initialsElement);
    if (availabilityIndicator) avatarButton.append(availabilityIndicator);
}
