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
        signal,
        locked: isOffline,
        canRemove: (id) => id !== "en",
        onChange(next) {
            languagePriority = sanitizeLanguagePriority(
                next,
                getSupportedLanguageCodes(),
            );
            renderTables();
            notifyDirty();
            pendingMode = "manual";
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
                [document.documentElement.lang || "en"],
                { type: "language", fallback: "none" },
            );
            return [...new Set([...initialPriority, "en"])].map((iso_code) => {
                const name = names.of(iso_code);
                if (!name) throw new Error("language_label_unavailable");
                return { iso_code, name };
            });
        });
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
