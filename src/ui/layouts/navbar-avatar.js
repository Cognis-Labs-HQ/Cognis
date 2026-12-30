import {
    currentUserInitials,
    rememberNavbarProfile,
} from "../reuse/profile-initials.js";
import { bindCapability } from "../reuse/capabilities.js";
import { uiCtx } from "../reuse/ui-ctx.js";

/** Places provider-owned content without changing the navbar button or menu. */
const log = bindCapability("ui:log");

let avatarRefreshSequence = 0;
const displayedAvatars = new WeakMap();
let avatarSubscription = null;

function showUnavailable(avatarButton, availabilityIndicator) {
    const placeholder = document.createElement("span");
    placeholder.className = "avatar-initials";
    placeholder.innerHTML = currentUserInitials();
    avatarButton.replaceChildren(placeholder);
    if (availabilityIndicator) avatarButton.append(availabilityIndicator);
}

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
    const avatarProvider = uiCtx.capabilities.get("ui:navbarAvatarProvider");
    const availabilityIndicator = avatarButton.querySelector(
        ".availability-indicator",
    );
    const previous = displayedAvatars.get(avatarButton);
    const sameIdentity =
        previous?.handle === handle &&
        previous?.accessToken === accessToken &&
        previous?.provider === avatarProvider;
    let stopWatching = previous?.stopWatching;
    if (!sameIdentity) {
        stopWatching?.();
        showUnavailable(avatarButton, availabilityIndicator);
        displayedAvatars.delete(avatarButton);
        const signal = avatarProvider?.signal;
        const removed = () => {
            stopWatching?.();
            if (!avatarButton.isConnected) return;
            showUnavailable(avatarButton, availabilityIndicator);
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
    let result;
    if (avatarProvider) {
        try {
            result = await avatarProvider();
            if (
                typeof result?.renderContent !== "function" ||
                ![
                    "available",
                    "missing",
                    "denied",
                    "retryable",
                    "invalid",
                    "stale",
                ].includes(result.avatarState)
            )
                throw new Error("navbar_avatar_content_unavailable");
        } catch (error) {
            void log("error", "[dashboard-layout]:avatar-provider-failed", {
                error,
            });
            result = null;
        }
    }
    const isCurrent = () =>
        refreshSequence === avatarRefreshSequence &&
        avatarButton.isConnected &&
        handle === (localStorage.getItem("cognis_account") ?? "") &&
        accessToken === localStorage.getItem("cognis_access_token") &&
        avatarProvider === uiCtx.capabilities.get("ui:navbarAvatarProvider") &&
        !avatarProvider?.signal?.aborted;
    if (!isCurrent()) {
        if (!avatarButton.isConnected) stopWatching?.();
        return;
    }
    const retainImage =
        result?.avatarState === "retryable" &&
        sameIdentity &&
        (!result.avatarKey || result.avatarKey === previous?.key);
    let content;
    try {
        content = result?.renderContent(
            sameIdentity ? previous?.content : null,
            { retainImage },
        );
        if (
            content &&
            (content.nodeType !== 1 || content.ownerDocument !== document)
        )
            throw new Error("navbar_avatar_content_invalid");
    } catch (error) {
        void log("error", "dashboard_layout_avatar_content_failed", {
            component: "dashboard-layout",
            operation: "updateNavbarAvatar",
            errorName: error?.name,
        });
        content = null;
    }
    if (!isCurrent()) {
        if (!avatarButton.isConnected) stopWatching?.();
        return;
    }
    profileLink
        ?.closest("li")
        ?.toggleAttribute("hidden", !content || !result.profileAvailable);
    if (content && result.profileAvailable && result.profile)
        rememberNavbarProfile(result.profile);
    if (content) {
        avatarButton.replaceChildren(content);
        if (availabilityIndicator) avatarButton.append(availabilityIndicator);
    } else showUnavailable(avatarButton, availabilityIndicator);
    displayedAvatars.set(avatarButton, {
        handle,
        accessToken,
        provider: avatarProvider,
        key: retainImage ? previous?.key : result?.avatarKey,
        content,
        stopWatching,
    });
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
