import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");

test("search URL normalizes the singular user result filter", () => {
    const source =
        readFileSync(
            resolve(ROOT, "src/ui/reuse/search-util/matching.js"),
            "utf8",
        ) +
        readFileSync(
            resolve(ROOT, "src/ui/reuse/search-util/visibility.js"),
            "utf8",
        );
    assert.match(
        source,
        /const resolvedTypeFilter = normalizeResultType\(rawTypeFilter\)/,
    );
    assert.match(source, /normalizedType === "user" \? SEARCH_CATEGORY\.users/);
});

test("search result types filter local and grouped API categories", () => {
    const popupSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/popup.js"),
        "utf8",
    );
    const matchingSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/matching.js"),
        "utf8",
    );
    assert.match(matchingSource, /filterSearchGroupsForType/);
    assert.match(
        popupSource,
        /filterSearchGroupsForType\(\s*matchedLocalGroups,\s*typeFilter/,
    );
    assert.match(
        popupSource,
        /filterSearchGroupsForType\(\s*filterVisibleSearchGroups/,
    );
});

test("two-character searches replace pending text for loading and errors", () => {
    const popupSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/popup.js"),
        "utf8",
    );
    const resultsSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/results.js"),
        "utf8",
    );
    assert.match(popupSource, /renderSearchStatus/);
    assert.match(popupSource, /requestController\.abort\(\)/);
    assert.match(popupSource, /apiFailed = true/);
    assert.match(resultsSource, /export function renderSearchStatus/);
});

test("search controls use theme-aware close icons", () => {
    const popupSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/popup.js"),
        "utf8",
    );
    const styleSource = readFileSync(
        resolve(ROOT, "src/ui/styles/reuse/search-bar.css"),
        "utf8",
    );
    assert.match(popupSource, /search-popup-close-icon/);
    assert.match(popupSource, /search-popup-clear-icon/);
    assert.doesNotMatch(popupSource, /closeButton\.textContent = "×"/);
    assert.match(styleSource, /close-light\.svg/);
    assert.match(styleSource, /close-dark\.svg/);
    assert.match(styleSource, /::-webkit-search-cancel-button/);
    assert.match(styleSource, /\.search-popup-clear\s*\{[^}]*opacity: 0\.48/s);
    assert.match(
        styleSource,
        /\.search-popup-clear-icon\s*\{[^}]*height: 0\.72rem;[^}]*width: 0\.72rem;/s,
    );
});

test("multi-select search results keep the checkbox beside their content", () => {
    const styleSource = readFileSync(
        resolve(ROOT, "src/ui/styles/reuse/search-bar.css"),
        "utf8",
    );
    assert.match(
        styleSource,
        /\.search-popup-result--selectable\s*\{[^}]*flex-direction: row;/s,
    );
});

test("search popup checked indicator stays centered in selectable rows", () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/styles/reuse/choice-checkbox.css"),
        "utf8",
    );
    assert.match(source, /transform: translate\(-50%, -58%\) rotate\(45deg\);/);
});

test("global search modules result points to the module marketplace", () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/layouts/dashboard-layout.js"),
        "utf8",
    );
    assert.match(source, /id: "page-modules"/);
    assert.match(source, /url: "\/administration\/modules"/);
    assert.match(source, /ui\.reuse\.administration[\s\S]*ui\.reuse\.modules/);
});

test("global search exposes registered categories and match controls", () => {
    const source =
        readFileSync(
            resolve(ROOT, "src/ui/reuse/search-util/matching.js"),
            "utf8",
        ) +
        readFileSync(
            resolve(ROOT, "src/ui/reuse/search-util/visibility.js"),
            "utf8",
        );
    const popupSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/popup.js"),
        "utf8",
    );
    const apiResultsSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/api-results.js"),
        "utf8",
    );
    const stateSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/state.js"),
        "utf8",
    );
    const resultsSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/results.js"),
        "utf8",
    );
    const capabilitySource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/capability.js"),
        "utf8",
    );
    assert.match(
        capabilitySource,
        /export const search = ensureSearchCapability\(\)/,
    );
    assert.match(popupSource, /export function registerSearchAvenue/);
    assert.match(popupSource, /export function registerSearchCategory/);
    assert.match(popupSource, /export function registerSearchIndex/);
    assert.match(popupSource, /registerSearchCategory\("visible-page"/);
    assert.match(popupSource, /stageId: "visible-indexes"/);
    assert.match(source, /import \{ uiCtx \} from "\.\.\/ui-ctx\.js"/);
    assert.match(source, /uiCtx\.runFlow\("search"/);
    assert.match(source, /providerContext/);
    assert.match(capabilitySource, /stageContext\?\.input\?\.query/);
    assert.match(capabilitySource, /avenuesByComponent/);
    assert.match(popupSource, /search\.runStage\(stageContext\)/);
    assert.match(source, /REGISTERED_SEARCH_CATEGORY_HOOKS/);
    assert.match(source, /data-search-exclude/);
    assert.match(source, /collectBrowserPreferenceSearchGroups/);
    assert.match(source, /collectStructuredPreferenceItems/);
    assert.match(source, /shouldIndexBrowserPreferenceKey/);
    assert.match(stateSource, /MIN_SEARCH_QUERY_LENGTH = 2/);
    assert.match(source, /mergeSearchGroups/);
    assert.match(apiResultsSource, /filterNavigableGroups/);
    assert.match(source, /filterVisibleSearchGroups/);
    assert.match(source, /isSearchResultVisibleToUser/);
    assert.match(source, /isInternalSearchUrlAccessible/);
    assert.match(apiResultsSource, /hasSelectableTarget/);
    assert.match(source, /normalizeResultClass/);
    assert.match(resultsSource, /dataset\.searchResultClass/);
    assert.match(apiResultsSource, /filterApiFlatMatches/);
    assert.match(resultsSource, /renderResultCategorySummary/);
    assert.match(resultsSource, /filterGroupsBySelectedCategories/);
    assert.match(source, /normalizeSearchUrlKey/);
    assert.match(source, /SEARCH_CATEGORY_RANKS/);
    assert.match(source, /\[SEARCH_CATEGORY\.pages, 0\]/);
    assert.match(source, /\[SEARCH_CATEGORY\.documents, 90\]/);
    assert.match(source, /\[SEARCH_CATEGORY\.changelogs, 100\]/);
    assert.match(source, /category === SEARCH_CATEGORY\.pages \? ""/);
    assert.match(source, /currentSearchPageUrl/);
    assert.match(source, /currentSearchPageLabel/);
    assert.match(source, /window\.location\.pathname === "\/whiteboard"/);
    assert.match(resultsSource, /__selectedSearchCategories/);
    assert.match(popupSource, /search-popup-result-categories/);
    assert.match(popupSource, /search-popup-close btn-cancel/);
    assert.match(popupSource, /lockSearchPopupScroll/);
    assert.match(popupSource, /unlockSearchPopupScroll/);
    assert.match(popupSource, /search-popup-overlay--closing/);
    assert.ok(popupSource.includes("ui.layout.search.close"));
    assert.match(source, /collectVisibleNavigationSearchGroups/);
    assert.match(source, /collectGlobalDocumentsSearchGroups/);
    assert.match(source, /collectGlobalSettingsSearchGroups/);
    assert.match(popupSource, /registerSearchAvenue/);
    assert.match(popupSource, /registerSearchIndex\("global-docs"/);
    assert.match(popupSource, /registerSearchIndex\("global-settings"/);
    assert.match(
        popupSource,
        /registerSearchCategory\(\s*["\']visible-navigation["\']/,
    );
    assert.match(
        popupSource,
        /const isMultiSelect = Boolean\(multiSelectState\)/,
    );
    assert.match(source, /data-message-id/);
    assert.match(source, /data-chat-id/);
    assert.match(source, /data-search-description/);
    assert.match(source, /data-search-result-class/);
    assert.ok(popupSource.includes("ui.layout.search.whole_word"));
    assert.ok(popupSource.includes("ui.layout.search.regex"));
    assert.ok(popupSource.includes("ui.layout.search.case_sensitive"));
    assert.ok(popupSource.includes("ui.layout.search.on_page"));
    assert.match(popupSource, /searchOptions\.onThisPage/);
    assert.match(popupSource, /renderPageFindHighlights/);
    assert.match(popupSource, /search-popup-page-find-counter/);
    assert.match(popupSource, /movePageFindMatch/);
    assert.match(popupSource, /search-popup-overlay--finder/);
    assert.match(source, /wholeWord=1/);
    assert.match(source, /regex=1/);
    assert.match(source, /caseSensitive=1/);
    assert.match(
        source,
        /item\.searchText \? \[\["searchText", item\.searchText\]\]/,
    );
    assert.match(source, /matchSnippet/);
    assert.match(source, /highlightedLabel/);
    assert.match(resultsSource, /selectSearchResult/);
    assert.match(source, /item\.handle/);
});

test("search index helpers centralize HTML text and data attributes", () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/indexing.js"),
        "utf8",
    );
    assert.match(source, /export function htmlToSearchText/);
    assert.match(source, /export function htmlToSearchEntries/);
    assert.match(source, /export function htmlToSearchSegments/);
    assert.match(source, /export function createUserContentSearchItem/);
    assert.match(source, /export function renderSearchDataAttributes/);
});

test("search popup displays result categories below parameters", () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/styles/reuse/search-bar.css"),
        "utf8",
    );
    const popupSource = readFileSync(
        resolve(ROOT, "src/ui/styles/popup.css"),
        "utf8",
    );
    assert.match(source, /\.search-popup-result-categories/);
    assert.match(source, /\.search-popup-close/);
    assert.match(source, /\.search-popup-overlay--closing/);
    assert.match(source, /transition: opacity 0\.14s ease/);
    assert.match(source, /\.search-popup-input-wrap \.search-popup-close/);
    assert.doesNotMatch(
        source,
        /\.search-popup-close\s*\{[^}]*position: absolute/,
    );
    assert.match(popupSource, /transition: opacity 0\.14s ease/);
    assert.match(source, /\.search-popup-result-category-pill/);
    assert.match(source, /\.search-popup-result-category-pill--active/);
    assert.match(
        source,
        /\.search-popup-result:hover,\n\.search-popup-result:focus-visible/,
    );
    assert.match(source, /data-theme="dark"\] \.search-popup-result:hover/);
    assert.match(source, /#bbf7d0/);
    assert.match(source, /\.search-popup-overlay--finder/);
    assert.match(source, /\.search-popup-page-find-controls/);
    assert.match(source, /\.search-page-find-highlight--current/);
    assert.match(
        source,
        /scrollbar-color: var\(--scrollbar-thumb\) var\(--scrollbar-track\)/,
    );
    assert.match(source, /::-webkit-scrollbar-thumb/);
});

test("settings search exposes archive action by name and description", () => {
    const source = ["index.js", "search-index.js"]
        .map((fileName) =>
            readFileSync(
                resolve(ROOT, `src/ui/app/settings/${fileName}`),
                "utf8",
            ),
        )
        .join("\n");
    assert.match(
        source,
        /"data-search-category-label": i18n\.translate\("ui\.reuse\.operations"\)/,
    );
    assert.match(source, /renderAccountOperationButton/);
    assert.match(source, /ui\.app\.settings\.danger_archive/);
    assert.match(source, /ui\.app\.settings\.danger_deactivate/);
    assert.match(source, /ui\.app\.settings\.danger_delete/);
    assert.match(source, /data-search-description/);
    assert.match(source, /ui\.app\.settings\.danger_archive_warning/);
    assert.match(source, /registerSearchIndex/);
    assert.match(source, /collectSettingsSearchGroups/);
    assert.match(source, /stageId: "settings-index"/);
    assert.match(source, /formatPreferenceLabel/);
    assert.match(source, /collectPreferenceSearchItems/);
    assert.match(source, /shouldIndexSettingsPreference/);
    assert.match(source, /message_style/);
    assert.match(source, /collectSettingsElementContentSearchItems/);
    assert.match(source, /dedupeSettingsSearchItems/);
    assert.match(source, /entry\.text\.toLowerCase\(\) !== normalizedLabel/);
    assert.match(source, /htmlToSearchEntries/);
    assert.doesNotMatch(source, /searchText: JSON\.stringify\(loadedPrefs/);
});

test("docs search indexes navigation titles and document contents", () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/app/docs/index.js"),
        "utf8",
    );
    assert.match(source, /registerSearchIndex\(\s*["\']docs["\']/);
    assert.match(source, /createDocumentsSearchProvider/);
    assert.match(source, /loadDocumentsBundleMarkdown/);
    assert.match(source, /resultClass: "page"/);
    assert.match(source, /loadMarkdownDocumentHtml/);
    assert.match(source, /changelogSlugToRoutePath/);
    assert.match(source, /ui\.layout\.footer\.changelogs/);
    assert.match(source, /changelogItems/);
});

test("visible search indexes messages without quick reactions and chat names", () => {
    const messageSource =
        readFileSync(
            resolve(ROOT, "src/adapters/social/messages/ui/message-render.js"),
            "utf8",
        ) +
        readFileSync(
            resolve(
                ROOT,
                "src/adapters/social/messages/ui/reuse/conversation-presentation.js",
            ),
            "utf8",
        );
    const roomSource = readFileSync(
        resolve(ROOT, "src/adapters/social/messages/ui/room-render.js"),
        "utf8",
    );
    assert.match(messageSource, /data-search-text/);
    assert.match(messageSource, /data-search-exclude="true">\$\{pickerRow\}/);
    assert.match(messageSource, /data-search-exclude="true">\$\{activeRow\}/);
    assert.match(roomSource, /data-chat-id/);
    assert.match(
        roomSource,
        /data-search-label="\$\{escapeHtml\(titleSource\)\}"/,
    );
});

test("visible search indexes calendar notifications and posts", () => {
    const calendarSource = readFileSync(
        resolve(ROOT, "src/gateways/calendar/ui/calendar-ui-helpers.js"),
        "utf8",
    );
    const notificationSource =
        readFileSync(
            resolve(ROOT, "src/adapters/notify/internal/ui/navbar-plugin.js"),
            "utf8",
        ) +
        readFileSync(
            resolve(
                ROOT,
                "src/adapters/notify/internal/ui/notification-item.js",
            ),
            "utf8",
        );
    const profileSource = readFileSync(
        resolve(ROOT, "src/adapters/social/profile/ui/profile-render.js"),
        "utf8",
    );
    const profileNavbarSource = readFileSync(
        resolve(ROOT, "src/adapters/social/profile/ui/navbar.js"),
        "utf8",
    );
    const profileSearchSource = readFileSync(
        resolve(ROOT, "src/adapters/social/profile/ui/search/index.js"),
        "utf8",
    );
    const calendarNavbarSource = readFileSync(
        resolve(ROOT, "src/gateways/calendar/ui/navbar.js"),
        "utf8",
    );
    assert.match(
        calendarSource,
        /data-search-category="\$\{EVENTS_CATEGORY\}"/,
    );
    assert.match(calendarSource, /data-search-description/);
    assert.match(
        calendarNavbarSource,
        /registerSearchIndex\(\s*"calendar-events"/,
    );
    assert.match(calendarNavbarSource, /fetchCalendarState/);
    assert.match(calendarNavbarSource, /fetchEvents/);
    assert.match(
        readFileSync(
            resolve(ROOT, "src/gateways/calendar/ui/app/index.js"),
            "utf8",
        ),
        /resultClass: "event"/,
    );
    assert.match(
        readFileSync(
            resolve(ROOT, "src/gateways/calendar/ui/app/index.js"),
            "utf8",
        ),
        /formatDateTime[\s\S]*registerSearchIndex\(\s*["\']calendar-events["\']/,
    );
    assert.match(
        notificationSource,
        /dataset\.searchCategory = NOTIFICATIONS_CATEGORY/,
    );
    assert.match(notificationSource, /registerSearchIndex\(\s*"notifications"/);
    assert.match(
        notificationSource,
        /function collectNotificationSearchGroups/,
    );
    assert.match(profileSource, /data-search-category="\$\{POSTS_CATEGORY\}"/);
    assert.match(profileNavbarSource, /registerSearchIndexing\(\)/);
    assert.match(profileSearchSource, /registerSearchIndex\("global-posts"/);
    assert.match(
        profileSearchSource,
        /\/api\/v1\/social\/posts\?scope=visible/,
    );
    assert.match(profileSearchSource, /createUserContentSearchItem/);
});

test("study content and sub-navigation participate in global search", () => {
    const studySource = readFileSync(
        resolve(ROOT, "src/gateways/study/ui/study.js"),
        "utf8",
    );
    const nestedNavigationSource = readFileSync(
        resolve(ROOT, "src/gateways/study/ui/sub-navigation.js"),
        "utf8",
    );
    const studyNavbarSource = readFileSync(
        resolve(ROOT, "src/gateways/study/ui/navbar.js"),
        "utf8",
    );
    const studySearchSource = readFileSync(
        resolve(ROOT, "src/gateways/study/ui/search/index.js"),
        "utf8",
    );
    assert.match(studySource, /registerSearchIndex\("study-contents"/);
    assert.match(studySource, /collectStudySearchGroups/);
    assert.match(studySource, /resultClass: "page"/);
    assert.match(studySource, /resultClass: "setting"/);
    assert.match(nestedNavigationSource, /data-search-category/);
    assert.match(nestedNavigationSource, /data-search-description/);
    assert.match(studyNavbarSource, /registerSearchIndexing\(\)/);
    assert.match(studySearchSource, /export const componentSearchId = "study"/);
    assert.match(studySearchSource, /registeredLanguages/);
    assert.match(studySearchSource, /registerSearchIndex\("study"/);
    assert.match(studySearchSource, /componentId: componentSearchId/);
});

test("settings search skips paragraph text entries and search results highlight targets", () => {
    const settingsSource = ["index.js", "search-index.js"]
        .map((fileName) =>
            readFileSync(
                resolve(ROOT, `src/ui/app/settings/${fileName}`),
                "utf8",
            ),
        )
        .join("\n");
    const searchIndexSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/indexing.js"),
        "utf8",
    );
    const dashboardSource = readFileSync(
        resolve(ROOT, "src/ui/layouts/dashboard-layout.js"),
        "utf8",
    );
    const styleSource = readFileSync(
        resolve(ROOT, "src/ui/styles/reuse/search-bar.css"),
        "utf8",
    );

    assert.match(
        settingsSource,
        /\["heading", "field", "operation"\]\.includes/,
    );
    assert.doesNotMatch(
        settingsSource,
        /\["heading", "field", "operation", "text"\]/,
    );
    assert.match(searchIndexSource, /export function highlightSearchTarget/);
    assert.match(
        searchIndexSource,
        /scrollIntoView\(\{ block: "center", behavior: "smooth" \}\)/,
    );
    assert.match(dashboardSource, /highlightSearchTarget\(result\)/);
    assert.match(styleSource, /\.search-target-highlight/);
});

test("global search intercepts browser find shortcut", () => {
    const searchSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/search-util/state.js"),
        "utf8",
    );
    assert.match(searchSource, /function bindSearchShortcut/);
    assert.match(searchSource, /event\.preventDefault\(\)/);
    assert.match(
        searchSource,
        /String\(event\.key \?\? ""\)\.toLowerCase\(\) !== "f"/,
    );
    assert.match(searchSource, /focusOpenSearchInput\(\)/);
    assert.match(searchSource, /activeSearchToggleButton\?\.click\(\)/);
});

test("createSearchBar stores shortcut button through search state", async () => {
    const previousDocument = globalThis.document;
    globalThis.document = {
        createElement(tagName) {
            return {
                tagName: String(tagName).toUpperCase(),
                children: [],
                className: "",
                dataset: {},
                innerHTML: "",
                type: "",
                addEventListener() {},
                appendChild(child) {
                    this.children.push(child);
                },
                setAttribute(name, value) {
                    this[name] = value;
                },
            };
        },
        addEventListener() {},
        querySelector() {
            return null;
        },
    };

    try {
        const popupSource = readFileSync(
            resolve(ROOT, "src/ui/reuse/search-util/popup.js"),
            "utf8",
        );
        assert.match(
            popupSource,
            /setActiveSearchToggleButton\(toggleButton\)/,
        );
        assert.doesNotMatch(popupSource, /activeSearchToggleButton\s*=/);

        const { createSearchBar } =
            await import("../popup.js?create-search-bar-state-test");
        const searchBar = createSearchBar({
            i18n: { translate: (key) => key },
            endpoint: "/api/v1/search",
            onSelect() {},
        });
        assert.equal(searchBar.className, "search-bar-wrap");
    } finally {
        globalThis.document = previousDocument;
    }
});

test("profile messages notifications and study indexes are privacy scoped", () => {
    const profileSource =
        readFileSync(
            resolve(ROOT, "src/adapters/social/profile/ui/app.js"),
            "utf8",
        ) +
        readFileSync(
            resolve(ROOT, "src/adapters/social/profile/ui/search-groups.js"),
            "utf8",
        );
    const profileRenderSource = readFileSync(
        resolve(ROOT, "src/adapters/social/profile/ui/profile-render.js"),
        "utf8",
    );
    const messagesSource =
        readFileSync(
            resolve(ROOT, "src/adapters/social/messages/ui/message-render.js"),
            "utf8",
        ) +
        readFileSync(
            resolve(
                ROOT,
                "src/adapters/social/messages/ui/reuse/conversation-presentation.js",
            ),
            "utf8",
        );
    const notificationsSource =
        readFileSync(
            resolve(ROOT, "src/adapters/notify/internal/ui/navbar-plugin.js"),
            "utf8",
        ) +
        readFileSync(
            resolve(
                ROOT,
                "src/adapters/notify/internal/ui/notification-item.js",
            ),
            "utf8",
        );
    const searchSource =
        readFileSync(
            resolve(ROOT, "src/ui/reuse/search-util/matching.js"),
            "utf8",
        ) +
        readFileSync(
            resolve(ROOT, "src/ui/reuse/search-util/visibility.js"),
            "utf8",
        );
    const studySearchSource = readFileSync(
        resolve(ROOT, "src/gateways/study/ui/search/index.js"),
        "utf8",
    );
    const postRoutesSource = readFileSync(
        resolve(ROOT, "src/adapters/social/profile/routes/posts.ts"),
        "utf8",
    );

    assert.match(postRoutesSource, /url\.searchParams\.get\("scope"\)/);
    assert.match(postRoutesSource, /profileStore\.getAllPosts\(\)/);
    assert.match(postRoutesSource, /canViewPost/);
    assert.match(profileSource, /registerSearchIndex\("profile-posts"/);
    assert.match(profileSource, /collectProfilePostSearchGroups/);
    assert.match(
        profileRenderSource,
        /id="post-\$\{escapeHtml\(encodeURIComponent\(post\.id\)\)\}"/,
    );
    assert.match(messagesSource, /registerSearchIndex\("messages"/);
    assert.match(messagesSource, /collectMessageSearchGroups/);
    assert.match(messagesSource, /collectRoomMessageSearchItems/);
    assert.match(
        messagesSource,
        /id="message-\$\{escapeHtml\(encodeURIComponent\(messageRecord\.id\)\)\}"/,
    );
    assert.match(
        notificationsSource,
        /formatRelativeTime\(notification\.createdAt\)/,
    );
    assert.match(notificationsSource, /resultClass: "notification"/);
    assert.match(searchSource, /\.study-subnav a\[href\]/);
    assert.match(searchSource, /category: SEARCH_CATEGORY\.pages/);
    assert.match(studySearchSource, /registeredLanguages/);
    assert.match(studySearchSource, /id: "study-page"/);
});

test("docs changelogs and study subpages are indexed as pages", () => {
    const documentsSource = readFileSync(
        resolve(ROOT, "src/ui/app/docs/index.js"),
        "utf8",
    );
    const studySource = readFileSync(
        resolve(ROOT, "src/gateways/study/ui/study.js"),
        "utf8",
    );
    const styleSource = readFileSync(
        resolve(ROOT, "src/ui/styles/reuse/search-bar.css"),
        "utf8",
    );

    assert.match(documentsSource, /category: SEARCH_CATEGORY\.documents/);
    assert.match(
        documentsSource,
        /categoryLabel: i18n\.translate\("ui\.reuse\.docs"\)/,
    );
    assert.match(documentsSource, /ui\.layout\.footer\.changelogs/);
    assert.match(studySource, /category: SEARCH_CATEGORY\.pages/);
    assert.match(
        studySource,
        /languageName,[\s\S]*label,[\s\S]*\]\.join\(" \/ "\)/,
    );
    assert.match(styleSource, /#86efac/);
    assert.match(
        styleSource,
        /data-theme="dark"\] \.search-page-find-highlight/,
    );
});

test("global pages and messages indexes register from shared surfaces", () => {
    const layoutSource = readFileSync(
        resolve(ROOT, "src/ui/layouts/dashboard-layout.js"),
        "utf8",
    );
    const messagesNavbarSource = readFileSync(
        resolve(ROOT, "src/adapters/social/messages/ui/navbar.js"),
        "utf8",
    );

    assert.match(layoutSource, /category: SEARCH_CATEGORY\.pages/);
    assert.match(layoutSource, /id: "page-profile"/);
    assert.doesNotMatch(
        layoutSource,
        /category: i18n\.translate\("ui\.reuse\.navigation"\)/,
    );
    const messagesIndexSource = readFileSync(
        resolve(ROOT, "src/adapters/social/messages/ui/search/index.js"),
        "utf8",
    );

    assert.match(messagesNavbarSource, /registerSearchIndexing\(\)/);
    assert.match(messagesIndexSource, /export const componentSearchId/);
    assert.match(
        messagesIndexSource,
        /export async function buildSearchResults/,
    );
    assert.match(messagesIndexSource, /export function registerSearchIndexing/);
    assert.match(messagesIndexSource, /registerSearchIndex\("global-messages"/);
    assert.match(messagesIndexSource, /componentId: componentSearchId/);
    assert.doesNotMatch(messagesIndexSource, /createUserContentSearchItem/);
    assert.match(messagesIndexSource, /\/api\/v1\/social\/messages\/rooms/);
    assert.match(messagesIndexSource, /decryptSearchMessage/);
    assert.match(messagesIndexSource, /messageSearchContext/);
    assert.match(messagesIndexSource, /function createChatSearchItem/);
    assert.match(messagesIndexSource, /category: CHATS_CATEGORY/);
    assert.match(messagesIndexSource, /resultClass: "chat"/);
    assert.match(messagesIndexSource, /category: MESSAGES_CATEGORY/);
    assert.match(messagesIndexSource, /resultClass: "message"/);
    assert.match(messagesIndexSource, /isOpaqueRoomLabel/);
    assert.match(messagesIndexSource, /MESSAGE_SEARCH_PAGE_SIZE/);
    assert.match(messagesIndexSource, /params\.set\("before", before\)/);
    assert.match(
        messagesIndexSource,
        /searchText: \[sender, messageRecord\.text\]/,
    );
    assert.doesNotMatch(messagesIndexSource, /createUserContentSearchItem/);
    assert.doesNotMatch(
        messagesIndexSource,
        /content: \[messageRecord\.text, query\]/,
    );
    assert.match(messagesIndexSource, /error\?\.name !== "OperationError"/);
    assert.doesNotMatch(
        messagesIndexSource,
        /searchText: \[sender, context, messageRecord\.text\]/,
    );
});
