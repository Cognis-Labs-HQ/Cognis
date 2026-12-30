import { DEFAULT_LOCALE } from "../../reuse/locale-policy.js";
import { bindCapability } from "../../reuse/capabilities.js";

const writeDiagnostic = bindCapability("ui:log");

import { createTransferTables } from "../../reuse/transfer-tables.js";
import { isOffline } from "../../reuse/offline-state.js";
import { loadUiLanguageCatalog } from "../../reuse/ui-language-catalog.js";
import {
    sanitizeLanguagePriority,
    readBrowserLocales,
} from "../../reuse/i18n.js";

function initializeLanguagePreferences(
    root,
    initialPriority,
    { onDirtyChange, signal } = {},
) {
    let languagePriority = [...initialPriority];
    let savedPriority = [...initialPriority];
    let catalog = [];
    let pendingMode = null;

    function getSupportedLanguageCodes() {
        return catalog.map((item) => item.iso_code);
    }

    function notifyDirty() {
        const dirty =
            JSON.stringify(languagePriority) !== JSON.stringify(savedPriority);
        onDirtyChange?.(dirty);
    }

    const render = createTransferTables(root, {
        availableId: "available-languages",
        activeId: "preferred-languages",
        rowAttribute: "data-lang-row",
        signal,
        locked: isOffline,
        canRemove: (language) => language !== DEFAULT_LOCALE,
        onChange(next) {
            const normalized = sanitizeLanguagePriority(
                next,
                getSupportedLanguageCodes(),
            );
            if (JSON.stringify(normalized) === JSON.stringify(languagePriority))
                return;
            languagePriority = normalized;
            pendingMode = "manual";
            writeDiagnostic("info", "language_draft_changed", {
                component: "ui.settings",
                operation: "moveLanguage",
                count: languagePriority.length,
            });
            renderTables();
            notifyDirty();
        },
    });

    function renderTables() {
        render(
            catalog.map((item) => ({
                id: item.iso_code,
                label: `${item.name} (${item.iso_code})`,
            })),
            languagePriority,
        );
    }

    function commit() {
        savedPriority = [...languagePriority];
        pendingMode = null;
    }

    function discard() {
        languagePriority = [...savedPriority];
        pendingMode = null;
        renderTables();
        notifyDirty();
    }

    async function init() {
        catalog = await loadUiLanguageCatalog().catch(() => {
            const names = new Intl.DisplayNames(
                [document.documentElement.lang || DEFAULT_LOCALE],
                { type: "language", fallback: "none" },
            );
            return [...new Set([...initialPriority, DEFAULT_LOCALE])].map(
                (iso_code) => {
                    const name = names.of(iso_code);
                    if (!name) throw new Error("language_label_unavailable");
                    return { iso_code, name };
                },
            );
        });
        if (signal?.aborted) return;
        languagePriority = sanitizeLanguagePriority(
            languagePriority,
            getSupportedLanguageCodes(),
        );
        savedPriority = sanitizeLanguagePriority(
            savedPriority,
            getSupportedLanguageCodes(),
        );
        renderTables();
    }

    window.addEventListener("cognis:connectivity-changed", renderTables, {
        signal,
    });
    return {
        init: init,
        renderTables,
        syncFromBrowser() {
            if (isOffline()) return;
            languagePriority = sanitizeLanguagePriority(
                readBrowserLocales(),
                getSupportedLanguageCodes(),
            );
            renderTables();
            notifyDirty();
            pendingMode = "auto";
        },
        getPendingMode: () => pendingMode,
        getPriority: () => languagePriority,
        isDirty: () =>
            JSON.stringify(languagePriority) !== JSON.stringify(savedPriority),
        commit,
        discard,
    };
}
export { initializeLanguagePreferences };
