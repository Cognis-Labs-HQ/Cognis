import { SEARCH_CATEGORY } from "./categories.js";
/** Search data collection, normalization, filtering, and ranking helpers.
 *
 * Public exports include `filterSearchGroupsForType`, which limits grouped
 * search results to a normalized result type such as `users`.
 *
 * @example
 * filterSearchGroupsForType(groups, "user");
 * @module reuse/search-util/matching
 */

import { bindCapability } from "../capabilities.js";

import { uiCtx } from "../ui-ctx.js";
import { search } from "./capability.js";
import { REGISTERED_SEARCH_CATEGORY_HOOKS } from "./state.js";
import {
    filterVisibleSearchGroups as filterVisibleGroups,
    isSearchResultVisibleToUser as isVisibleResult,
} from "./visibility.js";

const log = bindCapability("ui:log");
export { search } from "./capability.js";
/** Use an explicit translated prompt when supplied by a search provider. */
export function resolvePopupPlaceholder(rawPlaceholder, category, i18n) {
    const prompt = rawPlaceholder?.trim();
    if (prompt && (category || !prompt.includes("{{category}}")))
        return prompt.replace("{{category}}", () => category);
    return i18n.translate("ui.layout.search.generic");
}

export function normalizeSearchOptions(options = {}) {
    return {
        wholeWord: Boolean(options.wholeWord),
        regex: Boolean(options.regex),
        caseSensitive: Boolean(options.caseSensitive),
        onThisPage: Boolean(options.onThisPage),
    };
}
function escapeRegularExpression(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
export function createSearchMatchResolver(query, options = {}) {
    const normalizedOptions = normalizeSearchOptions(options);
    if (!query) return () => null;
    if (normalizedOptions.regex) {
        try {
            const flags = normalizedOptions.caseSensitive ? "" : "i";
            const expression = normalizedOptions.wholeWord
                ? `\\b(?:${query})\\b`
                : query;
            const regex = new RegExp(expression, flags);
            return (value) => {
                const match = regex.exec(String(value ?? ""));
                return match
                    ? {
                          index: match.index,
                          length: match[0].length,
                          text: match[0],
                      }
                    : null;
            };
        } catch {
            return () => null;
        }
    }
    const resolvedQuery = normalizedOptions.caseSensitive
        ? query
        : query.toLowerCase();
    const expression = normalizedOptions.wholeWord
        ? new RegExp(`\\b${escapeRegularExpression(resolvedQuery)}\\b`)
        : null;

    return (value) => {
        const originalValue = String(value ?? "");
        const resolvedValue = normalizedOptions.caseSensitive
            ? originalValue
            : originalValue.toLowerCase();
        const match = expression
            ? expression.exec(resolvedValue)
            : { index: resolvedValue.indexOf(resolvedQuery) };
        if (!match || match.index < 0) return null;
        return {
            index: match.index,
            length: resolvedQuery.length,
            text: originalValue.slice(
                match.index,
                match.index + resolvedQuery.length,
            ),
        };
    };
}

export function escapeHtml(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

export function createHighlightedSnippet(value, match) {
    const text = String(value ?? "")
        .replace(/\s+/g, " ")
        .trim();
    if (!text || !match) return "";
    const contextSize = 44;
    const start = Math.max(0, match.index - contextSize);
    const end = Math.min(text.length, match.index + match.length + contextSize);
    const prefix = start > 0 ? "…" : "";
    const suffix = end < text.length ? "…" : "";
    const before = text.slice(start, match.index);
    const highlighted = text.slice(match.index, match.index + match.length);
    const after = text.slice(match.index + match.length, end);
    return `${prefix}${escapeHtml(before)}<mark>${escapeHtml(highlighted)}</mark>${escapeHtml(after)}${suffix}`;
}

function normalizeResultClass(value) {
    const resultClass = String(value ?? "text")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return resultClass || "text";
}

function normalizeResultType(value) {
    const normalizedType = normalizeResultClass(value);
    return normalizedType === "user" ? SEARCH_CATEGORY.users : normalizedType;
}

/**
 * Filters grouped search results using normalized category and item types.
 *
 * @param {Array<{category?: string, items?: Array<object>}>} groups
 * @param {string} typeFilter
 * @returns {Array<{category?: string, items: Array<object>}>}
 */
export function filterSearchGroupsForType(groups, typeFilter) {
    const normalizedTypeFilter = normalizeResultType(typeFilter);
    if (!typeFilter || normalizedTypeFilter === "text") return groups ?? [];
    return (groups ?? [])
        .map((group) => {
            const categoryType = normalizeResultType(group?.category);
            const items = (group?.items ?? []).filter(
                (item) =>
                    categoryType === normalizedTypeFilter ||
                    normalizeResultType(item?.resultClass) ===
                        normalizedTypeFilter,
            );
            return { ...group, items };
        })
        .filter((group) => group.items.length > 0);
}

export function normalizeSearchItem(item, category) {
    if (!item || typeof item !== "object") return null;
    const url = String(item.url ?? "").trim();
    const id = String(
        item.id ?? item.handle ?? item.accountId ?? url ?? item.label ?? "",
    ).trim();
    const label = String(
        item.label ?? item.title ?? item.displayName ?? item.handle ?? id,
    ).trim();
    if (!id || !label) return null;
    return {
        ...item,
        id,
        label,
        url,
        description: item.description ?? item.meta ?? "",
        resultClass: normalizeResultClass(
            item.resultClass ?? item.searchResultClass ?? item.type ?? "text",
        ),
        category: item.category ?? category,
    };
}

export function normalizeSearchGroup(group) {
    if (!group || typeof group !== "object") return null;
    const category = String(group.category ?? "").trim();
    if (!category) return null;
    const items = (group.items ?? [])
        .map((item) => normalizeSearchItem(item, category))
        .filter(Boolean);
    const categoryLabel =
        typeof group.categoryLabel === "string"
            ? group.categoryLabel.trim()
            : "";
    return { category, categoryLabel, items };
}

function isVisibleSearchElement(element) {
    const rectangle = element.getBoundingClientRect?.();
    return Boolean(rectangle && rectangle.width > 0 && rectangle.height > 0);
}

function resolveVisibleContentCategory(element) {
    const registeredCategory = element.getAttribute("data-search-category");
    if (registeredCategory) return registeredCategory;
    return SEARCH_CATEGORY.visible;
}

function resolveVisibleContentLabel(element, text) {
    const explicitLabel = element.getAttribute("data-search-label");
    if (explicitLabel) return explicitLabel;
    const heading = element.querySelector("h1, h2, h3, h4, h5, h6");
    const headingText = String(heading?.innerText ?? "").trim();
    if (headingText) return headingText;
    return text.slice(0, 80);
}

function resolveSearchableElementText(element) {
    const explicitText = element.getAttribute("data-search-text");
    if (explicitText) return explicitText;
    const clone = element.cloneNode(true);
    clone
        .querySelectorAll("[data-search-exclude]")
        .forEach((excludedElement) => excludedElement.remove());
    return String(clone.innerText ?? clone.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim();
}

function formatSearchPreferenceLabel(key) {
    return String(key ?? "")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function tryParsePreferenceValue(value) {
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

function shouldIndexBrowserPreferenceKey(key) {
    const normalizedKey = String(key ?? "").toLowerCase();
    return !(
        normalizedKey.includes("changelogseenslug") ||
        normalizedKey.includes("changelog_seen_slug") ||
        normalizedKey.includes("seen-slug") ||
        normalizedKey.includes("messagestyle") ||
        normalizedKey.includes("message_style")
    );
}

function collectStructuredPreferenceItems(
    key,
    label,
    value,
    labelPrefix = label,
) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
        return Object.entries(value)
            .filter(([entryKey]) => shouldIndexBrowserPreferenceKey(entryKey))
            .flatMap(([entryKey, entryValue]) =>
                collectStructuredPreferenceItems(
                    `${key}:${entryKey}`,
                    label,
                    entryValue,
                    [labelPrefix, formatSearchPreferenceLabel(entryKey)]
                        .filter(Boolean)
                        .join(" — "),
                ),
            );
    }
    if (Array.isArray(value)) {
        return value.flatMap((entryValue, index) =>
            collectStructuredPreferenceItems(
                `${key}:${index}`,
                label,
                entryValue,
                `${labelPrefix} — ${index + 1}`,
            ),
        );
    }
    return [
        {
            id: `browser-preference:${key}`,
            label: labelPrefix,
            description: label,
            resultClass: "preference",
            url: "/settings",
            searchText: [labelPrefix, value].filter(Boolean).join(" "),
        },
    ];
}

const BROWSER_PREFERENCE_LABELS = new Map([
    ["cognis_ui_preferences", "ui.app.settings.preferences"],
    ["cognis_theme", "ui.app.settings.theme"],
    [
        "cognis_language_priority",
        "ui.tutorial.settings.language.language.priority.title",
    ],
    ["cognis_language_priority_mode", "ui.layout.search.language_mode"],
]);

export function collectBrowserPreferenceSearchGroups({ i18n }) {
    const items = [];
    for (const [key, labelKey] of BROWSER_PREFERENCE_LABELS) {
        const label = i18n.translate(labelKey);
        const value = localStorage.getItem(key);
        if (!value) continue;
        items.push(
            ...collectStructuredPreferenceItems(
                key,
                label,
                tryParsePreferenceValue(value),
            ),
        );
    }
    return items.length
        ? [
              {
                  category: SEARCH_CATEGORY.settings,
                  categoryLabel: i18n.translate("ui.reuse.settings"),
                  items,
              },
          ]
        : [];
}

export async function collectGlobalSettingsSearchGroups({ signal, i18n } = {}) {
    const settings = i18n.translate("ui.reuse.settings");
    const token = localStorage.getItem("cognis_access_token");
    const response = await fetch("/api/v1/ui/settings-sections", {
        credentials: "same-origin",
        signal,
        headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    const payload = response.ok ? await response.json() : null;
    const sections = Array.isArray(payload?.data) ? payload.data : [];
    const items = [
        {
            id: "settings-page",
            label: settings,
            description: settings,
            url: "/settings",
            resultClass: "page",
            searchText: [
                settings,
                i18n.translate("ui.app.settings.preferences"),
            ].join(" "),
            visible: true,
        },
    ];
    for (const section of sections) {
        const rawLabel = String(
            section?.label ?? section?.heading ?? section?.id ?? "",
        ).trim();
        const label = rawLabel.startsWith("ui.")
            ? i18n.translate(rawLabel)
            : rawLabel;
        if (!label) continue;
        const heading = String(section?.heading ?? label).trim();
        const sectionId = String(section?.id ?? label).trim();
        items.push({
            id: `settings-section:${sectionId}`,
            label,
            description: heading === label ? settings : heading,
            url: `/settings#${encodeURIComponent(sectionId)}`,
            resultClass: "heading",
            searchText: [settings, label, heading, sectionId]
                .filter(Boolean)
                .join(" "),
            visible: true,
        });
    }
    return [
        {
            category: SEARCH_CATEGORY.settings,
            categoryLabel: i18n.translate("ui.reuse.settings"),
            items,
        },
    ];
}

export { collectGlobalDocumentsSearchGroups } from "./docs-index.js";

export function collectVisibleNavigationSearchGroups({ i18n }) {
    const items = [];
    const navigationLinks = document.querySelectorAll(
        [
            ".topnav a[href]",
            ".page-subnav a[href]",
            ".study-subnav a[href]",
            `[data-search-category="${SEARCH_CATEGORY.pages}"][href]`,
        ].join(", "),
    );
    for (const link of navigationLinks) {
        if (!isVisibleSearchElement(link)) continue;
        const label = String(link.innerText ?? link.textContent ?? "")
            .replace(/\s+/g, " ")
            .trim();
        const url = String(link.getAttribute("href") ?? "").trim();
        if (!label || !url || url === "#") continue;
        const parentLabel = String(
            link.closest(".page-subnav")
                ? (document.querySelector(".page-context")?.textContent ??
                      document.title)
                : "",
        )
            .replace(/\s+/g, " ")
            .trim();
        items.push({
            id: `navigation:${url}`,
            label,
            description: parentLabel,
            url,
            resultClass: "page",
            searchText: [parentLabel, label].filter(Boolean).join(" "),
        });
    }
    return items.length
        ? [
              {
                  category: SEARCH_CATEGORY.pages,
                  categoryLabel: i18n.translate("ui.reuse.pages"),
                  items,
              },
          ]
        : [];
}

export function collectVisiblePostSearchGroups({ i18n }) {
    const items = [];
    const postCards = document.querySelectorAll(
        "[data-post-id][data-search-category]",
    );
    for (const postCard of postCards) {
        if (!isVisibleSearchElement(postCard)) continue;
        const postId = String(
            postCard.getAttribute("data-post-id") ?? "",
        ).trim();
        const label =
            postCard.getAttribute("data-search-label") ||
            String(
                postCard.querySelector(".profile-post-title")?.textContent ??
                    i18n.translate("ui.layout.search.post"),
            ).trim();
        const description =
            postCard.getAttribute("data-search-description") ||
            String(postCard.querySelector("time")?.textContent ?? "").trim();
        const searchText =
            postCard.getAttribute("data-search-text") ||
            resolveSearchableElementText(postCard);
        const targetId = postCard.id || `post-${encodeURIComponent(postId)}`;
        if (!postId || !label || !searchText) continue;
        items.push({
            id: `post:${postId}`,
            label,
            description,
            url: `${window.location.pathname}${window.location.search}#${targetId}`,
            resultClass: "text",
            searchText,
            visible: true,
        });
    }
    return items.length
        ? [
              {
                  category: postCards[0].dataset.searchCategory,
                  categoryLabel: i18n.translate("ui.layout.search.posts"),
                  items,
              },
          ]
        : [];
}

export function collectVisibleContentSearchGroups({ i18n }) {
    const candidates = document.querySelectorAll(
        [
            "[data-search-category]",
            "[data-search-label]",
            "[data-search-text]",
            "[data-message-id]",
            "[data-chat-id]",
            "main h1",
            "main h2",
            "main h3",
            "main h4",
            "main h5",
            "main h6",
        ].join(", "),
    );
    const groups = new Map();
    for (const candidate of candidates) {
        if (!isVisibleSearchElement(candidate)) continue;
        const category = resolveVisibleContentCategory(candidate);
        const text = resolveSearchableElementText(candidate);
        if (!text) continue;
        const id =
            candidate.getAttribute("data-search-id") ||
            candidate.getAttribute("data-message-id") ||
            candidate.getAttribute("data-chat-id") ||
            candidate.id ||
            `${category}:${groups.size}`;
        const label = resolveVisibleContentLabel(candidate, text);
        const description =
            candidate.getAttribute("data-search-description") || "";
        const item = normalizeSearchItem(
            {
                id,
                label,
                description,
                url:
                    candidate.id || candidate.getAttribute("data-search-id")
                        ? `${window.location.pathname}${window.location.search}#${candidate.id || candidate.getAttribute("data-search-id")}`
                        : `${window.location.pathname}${window.location.search}${window.location.hash}`,
                resultClass:
                    candidate.getAttribute("data-search-result-class") ||
                    (candidate.matches("h1, h2, h3, h4, h5, h6")
                        ? "heading"
                        : "text"),
                searchText: text,
            },
            category,
        );
        if (!item) continue;
        if (!groups.has(category))
            groups.set(category, {
                category,
                categoryLabel:
                    candidate.dataset.searchCategoryLabel ||
                    i18n.translate("ui.layout.search.visible"),
                items: [],
            });
        groups.get(category).items.push(item);
    }
    return Array.from(groups.values());
}

function currentSearchPageUrl() {
    if (window.location.pathname === "/whiteboard") return "/whiteboards";
    return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

function currentSearchPageLabel(i18n) {
    if (window.location.pathname === "/whiteboard")
        return i18n.translate("ui.layout.search.whiteboards");
    return document.title?.trim() || window.location.pathname;
}

export function collectVisiblePageSearchGroups({ i18n }) {
    const title = currentSearchPageLabel(i18n);
    const pageItem = normalizeSearchItem(
        {
            id: `page:${window.location.pathname}`,
            label: title,
            url: currentSearchPageUrl(),
            resultClass: "page",
            searchText: title,
        },
        SEARCH_CATEGORY.pages,
    );
    return pageItem
        ? [
              {
                  category: SEARCH_CATEGORY.pages,
                  categoryLabel: i18n.translate("ui.reuse.pages"),
                  items: [pageItem],
              },
          ]
        : [];
}

export function appendRegisteredSearchContribution(
    groups,
    categoryId,
    contribution,
) {
    const normalizedGroup = normalizeSearchGroup(contribution);
    if (normalizedGroup) {
        groups.push(normalizedGroup);
        return;
    }

    const normalizedItem = normalizeSearchItem(contribution, categoryId);
    if (normalizedItem) {
        groups.push({
            category: normalizedItem.category ?? categoryId,
            categoryLabel: normalizedItem.categoryLabel,
            items: [normalizedItem],
        });
    }
}

async function resolveSearchProviderContribution(
    categoryId,
    provider,
    groups,
    providerContext = {},
) {
    try {
        const result = await provider(providerContext);
        const contributions = Array.isArray(result) ? result : [result];
        for (const contribution of contributions) {
            appendRegisteredSearchContribution(
                groups,
                categoryId,
                contribution,
            );
        }
    } catch (error) {
        if (providerContext.signal?.aborted) return;
        void log("warn", "[search-bar]:category-provider-failed", {
            categoryId,
            error,
        });
    }
}

async function getRegisteredSearchGroups(query = "", searchOptions = {}) {
    if (uiCtx.flowExists("search")) {
        try {
            const flowResult = await uiCtx.runFlow("search", {
                query,
                i18n: searchOptions.i18n,
                searchOptions: normalizeSearchOptions(searchOptions),
            });
            const groups = [];
            for (const stageValues of Object.values(flowResult.stageResults)) {
                for (const result of stageValues) {
                    const contributions = Array.isArray(result)
                        ? result
                        : [result];
                    for (const contribution of contributions) {
                        appendRegisteredSearchContribution(
                            groups,
                            contribution?.category ?? SEARCH_CATEGORY.search,
                            contribution,
                        );
                    }
                }
            }
            return groups;
        } catch (error) {
            void log("warn", "[search-bar]:search-flow-failed", { error });
        }
    }

    const groups = [];
    for (const avenue of search.getAvenues()) {
        await resolveSearchProviderContribution(
            avenue.categoryId,
            (providerContext) => search.runAvenue(avenue, providerContext),
            groups,
            {
                query,
                i18n: searchOptions.i18n,
                searchOptions: normalizeSearchOptions(searchOptions),
            },
        );
    }
    return groups;
}

export function attachSearchMatch(item, resolveMatch) {
    const fields = [
        ["label", item.label],
        ...(item.description && item.showDescription !== false
            ? [["description", item.description]]
            : []),
        ...(item.searchText ? [["searchText", item.searchText]] : []),
    ];
    for (const [fieldName, value] of fields) {
        const match = resolveMatch(value);
        if (!match) continue;
        return {
            ...item,
            matchField: fieldName,
            matchText: match.text,
            highlightedLabel:
                fieldName === "label"
                    ? createHighlightedSnippet(value, match)
                    : "",
            matchSnippet:
                item.showMatchSnippet !== false &&
                (fieldName === "searchText" || item.showMatchSnippet === true)
                    ? createHighlightedSnippet(value, match)
                    : "",
        };
    }
    return null;
}

export function filterSearchGroupsForQuery(groups, query, options = {}) {
    if (!query) return [];
    const resolveMatch = createSearchMatchResolver(query, options);
    return filterVisibleSearchGroups(
        (groups ?? [])
            .map(normalizeSearchGroup)
            .filter(Boolean)
            .map((group) => ({
                ...group,
                items: group.items
                    .map((item) => attachSearchMatch(item, resolveMatch))
                    .filter(Boolean),
            }))
            .filter((group) => group.items.length > 0),
    );
}

async function filterLocalGroups(localGroups, query, options = {}) {
    const registeredGroups = await getRegisteredSearchGroups(query, options);
    return filterSearchGroupsForQuery(
        [...(localGroups ?? []), ...registeredGroups],
        query,
        options,
    );
}

function stageRank(stageId) {
    const stageOrder = [
        "visible-indexes",
        "component-indexes",
        "settings-index",
    ];
    const index = stageOrder.indexOf(String(stageId ?? ""));
    return index < 0 ? stageOrder.length : index;
}

export async function filterLocalGroupsIncrementally(
    localGroups,
    query,
    options = {},
    onGroups = () => {},
) {
    const baseGroups = filterSearchGroupsForQuery(localGroups, query, options);
    if (baseGroups.length) onGroups(baseGroups);
    const providerContext = {
        query,
        signal: options.signal,
        i18n: options.i18n,
        searchOptions: normalizeSearchOptions(options),
    };
    const sortedAvenues = [...search.getAvenues()].sort(
        (left, right) =>
            stageRank(left.stageId) - stageRank(right.stageId) ||
            left.categoryId.localeCompare(right.categoryId),
    );
    const avenueTasks = sortedAvenues.map(async (avenue) => {
        const contribute = (result) => {
            const groups = [];
            const contributions = Array.isArray(result) ? result : [result];
            for (const contribution of contributions) {
                appendRegisteredSearchContribution(
                    groups,
                    avenue.categoryId,
                    contribution,
                );
            }
            const filteredGroups = filterSearchGroupsForQuery(
                groups,
                query,
                options,
            );
            if (!options.signal?.aborted && filteredGroups.length)
                onGroups(filteredGroups);
        };
        try {
            contribute(
                await search.runAvenue(avenue, {
                    ...providerContext,
                    onResults: contribute,
                }),
            );
        } catch (error) {
            if (options.signal?.aborted) return;
            void log("warn", "[search-bar]:category-provider-failed", {
                categoryId: avenue.categoryId,
                error,
            });
        }
    });
    await Promise.allSettled(avenueTasks);
}

export function buildSearchUrl(
    endpoint,
    query,
    typeFilter,
    searchOptions = {},
) {
    const rawTypeFilter =
        typeof typeFilter === "string" && typeFilter.trim()
            ? typeFilter.trim()
            : "";
    const resolvedTypeFilter = normalizeResultType(rawTypeFilter);
    const connector = endpoint.includes("?") ? "&" : "?";
    const typeFilterParameter = resolvedTypeFilter
        ? `&type=${encodeURIComponent(resolvedTypeFilter)}`
        : "";
    const options = normalizeSearchOptions(searchOptions);
    const optionParameters = [
        options.wholeWord ? "wholeWord=1" : "",
        options.regex ? "regex=1" : "",
        options.caseSensitive ? "caseSensitive=1" : "",
    ]
        .filter(Boolean)
        .join("&");
    const optionSuffix = optionParameters ? `&${optionParameters}` : "";
    return `${endpoint}${connector}q=${encodeURIComponent(query)}${typeFilterParameter}${optionSuffix}`;
}

function normalizeSearchUrlKey(url) {
    const rawUrl = String(url ?? "").trim();
    if (!rawUrl) return "";
    try {
        const resolvedUrl = new URL(rawUrl, window.location.origin);
        return `${resolvedUrl.pathname}${resolvedUrl.search}${resolvedUrl.hash}`;
    } catch {
        return rawUrl;
    }
}

const SEARCH_CATEGORY_RANKS = new Map([
    [SEARCH_CATEGORY.pages, 0],
    [SEARCH_CATEGORY.documents, 90],
    [SEARCH_CATEGORY.changelogs, 100],
]);

function getSearchCategoryRank(category) {
    return SEARCH_CATEGORY_RANKS.get(category) ?? 50;
}

export function mergeSearchGroups(groups) {
    const groupedItems = new Map();
    const categoryOrder = new Map();
    const seenItems = new Set();
    for (const group of groups ?? []) {
        const category = String(group?.category ?? "").trim();
        if (!category || !Array.isArray(group.items)) continue;
        if (!groupedItems.has(category)) {
            groupedItems.set(category, { category, items: [] });
            categoryOrder.set(category, categoryOrder.size);
        }
        const merged = groupedItems.get(category);
        if (
            !merged.categoryLabel &&
            typeof group.categoryLabel === "string" &&
            group.categoryLabel.trim()
        )
            merged.categoryLabel = group.categoryLabel.trim();
        for (const item of group.items) {
            const urlKey = normalizeSearchUrlKey(item.url);
            const labelKey = String(item.label ?? "")
                .trim()
                .toLowerCase();
            const itemKey = [
                category,
                urlKey,
                category === SEARCH_CATEGORY.pages ? "" : (item.id ?? labelKey),
            ].join(":");
            if (seenItems.has(itemKey)) continue;
            seenItems.add(itemKey);
            merged.items.push(item);
        }
    }
    return Array.from(groupedItems.values()).sort((left, right) => {
        const rankDifference =
            getSearchCategoryRank(left.category) -
            getSearchCategoryRank(right.category);
        if (rankDifference !== 0) return rankDifference;
        return (
            categoryOrder.get(left.category) - categoryOrder.get(right.category)
        );
    });
}

export function isSearchResultVisibleToUser(item) {
    return isVisibleResult(item, isVisibleSearchElement);
}

export function filterVisibleSearchGroups(groups) {
    return filterVisibleGroups(groups, isVisibleSearchElement);
}
