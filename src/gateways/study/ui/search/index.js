import { SEARCH_CATEGORY } from "/static/reuse/search-util/categories.js";
import { createI18n } from "/static/reuse/i18n.js";
import { apiFetch } from "/static/reuse/api-client.js";
import { registerSearchIndex } from "/static/reuse/search-util/popup.js";

export const componentSearchId = "study";

const pendingIndexes = new Map();

async function fetchJson(path) {
    const response = await apiFetch(path);
    if (!response.ok) return null;
    return response.json().catch(() => null);
}

async function buildLanguageItems(language, study) {
    const languageCode = String(language?.code ?? "").trim();
    if (!languageCode) return [];
    const languageName = String(language?.name || languageCode);
    const modulesPayload = await fetchJson(
        `/api/v1/study/languages/${encodeURIComponent(languageCode)}/modules`,
    );
    const modules = Array.isArray(modulesPayload?.data)
        ? modulesPayload.data
        : [];
    const firstModuleUrl = modules
        .map((component) => String(component?.pageUrl ?? ""))
        .find(Boolean);
    const items = [
        {
            id: `study-language:${languageCode}`,
            label: [study, languageName].join(" / "),
            description: study,
            url: firstModuleUrl || "/study",
            resultClass: "page",
            searchText: [study, languageName, languageCode].join(" "),
            visible: true,
        },
    ];
    for (const component of modules) {
        const pageUrl = String(component?.pageUrl ?? "").trim();
        const label = String(
            component?.label ?? component?.id ?? pageUrl,
        ).trim();
        if (!pageUrl || !label) continue;
        items.push({
            id: `study-module:${languageCode}:${component?.id ?? label}`,
            label: [study, languageName, label].join(" / "),
            description: [study, languageName].join(" / "),
            url: pageUrl,
            resultClass: "page",
            searchText: [study, languageName, label, component?.id]
                .filter(Boolean)
                .join(" "),
            visible: true,
        });
    }
    return items;
}

export async function buildSearchResults({ i18n: base } = {}) {
    const i18n = await createI18n({
        preferredLanguages: base ? [base.locale] : undefined,
        persistLocale: !base,
        componentStringBaseUrls: ["/static/gateways/study/languages"],
    });
    const study = i18n.translate("ui.reuse.study");
    const settings = i18n.translate("gateway.study.language_settings");
    const languagesPayload = await fetchJson(
        "/api/v1/study/registered-languages",
    );
    const registeredLanguages = Array.isArray(languagesPayload?.data)
        ? languagesPayload.data
        : [];
    const languageItems = (
        await Promise.all(
            registeredLanguages.map((language) =>
                buildLanguageItems(language, study),
            ),
        )
    ).flat();
    const items = [
        {
            id: "study-page",
            label: study,
            description: i18n.translate("ui.reuse.pages"),
            url: "/study",
            resultClass: "page",
            searchText: study,
            visible: true,
        },
        ...languageItems,
        {
            id: "study-settings",
            label: [study, settings].join(" / "),
            description: study,
            url: "/study/settings",
            resultClass: "setting",
            searchText: [study, settings].join(" "),
            visible: true,
        },
    ];
    return [
        {
            category: SEARCH_CATEGORY.pages,
            categoryLabel: i18n.translate("ui.reuse.pages"),
            items,
        },
    ];
}

export function collectStudyGatewaySearchGroups(context) {
    const locale = context?.i18n?.locale;
    if (!pendingIndexes.has(locale))
        pendingIndexes.set(
            locale,
            buildSearchResults(context).finally(() =>
                pendingIndexes.delete(locale),
            ),
        );
    return pendingIndexes.get(locale);
}

export function registerSearchIndexing() {
    return registerSearchIndex("study", collectStudyGatewaySearchGroups, {
        componentId: componentSearchId,
    });
}
