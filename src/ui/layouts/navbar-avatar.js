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
const displayedAvatars = new WeakMap();
let avatarSubscription = null;

export async function updateNavbarAvatar() {
    const refreshSequence = ++avatarRefreshSequence;
    const avatarButton = document.querySelector(".avatar-button");
    const profileLink = document.querySelector("[data-profile-link]");
    if (avatarSubscription?.button !== avatarButton) {
        if (avatarSubscription)
            displayedAvatars.delete(avatarSubscription.button);
        avatarSubscription?.stopWatching();
        avatarSubscription = null;
    }
    if (!avatarButton) return;
    const handle = localStorage.getItem("cognis_account") ?? "";
    const accessToken = localStorage.getItem("cognis_access_token");

    const availabilityIndicator = avatarButton.querySelector(
        ".availability-indicator",
    );

    let profileAvailable = false;
    let profile;
    let avatarBlobUrl = null;
    let avatarInitials = "?";
    let avatarColor = null;
    const avatarProvider = uiCtx.capabilities.get("ui:navbarAvatarProvider");

    const previous = displayedAvatars.get(avatarButton);
    const sameIdentity =
        previous?.handle === handle &&
        previous?.accessToken === accessToken &&
        previous?.provider === avatarProvider;
    let stopWatching = previous?.stopWatching;
    if (!sameIdentity) {
        stopWatching?.();
        avatarButton.querySelector(".avatar-image")?.remove();
        displayedAvatars.delete(avatarButton);
        const signal = avatarProvider?.signal;
        const removed = () => {
            stopWatching?.();
            if (!avatarButton.isConnected) return;
            renderAvatarFallback(
                avatarButton,
                "?",
                null,
                availabilityIndicator,
            );
            profileLink?.closest("li")?.toggleAttribute("hidden", true);
            displayedAvatars.delete(avatarButton);
        };
        if (!signal?.aborted)
            signal?.addEventListener("abort", removed, { once: true });
        stopWatching = () => {
            signal?.removeEventListener("abort", removed);
            if (avatarSubscription?.stopWatching === stopWatching)
                avatarSubscription = null;
        };
        avatarSubscription = { button: avatarButton, stopWatching };
        displayedAvatars.set(avatarButton, {
            handle,
            accessToken,
            provider: avatarProvider,
            stopWatching,
        });
    }
    let avatarState;
    let avatarKey;
    let onAvatarError;
    if (avatarProvider) {
        try {
            const result = await avatarProvider();
            avatarState = result?.avatarState;
            avatarKey = result?.avatarKey;
            onAvatarError = result?.onAvatarError;
            profileAvailable = result?.profileAvailable ?? false;
            profile = result?.profile;
            avatarBlobUrl =
                avatarState === "available" &&
                typeof result?.avatarBlobUrl === "string"
                    ? result.avatarBlobUrl
                    : null;
            avatarInitials = result?.avatarInitials ?? avatarInitials;
            avatarColor = result?.avatarColor ?? avatarColor;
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
    ) {
        if (!avatarButton.isConnected) stopWatching?.();
        return;
    }

    if (
        avatarState === "retryable" &&
        sameIdentity &&
        (!avatarKey || avatarKey === previous?.key) &&
        avatarButton.querySelector(".avatar-image")
    )
        return;

    if (profileAvailable && profile) rememberNavbarProfile(profile);
    if (profileLink) {
        profileLink.closest("li")?.toggleAttribute("hidden", !profileAvailable);
    }

    displayedAvatars.set(avatarButton, {
        handle,
        accessToken,
        provider: avatarProvider,
        key: avatarKey,
        stopWatching,
    });
    if (!avatarProvider)
        return renderNavbarFallback(avatarButton, availabilityIndicator);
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
        image.addEventListener(
            "error",
            () => {
                if (
                    avatarButton.querySelector(".avatar-image") !== image ||
                    handle !== (localStorage.getItem("cognis_account") ?? "") ||
                    accessToken !==
                        localStorage.getItem("cognis_access_token") ||
                    avatarProvider !==
                        uiCtx.capabilities.get("ui:navbarAvatarProvider")
                )
                    return;
                onAvatarError?.();
                renderAvatarFallback(
                    avatarButton,
                    avatarInitials,
                    avatarColor,
                    availabilityIndicator,
                );
            },
            { once: true },
        );
        avatarButton.replaceChildren(image);
        if (availabilityIndicator) avatarButton.append(availabilityIndicator);
        return;
    }

    renderAvatarFallback(
        avatarButton,
        avatarInitials,
        avatarColor,
        availabilityIndicator,
    );
}

function renderAvatarFallback(
    avatarButton,
    avatarInitials,
    avatarColor,
    availabilityIndicator,
) {
    const existingInitials = avatarButton.querySelector(".avatar-initials");
    if (existingInitials?.textContent === avatarInitials) {
        existingInitials.style.background = avatarColor ?? "";
        return;
    }
    const initialsElement = document.createElement("span");
    initialsElement.className = "avatar-initials";
    initialsElement.textContent = avatarInitials;
    if (avatarColor) initialsElement.style.background = avatarColor;
    avatarButton.replaceChildren(initialsElement);
    if (availabilityIndicator) avatarButton.append(availabilityIndicator);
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
