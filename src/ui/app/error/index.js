import { isOffline } from "../../reuse/offline-state.js";
import { applyDocumentTitle, createI18n } from "../../reuse/i18n.js";
import { createPageComposer } from "../../reuse/page-composer/index.js";
import { mountWhenDirect, navigateToDocument } from "../../reuse/page-entry.js";
import { uiCtx } from "../../reuse/ui-ctx.js";
import { checkIsAuthenticated } from "../../reuse/auth-session.js";
import { escapeHtml } from "../../reuse/escape-html.js";
import { applyTheme, getStoredTheme } from "../../reuse/theme-toggle.js";

const KNOWN_ERROR_CODES = new Set([
    "400",
    "401",
    "403",
    "404",
    "405",
    "408",
    "409",
    "410",
    "413",
    "415",
    "422",
    "429",
    "500",
    "502",
    "503",
    "504",
]);

function resolveErrorCode(search) {
    const rawCode = new URLSearchParams(search).get("code") ?? "";
    return /^\d+$/.test(rawCode) ? rawCode : "";
}

function resolveErrorMessage(search) {
    return String(new URLSearchParams(search).get("message") ?? "").trim();
}

function buildErrorContent(i18n, errorCode, errorMessage, isAuthenticated) {
    const displayCode = errorCode || "???";
    const descriptionKey = KNOWN_ERROR_CODES.has(errorCode)
        ? `ui.app.error.code.${errorCode}`
        : "ui.app.error.code.default";
    const description = errorMessage || i18n.translate(descriptionKey);
    const fullscreenClass = isAuthenticated ? "" : " error-page--fullscreen";
    const contentClass = isAuthenticated ? "" : " error-content--fullscreen";
    const ariaLabel = `${escapeHtml(i18n.translate("ui.app.error.aria_prefix"))} ${escapeHtml(displayCode)}`;
    const brandMarkup = isAuthenticated
        ? ""
        : `
            <div class="error-brand">
                <img src="/static/assets/icons/cognis-icon-384.png" alt="" aria-hidden="true" class="error-brand-icon" />
                <span class="error-brand-name">${escapeHtml(i18n.translate("ui.shared.brand.name"))}</span>
            </div>
        `;

    const offlineNavigation = isOffline()
        ? `<a href="/license" class="error-dashboard-btn">${escapeHtml(i18n.translate("ui.app.license.page_title"))}</a>`
        : "";

    return `
        <div class="error-page${fullscreenClass}">
            <div class="error-content${contentClass}">
                ${brandMarkup}
                <div class="error-code" role="img" aria-label="${ariaLabel}">${escapeHtml(displayCode)}</div>
                <p class="error-description">${escapeHtml(description)}</p>
                <a href="/dashboard" class="error-dashboard-btn" data-error-dashboard>
                    ${escapeHtml(i18n.translate("ui.reuse.return_to_dashboard"))}
                </a>
                ${offlineNavigation}
            </div>
        </div>
    `;
}

function buildErrorElement(i18n, errorCode, errorMessage, isAuthenticated) {
    return {
        id: "error-view",
        label: errorCode || i18n.translate("ui.reuse.error"),
        pinned: true,
        gridSize: {
            default: [12, 1],
            min: [1, 1],
            max: ["fill", "fill"],
        },
        render: () =>
            buildErrorContent(i18n, errorCode, errorMessage, isAuthenticated),
    };
}

export async function mount(root, { signal } = {}) {
    applyTheme(getStoredTheme());

    const [i18n, isAuthenticated] = await Promise.all([
        createI18n(),
        isOffline() ? false : checkIsAuthenticated(),
    ]);

    applyDocumentTitle(i18n, "ui.page.title.error");

    const errorCode = resolveErrorCode(window.location.search);
    const errorMessage = resolveErrorMessage(window.location.search);

    root.addEventListener(
        "click",
        (event) => {
            if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                isOffline() ||
                !event.target?.closest?.("a[data-error-dashboard]")
            )
                return;
            if (
                isAuthenticated &&
                uiCtx.capabilities.get("session:isGuest")?.() !== true
            )
                return;
            event.preventDefault();
            navigateToDocument("/dashboard", { signal });
        },
        { signal },
    );

    const sharedComposerOptions = {
        allowCustomization: false,
        contentScrolling: false,
        i18n,
        preferenceKey: "error-layout",
        pageContext: {
            title: i18n.translate("ui.reuse.error"),
            subtitle: i18n.translate("ui.app.error.page_subtitle"),
        },
        persistLayoutPreferences: false,
    };

    const authComposerOptions = isAuthenticated
        ? {}
        : {
              showTopbar: false,
              showNavbar: false,
              showFooter: false,
              showThemeToggle: true,
              frameless: true,
          };

    const composer = createPageComposer(root, {
        signal,
        ...sharedComposerOptions,
        ...authComposerOptions,
        elements: [
            buildErrorElement(i18n, errorCode, errorMessage, isAuthenticated),
        ],
    });

    window.addEventListener(
        "popstate",
        () => {
            const updatedCode = resolveErrorCode(window.location.search);
            const updatedMessage = resolveErrorMessage(window.location.search);
            composer.refresh([
                buildErrorElement(
                    i18n,
                    updatedCode,
                    updatedMessage,
                    isAuthenticated,
                ),
            ]);
        },
        { signal },
    );

    await composer.init();
}

await mountWhenDirect(mount);
