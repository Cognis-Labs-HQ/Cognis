import { createNavbarAvatarProvider } from "./navbar-avatar.js";
import { bindCapability } from "/static/reuse/capabilities.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import "./provider.js";
import { applyStaticTranslations, createI18n } from "/static/reuse/i18n.js";
import { ensureProfileAvatarStyles } from "./profile-avatar.js";
import { bindProfilePreviews } from "./profile-preview.js";
import { registerSearchIndexing } from "./search/index.js";
import {
    availabilityIndicatorMarkup,
    fetchAvailability,
    refreshAvailabilityIndicators,
    setManualAvailability,
    subscribeAvailabilityUpdates,
    STATUS_OPTIONS,
} from "./availability.js";

const log = bindCapability("ui:log");

let availabilityMountPromise = null;
let refreshPending = false;
let unsubscribeAvailability;
let menuTranslations;

async function loadMenuTranslations() {
    const translations = await createI18n({
        componentStringBaseUrls: ["/static/adapters/social/profile/languages"],
    });
    bindProfilePreviews(translations);
    return translations;
}

function translateOptions(container) {
    for (const option of container.querySelectorAll(
        "[data-availability-option]",
    )) {
        option.querySelector("[data-availability-label]").textContent =
            menuTranslations.translate(
                `ui.app.profile.availability.${option.dataset.availabilityOption}`,
            );
    }
}

async function performAvailabilityControlMount() {
    const button = document.querySelector(".avatar-button");
    const dropdown = document.querySelector("#profile-dropdown");
    if (!button || !dropdown) return;
    const existingItems = [
        ...dropdown.querySelectorAll(".availability-menu-item"),
    ];
    if (existingItems.length) {
        existingItems.slice(1).forEach((item) => item.remove());
        const container = existingItems[0];
        const indicator = button.querySelector(".availability-indicator");
        menuTranslations = await loadMenuTranslations();
        translateOptions(container);
        if (indicator)
            updateAvailabilitySelection(
                container,
                indicator,
                indicator.dataset.availabilityStatus ?? "free",
                menuTranslations,
            );
        await refreshAvailabilityIndicators();
        return;
    }

    const statusItem = document.createElement("li");
    statusItem.className = "availability-menu-item";
    dropdown.prepend(statusItem);

    try {
        await ensureProfileAvatarStyles();
        button.classList.add("availability-avatar");

        if (!button.querySelector(".availability-indicator")) {
            button.insertAdjacentHTML(
                "beforeend",
                availabilityIndicatorMarkup(""),
            );
        }
        const indicator = button.querySelector(".availability-indicator");
        menuTranslations = await loadMenuTranslations();
        const menuTemplateResponse = await fetch(
            "/static/adapters/social/profile/availability-menu.html",
        );
        statusItem.innerHTML = await menuTemplateResponse.text();
        applyStaticTranslations(menuTranslations, statusItem);

        const statusToggle = statusItem.querySelector(
            ".availability-menu-toggle",
        );
        const statusOptions = statusItem.querySelector(
            ".availability-menu-options",
        );
        const optionTemplate = statusOptions.querySelector(
            "[data-availability-option-template]",
        );
        for (const status of STATUS_OPTIONS) {
            const fragment = optionTemplate.content.cloneNode(true);
            const option = fragment.querySelector(".availability-menu-option");
            option.dataset.availabilityOption = status;
            option.querySelector(
                ".availability-menu-dot",
            ).dataset.availabilityStatus = status;
            statusOptions.append(fragment);
        }
        optionTemplate.remove();
        translateOptions(statusItem);
        const availability = await fetchAvailability();
        updateAvailabilitySelection(
            statusItem,
            indicator,
            availability?.status ?? "free",
            menuTranslations,
        );
        unsubscribeAvailability?.();
        unsubscribeAvailability = subscribeAvailabilityUpdates(
            (updatedAvailability) => {
                if (!updatedAvailability?.status) return;
                updateAvailabilitySelection(
                    statusItem,
                    indicator,
                    updatedAvailability.status,
                    menuTranslations,
                );
            },
        );

        statusToggle.addEventListener("click", () => {
            const shouldOpen = statusOptions.hidden;
            statusOptions.hidden = !shouldOpen;
            statusToggle.setAttribute("aria-expanded", String(shouldOpen));
        });

        statusItem
            .querySelectorAll("[data-availability-option]")
            .forEach((option) => {
                option.addEventListener("click", async () => {
                    const selectedStatus = option.dataset.availabilityOption;
                    if (await setManualAvailability(selectedStatus)) {
                        await refreshAvailabilityIndicators();
                        statusOptions.hidden = true;
                        statusToggle.setAttribute("aria-expanded", "false");
                    }
                });
            });
    } catch (error) {
        statusItem.remove();
        throw error;
    }
}

function mountAvailabilityControl() {
    if (availabilityMountPromise) {
        refreshPending = true;
        return availabilityMountPromise;
    }
    availabilityMountPromise = (async () => {
        do {
            refreshPending = false;
            await performAvailabilityControlMount();
        } while (refreshPending);
    })().finally(() => {
        availabilityMountPromise = null;
    });
    return availabilityMountPromise;
}

function updateAvailabilitySelection(container, indicator, status, i18n) {
    const label = i18n.translate(`ui.app.profile.availability.${status}`);
    const value = container.querySelector(".availability-menu-value");
    const currentDot = container.querySelector(
        ".availability-menu-toggle .availability-menu-dot",
    );
    value.textContent = label;
    currentDot.dataset.availabilityStatus = status;
    container
        .querySelectorAll("[data-availability-option]")
        .forEach((option) => {
            option.setAttribute(
                "aria-selected",
                String(option.dataset.availabilityOption === status),
            );
        });
    indicator.dataset.availabilityStatus = status;
    if (STATUS_OPTIONS.includes(status)) {
        indicator.dataset.availableStatus = status;
    }
    indicator.title = label;
    indicator.setAttribute("aria-label", label);
}

uiCtx.capabilities.contribute(
    "ui:navbarAvatarProvider",
    createNavbarAvatarProvider(uiCtx),
);

registerSearchIndexing();
mountAvailabilityControl().catch((error) => {
    void log("error", "[social-profile]:availability-menu-mount-failed", {
        error,
    });
});
window.addEventListener("cognis:navbar-refresh", () => {
    mountAvailabilityControl().catch((error) => {
        void log("error", "[social-profile]:availability-menu-refresh-failed", {
            error,
        });
    });
});
