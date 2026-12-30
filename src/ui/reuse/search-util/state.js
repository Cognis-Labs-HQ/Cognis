/**
 * Global search popup keyboard and shared state helpers.
 * Exports: query timing/length constants, category hooks, bindSearchShortcut and
 * setActiveSearchToggleButton — bind the find shortcut to the current live control.
 * @example setActiveSearchToggleButton(button); bindSearchShortcut();
 *
 * @module reuse/search-util/state
 */

import { activePopup } from "../popup/focus-ownership.js";

const DEBOUNCE_MS = 280;
export { DEBOUNCE_MS };
export const REGISTERED_SEARCH_CATEGORY_HOOKS = new Set();
export const MIN_SEARCH_QUERY_LENGTH = 2;

let activeSearchToggleButton = null;
let searchShortcutBound = false;

export function setActiveSearchToggleButton(button) {
    activeSearchToggleButton = button;
}

function focusOpenSearchInput() {
    const input = activePopup(document)?.querySelector(".search-popup-input");
    if (!(input instanceof HTMLInputElement)) return false;
    input.focus();
    input.select();
    return true;
}

export function bindSearchShortcut() {
    if (searchShortcutBound || typeof document === "undefined") return;
    searchShortcutBound = true;
    document.addEventListener("keydown", (event) => {
        if (!(event.ctrlKey || event.metaKey)) return;
        if (String(event.key ?? "").toLowerCase() !== "f") return;
        event.preventDefault();
        if (focusOpenSearchInput()) return;
        if (activeSearchToggleButton?.isConnected)
            activeSearchToggleButton?.click();
    });
}
