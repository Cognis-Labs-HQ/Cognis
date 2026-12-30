/**
 * Global search popup public API and overlay orchestration.
 *
 * Public exports:
 *   openSearchPopup(options) — opens the shared centred search popup.
 *   createSearchBar(options) — returns a navbar search toggle button wrapper.
 *   registerSearchAvenue(componentId, avenue) — registers one isolated component avenue.
 *   registerSearchCategory(categoryId, provider) — registers dynamic grouped results.
 *   registerSearchIndex(categoryId, provider) — registers component-owned content indexes.
 *   search — ctx-backed search capability with component avenues.
 *
 * @example
 * openSearchPopup({ i18n, endpoint: "/api/v1/search", onSelect() {} });
 *
 * @module reuse/search-util/popup
 */

import { bindPopupFocus } from "../popup/focus.js";
import { lockPageScroll } from "../page-scroll-lock.js";
import { transientSurfaces } from "../transient-surfaces.js";
import { uiCtx } from "../ui-ctx.js";
import { captureAccountGuard } from "../offline-identity.js";
import { selectSearchResult } from "./selection.js";
import { search } from "./capability.js";
import {
    DEBOUNCE_MS,
    MIN_SEARCH_QUERY_LENGTH,
    REGISTERED_SEARCH_CATEGORY_HOOKS,
    bindSearchShortcut,
    setActiveSearchToggleButton,
} from "./state.js";
import {
    buildSearchUrl,
    collectBrowserPreferenceSearchGroups,
    collectGlobalDocumentsSearchGroups,
    collectGlobalSettingsSearchGroups,
    collectVisibleNavigationSearchGroups,
    collectVisiblePageSearchGroups,
    collectVisiblePostSearchGroups,
    filterLocalGroupsIncrementally,
    filterSearchGroupsForQuery,
    filterSearchGroupsForType,
    filterVisibleSearchGroups,
    isSearchResultVisibleToUser,
    mergeSearchGroups,
    normalizeSearchOptions,
    resolvePopupPlaceholder,
} from "./matching.js";
import {
    filterApiFlatMatches,
    normalizeApiGroup,
    filterApiGroupMatches,
    filterNavigableGroups,
    hasSelectableTarget,
    shouldClientFilterApiResults,
} from "./api-results.js";
import {
    clearPageFindHighlights,
    filterGroupsBySelectedCategories,
    getCategoryFilterState,
    movePageFindMatch,
    renderFlatResults,
    renderGroupedResults,
    renderPageFindHighlights,
    renderSearchPendingMessage,
    renderSearchStatus,
    setCurrentPageFindMatch,
    updatePageFindCounter,
} from "./results.js";

export { search } from "./capability.js";

let latestSearchRunId = 0;
let activeSearchController = null;

async function runSearch({
    i18n,
    endpoint,
    query,
    resultsContainer,
    categoriesContainer,
    typeFilter,
    localGroups,
    noResultsText,
    onSelect,
    closeOverlay,
    multiSelectState,
    searchOptions,
    searchingText,
    errorText,
    selectionState,
}) {
    if (query.length < MIN_SEARCH_QUERY_LENGTH) {
        renderSearchPendingMessage(resultsContainer, categoriesContainer, i18n);
        return;
    }

    activeSearchController?.abort();
    const requestController = new AbortController();
    activeSearchController = requestController;
    const searchRunId = ++latestSearchRunId;
    renderSearchStatus(resultsContainer, categoriesContainer, searchingText);
    const isMultiSelect = Boolean(multiSelectState);
    let localComplete = false;
    let apiComplete = false;
    let navigableLocalGroups = [];
    let navigableApiGroups = [];
    let flatItems = [];
    let apiFailed = false;

    const isCurrentRun = () => searchRunId === latestSearchRunId;
    const renderAvailableResults = () => {
        if (!isCurrentRun()) return;
        const mergedGroups = mergeSearchGroups([
            ...navigableApiGroups,
            ...navigableLocalGroups,
        ]);
        if (mergedGroups.length > 0) {
            renderGroupedResults(
                resultsContainer,
                mergedGroups,
                onSelect,
                closeOverlay,
                categoriesContainer,
                multiSelectState,
                selectionState,
            );
            return;
        }
        if (flatItems.length > 0) {
            renderFlatResults(
                resultsContainer,
                flatItems,
                noResultsText,
                onSelect,
                closeOverlay,
                multiSelectState,
                categoriesContainer,
                selectionState,
            );
            return;
        }
        if (localComplete && apiComplete) {
            if (apiFailed) {
                renderSearchStatus(
                    resultsContainer,
                    categoriesContainer,
                    errorText,
                );
                return;
            }
            renderFlatResults(
                resultsContainer,
                [],
                noResultsText,
                onSelect,
                closeOverlay,
                multiSelectState,
                categoriesContainer,
                selectionState,
            );
        }
    };

    filterLocalGroupsIncrementally(
        localGroups,
        query,
        { ...searchOptions, signal: requestController.signal, i18n },
        (matchedLocalGroups) => {
            const typedLocalGroups = filterSearchGroupsForType(
                matchedLocalGroups,
                typeFilter,
            );
            navigableLocalGroups = mergeSearchGroups([
                ...navigableLocalGroups,
                ...(isMultiSelect
                    ? typedLocalGroups
                    : filterNavigableGroups(typedLocalGroups)),
            ]);
            renderAvailableResults();
        },
    )
        .catch(() => {
            navigableLocalGroups = [];
        })
        .finally(() => {
            localComplete = true;
            renderAvailableResults();
        });

    const token = localStorage.getItem("cognis_access_token");
    const headers = token ? { authorization: `Bearer ${token}` } : {};
    const requestTimeout = window.setTimeout(
        () => requestController.abort(),
        10_000,
    );
    fetch(buildSearchUrl(endpoint, query, typeFilter, searchOptions), {
        credentials: "same-origin",
        headers,
        signal: requestController.signal,
    })
        .then(async (response) => {
            if (!response.ok) {
                apiFailed = true;
                return;
            }
            const payload = await response.json();
            const responseData = payload?.data ?? [];
            const isGrouped =
                Array.isArray(responseData) &&
                responseData.length > 0 &&
                typeof responseData[0] === "object" &&
                "category" in responseData[0];
            const apiGroups = isGrouped
                ? responseData
                      .map((group) => normalizeApiGroup(group, i18n))
                      .filter(Boolean)
                : [];
            const matchedApiGroups = filterSearchGroupsForType(
                filterVisibleSearchGroups(
                    filterApiGroupMatches(apiGroups, query, searchOptions),
                ),
                typeFilter,
            );
            navigableApiGroups = isMultiSelect
                ? matchedApiGroups
                : filterNavigableGroups(matchedApiGroups);
            flatItems = isGrouped
                ? []
                : filterApiFlatMatches(responseData, query, searchOptions)
                      .filter(isSearchResultVisibleToUser)
                      .filter(
                          (item) => isMultiSelect || hasSelectableTarget(item),
                      );
        })
        .catch(() => {
            apiFailed = true;
        })
        .finally(() => {
            window.clearTimeout(requestTimeout);
            apiComplete = true;
            renderAvailableResults();
        });
}

export function registerSearchAvenue(componentId, avenue = {}) {
    const unregister = search.registerAvenue(componentId, avenue);
    const stageId = String(avenue.stageId ?? "component-indexes").trim();
    const hookKey = `search-capability:${stageId}`;
    if (
        uiCtx.flowExists("search") &&
        !REGISTERED_SEARCH_CATEGORY_HOOKS.has(hookKey)
    ) {
        REGISTERED_SEARCH_CATEGORY_HOOKS.add(hookKey);
        uiCtx.extendFlow("search", stageId, { id: hookKey }, (stageContext) =>
            search.runStage(stageContext),
        );
    }
    return unregister;
}

/**
 * Registers a dynamic grouped result provider for the global search popup.
 *
 * @param {string} categoryId
 * @param {() => object|object[]} provider
 * @param {{ stageId?: string, componentId?: string }} options
 * @returns {() => void}
 */
export function registerSearchCategory(categoryId, provider, options = {}) {
    const resolvedCategoryId = String(categoryId ?? "").trim();
    if (!resolvedCategoryId || typeof provider !== "function") {
        return () => {};
    }
    return registerSearchAvenue(options.componentId ?? resolvedCategoryId, {
        id: resolvedCategoryId,
        categoryId: resolvedCategoryId,
        provider,
        stageId: options.stageId ?? "component-indexes",
    });
}

/**
 * Registers a component-owned content index with the global search popup.
 * Providers receive the active i18n resolver. Return groups with a stable
 * category for matching and a localized categoryLabel for headings and filters.
 *
 * @param {string} categoryId
 * @param {() => object|object[]} provider
 * @returns {() => void}
 */
export function registerSearchIndex(categoryId, provider, options = {}) {
    return registerSearchCategory(categoryId, provider, {
        stageId: "component-indexes",
        ...options,
    });
}

registerSearchCategory("visible-page", collectVisiblePageSearchGroups, {
    stageId: "visible-indexes",
});
registerSearchCategory("visible-posts", collectVisiblePostSearchGroups, {
    stageId: "visible-indexes",
});
registerSearchCategory(
    "visible-navigation",
    collectVisibleNavigationSearchGroups,
    {
        stageId: "visible-indexes",
    },
);
registerSearchIndex("global-docs", collectGlobalDocumentsSearchGroups, {
    stageId: "component-indexes",
});
registerSearchIndex("global-settings", collectGlobalSettingsSearchGroups, {
    stageId: "settings-index",
});
registerSearchIndex(
    "browser-preferences",
    collectBrowserPreferenceSearchGroups,
    {
        stageId: "settings-index",
    },
);

let releaseSearchScroll;

function lockSearchPopupScroll() {
    releaseSearchScroll ??= lockPageScroll(document);
}

function unlockSearchPopupScroll() {
    releaseSearchScroll?.();
    releaseSearchScroll = undefined;
}

/** @param {object} options Search callbacks, presentation and optional owner signal. @returns {Function} Dismiss this Search surface. */
export function openSearchPopup({
    signal,
    endpoint,
    onSelect,
    onSelectMultiple,
    onClose,
    placeholder = "",
    category = "",
    i18n,
    ariaLabel = i18n.translate("ui.layout.search.aria"),
    noResultsText = i18n.translate("ui.layout.search.no_results"),
    confirmLabel = i18n.translate("ui.layout.search.confirm"),
    typeFilter = "",
    localGroups = [],
    multiSelect = false,
    showOptions = true,
    searchingText = i18n.translate("ui.layout.search.searching"),
    errorText = i18n.translate("ui.layout.search.failed"),
}) {
    if (signal?.aborted) return () => {};
    const existingOverlay = document.querySelector(
        ".search-popup-overlay:not(.search-popup-overlay--closing)",
    );
    if (existingOverlay) {
        existingOverlay.__closeSearchPopup?.();
    }

    let debounceTimer = null;
    let currentQuery = "";
    const searchOptions = normalizeSearchOptions();
    const eventController = new AbortController();

    const overlay = document.createElement("div");
    overlay.className = "search-popup-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", ariaLabel);

    const popup = document.createElement("div");
    popup.className = "search-popup";

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "search-popup-close btn-cancel";
    closeButton.setAttribute(
        "aria-label",
        i18n.translate("ui.layout.search.close"),
    );
    const closeIcon = document.createElement("span");
    closeIcon.className = "search-popup-close-icon";
    closeIcon.setAttribute("aria-hidden", "true");
    closeButton.appendChild(closeIcon);

    const input = document.createElement("input");
    input.type = "search";
    input.className = "search-popup-input";
    input.placeholder = resolvePopupPlaceholder(placeholder, category, i18n);
    input.setAttribute("aria-label", ariaLabel);
    input.setAttribute("autocomplete", "off");

    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "search-popup-clear btn-neutral";
    clearButton.setAttribute(
        "aria-label",
        i18n.translate("ui.layout.search.clear"),
    );
    const clearIcon = document.createElement("span");
    clearIcon.className = "search-popup-clear-icon";
    clearIcon.setAttribute("aria-hidden", "true");
    clearButton.appendChild(clearIcon);

    const categoriesContainer = document.createElement("div");
    categoriesContainer.className = "search-popup-result-categories";
    categoriesContainer.hidden = true;

    const resultsContainer = document.createElement("div");
    resultsContainer.className = "search-popup-results";

    const inputWrap = document.createElement("div");
    inputWrap.className = "search-popup-input-wrap";
    inputWrap.appendChild(input);
    inputWrap.appendChild(clearButton);

    const pageFindControls = document.createElement("div");
    pageFindControls.className = "search-popup-page-find-controls";
    pageFindControls.hidden = true;
    const pageFindCounter = document.createElement("span");
    pageFindCounter.className = "search-popup-page-find-counter";
    pageFindCounter.textContent = "0/0";
    const previousFindButton = document.createElement("button");
    previousFindButton.type = "button";
    previousFindButton.className = "search-popup-page-find-nav";
    previousFindButton.setAttribute(
        "aria-label",
        i18n.translate("ui.layout.search.previous"),
    );
    previousFindButton.textContent = "↑";
    const nextFindButton = document.createElement("button");
    nextFindButton.type = "button";
    nextFindButton.className = "search-popup-page-find-nav";
    nextFindButton.setAttribute(
        "aria-label",
        i18n.translate("ui.layout.search.next"),
    );
    nextFindButton.textContent = "↓";
    pageFindControls.append(
        pageFindCounter,
        previousFindButton,
        nextFindButton,
    );
    inputWrap.appendChild(pageFindControls);
    inputWrap.appendChild(closeButton);
    popup.appendChild(inputWrap);

    if (showOptions) {
        const optionsBar = document.createElement("div");
        optionsBar.className = "search-popup-options";
        const optionConfigs = [
            ["wholeWord", i18n.translate("ui.layout.search.whole_word")],
            ["regex", i18n.translate("ui.layout.search.regex")],
            [
                "caseSensitive",
                i18n.translate("ui.layout.search.case_sensitive"),
            ],
            ["onThisPage", i18n.translate("ui.layout.search.on_page")],
        ];
        for (const [optionName, label] of optionConfigs) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "search-popup-option";
            button.textContent = label;
            button.setAttribute("aria-pressed", "false");
            button.addEventListener("click", () => {
                if (selectionState.pending) return;
                searchOptions[optionName] = !searchOptions[optionName];
                button.classList.toggle(
                    "search-popup-option--active",
                    searchOptions[optionName],
                );
                button.setAttribute(
                    "aria-pressed",
                    String(searchOptions[optionName]),
                );
                updateFinderMode();
                runCurrentSearch();
            });
            optionsBar.appendChild(button);
        }
        popup.appendChild(optionsBar);
    }

    popup.appendChild(categoriesContainer);
    popup.appendChild(resultsContainer);

    let multiSelectState = null;
    let confirmFooter = null;
    const assertAccount = captureAccountGuard();
    let lockedQuery = "";
    const selectionState = {
        signal: eventController.signal,
        invalidate: () => closeOverlay(),
        assertCurrent() {
            assertAccount();
            if (!overlay.isConnected)
                throw new DOMException("Search closed", "AbortError");
        },
        setPending(pending) {
            if (pending) lockedQuery = input.value;
            overlay.setAttribute("aria-busy", String(pending));
            input.disabled = pending;
            clearButton.disabled = pending;
            for (const region of [
                resultsContainer,
                categoriesContainer,
                confirmFooter,
                popup.querySelector(".search-popup-options"),
            ]) {
                if (region) region.inert = pending;
            }
            const confirm = confirmFooter?.querySelector("button");
            if (confirm) confirm.disabled = pending;
        },
    };

    if (multiSelect) {
        confirmFooter = document.createElement("div");
        confirmFooter.className = "search-popup-confirm-footer";
        confirmFooter.hidden = true;

        const confirmButton = document.createElement("button");
        confirmButton.type = "button";
        confirmButton.className =
            "search-popup-confirm-btn btn-confirm btn-animated";
        confirmButton.textContent = confirmLabel;
        confirmFooter.appendChild(confirmButton);
        popup.appendChild(confirmFooter);

        const updateFooter = () => {
            const count = multiSelectState.selected.size;
            confirmFooter.hidden = count === 0;
            confirmButton.textContent = `${confirmLabel} (${count})`;

            const allItems = resultsContainer.querySelectorAll(
                ".search-popup-result--selectable",
            );
            for (const item of allItems) {
                const checkbox = item.querySelector(".choice-checkbox");
                if (!(checkbox instanceof HTMLInputElement)) continue;
                const key = checkbox.dataset.key ?? "";
                const isChecked = multiSelectState.selected.has(key);
                checkbox.checked = isChecked;
                item.setAttribute("aria-checked", String(isChecked));
                item.classList.toggle(
                    "search-popup-result--checked",
                    isChecked,
                );
            }
        };

        multiSelectState = {
            selected: new Set(),
            itemMap: new Map(),
            onSelectionChange: updateFooter,
        };

        confirmButton.addEventListener(
            "click",
            () => {
                if (!multiSelectState.selected.size) return;
                const selectedItems = Array.from(
                    multiSelectState.itemMap.values(),
                );
                void selectSearchResult(
                    selectedItems,
                    onSelectMultiple,
                    closeOverlay,
                    selectionState,
                );
            },
            { signal: eventController.signal },
        );
    }

    const pageFindState = { highlights: [], currentIndex: -1 };

    const updateFinderMode = () => {
        const finderEnabled = Boolean(searchOptions.onThisPage);
        if (finderEnabled) {
            unlockSearchPopupScroll();
        } else {
            lockSearchPopupScroll();
        }
        overlay.classList.toggle("search-popup-overlay--finder", finderEnabled);
        popup.classList.toggle("search-popup--finder", finderEnabled);
        resultsContainer.hidden = finderEnabled;
        categoriesContainer.hidden = true;
        pageFindControls.hidden = !finderEnabled;
        if (!finderEnabled) {
            clearPageFindHighlights(pageFindState);
            pageFindCounter.textContent = "0/0";
        }
    };

    overlay.appendChild(popup);
    const invoker = document.activeElement;
    document.body.appendChild(overlay);
    const focusLifecycle = bindPopupFocus(overlay, invoker);
    lockSearchPopupScroll();
    renderSearchPendingMessage(resultsContainer, categoriesContainer, i18n);

    let closeStarted = false;
    const closeOverlay = () => {
        if (closeStarted) return;
        closeStarted = true;
        focusLifecycle.release();
        latestSearchRunId += 1;
        activeSearchController?.abort();
        clearTimeout(debounceTimer);
        clearPageFindHighlights(pageFindState);
        eventController.abort();
        unlockSearchPopupScroll();
        overlay.classList.add("search-popup-overlay--closing");
        onClose?.();
        window.setTimeout(() => {
            overlay.remove();
        }, 140);
    };

    transientSurfaces.register(overlay, closeOverlay, eventController.signal);
    overlay.__closeSearchPopup = closeOverlay;
    if (signal) transientSurfaces.attachLifetime(overlay, signal);
    for (const event of ["cognis:route-will-change", "pagehide"]) {
        window.addEventListener(event, closeOverlay, {
            signal: eventController.signal,
        });
    }

    const onKeyDown = (event) => {
        if (!focusLifecycle.isTopmost()) return;
        if (event.key === "Escape") {
            closeOverlay();
            return;
        }
        if (searchOptions.onThisPage && event.key === "Enter") {
            event.preventDefault();
            movePageFindMatch(
                pageFindState,
                pageFindCounter,
                event.shiftKey ? -1 : 1,
            );
        }
    };

    const runCurrentSearch = () => {
        if (selectionState.pending || eventController.signal.aborted) return;
        latestSearchRunId += 1;
        activeSearchController?.abort();
        clearTimeout(debounceTimer);
        if (searchOptions.onThisPage) {
            renderPageFindHighlights(
                currentQuery,
                searchOptions,
                pageFindState,
            );
            setCurrentPageFindMatch(pageFindState, 0);
            updatePageFindCounter(pageFindCounter, pageFindState);
            return;
        }
        if (currentQuery.length < MIN_SEARCH_QUERY_LENGTH) {
            latestSearchRunId += 1;
            renderSearchPendingMessage(
                resultsContainer,
                categoriesContainer,
                i18n,
            );
            return;
        }
        debounceTimer = setTimeout(
            () =>
                runSearch({
                    i18n,
                    endpoint,
                    query: currentQuery,
                    resultsContainer,
                    categoriesContainer,
                    typeFilter,
                    localGroups,
                    noResultsText,
                    onSelect,
                    closeOverlay,
                    multiSelectState,
                    searchOptions,
                    searchingText,
                    errorText,
                    selectionState,
                }),
            DEBOUNCE_MS,
        );
    };

    closeButton.addEventListener("click", () => {
        closeOverlay();
    });

    clearButton.addEventListener("click", () => {
        if (selectionState.pending) return;
        input.value = "";
        currentQuery = "";
        clearButton.classList.remove("search-popup-clear--visible");
        runCurrentSearch();
        input.focus();
    });

    previousFindButton.addEventListener("click", () => {
        movePageFindMatch(pageFindState, pageFindCounter, -1);
        input.focus();
    });

    nextFindButton.addEventListener("click", () => {
        movePageFindMatch(pageFindState, pageFindCounter, 1);
        input.focus();
    });

    input.addEventListener("input", () => {
        if (selectionState.pending) {
            input.value = lockedQuery;
            return;
        }
        const query = input.value.trim();
        if (query === currentQuery) return;
        currentQuery = query;
        clearButton.classList.toggle(
            "search-popup-clear--visible",
            query.length > 0,
        );
        runCurrentSearch();
    });

    overlay.addEventListener(
        "mousedown",
        (event) => {
            if (event.target === overlay) {
                closeOverlay();
            }
        },
        { signal: eventController.signal },
    );

    document.addEventListener("keydown", onKeyDown, {
        signal: eventController.signal,
    });
    focusLifecycle.activate();

    return closeOverlay;
}

/** @param {object} options Search callbacks, presentation and optional owner signal. @returns {HTMLElement} Navbar control wrapper. */
export function createSearchBar({
    endpoint,
    onSelect,
    placeholder = "",
    category = "",
    i18n,
    ariaLabel = i18n.translate("ui.layout.search.aria"),
    noResultsText = i18n.translate("ui.layout.search.no_results"),
    typeFilter = "",
    localGroups = [],
    signal,
}) {
    const wrapper = document.createElement("div");
    wrapper.className = "search-bar-wrap";

    const toggleButton = document.createElement("button");
    toggleButton.type = "button";
    toggleButton.className = "search-bar-toggle";
    toggleButton.setAttribute("aria-label", ariaLabel);
    const toggleIcon = document.createElement("span");
    toggleIcon.className = "search-bar-toggle-icon";
    toggleIcon.setAttribute("aria-hidden", "true");
    toggleButton.appendChild(toggleIcon);
    wrapper.appendChild(toggleButton);
    setActiveSearchToggleButton(toggleButton);
    bindSearchShortcut();

    let closePopup = null;
    let opening = null;

    toggleButton.addEventListener(
        "click",
        (event) => {
            event.stopPropagation();
            if (!wrapper.isConnected) return;
            if (typeof closePopup === "function") {
                closePopup();
                closePopup = null;
                return;
            }
            const currentOpening = {};
            opening = currentOpening;
            closePopup = openSearchPopup({
                endpoint,
                onSelect,
                i18n,
                signal,
                onClose: () => {
                    if (opening === currentOpening) closePopup = null;
                },
                placeholder,
                category,
                ariaLabel,
                noResultsText,
                typeFilter,
                localGroups,
            });
        },
        signal ? { signal } : undefined,
    );

    return wrapper;
}
