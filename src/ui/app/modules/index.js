import { bindCapability } from "../../reuse/capabilities.js";

import { guides } from "./guides.js";
import { formatModuleTag } from "./filters.js";
import {
    prepareInstalledCatalog,
    prepareDiscoveredCatalog,
} from "./catalog.js";
import { applyDocumentTitle, createI18n } from "../../reuse/i18n.js";
import { createPageComposer } from "../../reuse/page-composer/index.js";
import {
    getFloatingSlot,
    restoreWindowScrollPosition,
} from "../../reuse/page-composer/dom-position.js";
import { escapeHtml } from "../../reuse/escape-html.js";
import { openPopup } from "../../reuse/popup.js";
import { showToast } from "../../reuse/toast.js";
import { renderMarkdown } from "../../reuse/markdown-renderer.js";
import { beginButtonLoading } from "../../reuse/button-loading.js";
import { beginPageLoading, mountWhenDirect } from "../../reuse/page-entry.js";
import { replaceMountScope } from "../../reuse/mount-scope.js";
import { openHamburgerMenu } from "../../reuse/hamburger-menu.js";
import { uiCtx } from "../../reuse/ui-ctx.js";
import {
    initializeScreenshotCarousels,
    revealLoadedModulePictures,
    updateScreenshotCarousel,
} from "./carousel.js";
import {
    installModule,
    loadAvailableModules,
    loadMarketplaceState,
    saveModuleReleaseChannel,
    setModuleEnabled,
    uninstallModule,
    deleteModuleConfig,
} from "./api.js";
import {
    activateModule,
    dispatchLifecycleRefresh,
    mountConfigurationLinks,
    enableModuleWithIntegrityCheck,
    modulePreferenceLabels,
} from "./activation.js";
import {
    applyModuleFilterSelection,
    createModuleFilters,
    filterModules,
    renderModuleFilters,
} from "./filters.js";
import {
    compareVersions,
    detailModuleUuid,
    formatVersion,
    hasModuleUpdate,
    moduleChangeDirection,
    resolveModuleRepositoryUrl,
    resolveLocalizedReadme,
    resolveSelectedBranch,
} from "./presentation.js";
import { openModulePreferences } from "./preferences.js";
import { confirmModuleUninstall } from "./uninstall.js";
import { openMarketplaceSettings } from "./source-settings.js";
import { resolveModuleAssetUrl } from "./assets.js";
import {
    confirmModuleDependencies,
    dependencyMessage,
    resolveInstallDependencies,
    resolveModuleDependencyErrorMessage,
} from "./dependencies.js";
import { releaseChannels, selectReleaseChannel } from "./release-channels.js";
import {
    createModulesPagePolling,
    createSerializedOperationQueue,
    reportMarketplaceSourceFailures,
} from "./polling.js";
import {
    renderAvailableVersion as renderVersion,
    createSelectedBranchResolver,
    renderRepositoryLink as renderRepository,
    renderRestartWarning as renderRestart,
} from "./detail-rendering.js";

const log = bindCapability("ui:log");

let i18n;
let composer;
let pageRoot;
let modules = [];
let sources = [];
let marketplaceEtag;
let marketplaceSourceRevision;
const filters = createModuleFilters();
let selectedModule = null;
let reviewedDependencies = new Map();
let discoverySequence = 0;
let marketplaceRefreshPending = false;
let refreshScreenshotCarousels = () => {};
let pageMountController = null;
const selectedBranches = new Map();
const pendingModuleActions = new Map();
const pendingDependencyChecks = new Set();
const screenshotIndexes = new Map();
const selectedBranch = createSelectedBranchResolver(
    selectedBranches,
    resolveSelectedBranch,
);
const MODULE_ICON_FALLBACK_URL = "/assets/reuse/module-icon-unknown.svg";
const PRIVATE_SOURCE_FAILURE_KEYS = new Set([
    "private_repository_access_failed",
    "private_repository_contents_access_failed",
]);

export const isMarketplaceRefreshPending = () => marketplaceRefreshPending;

const queueModuleLifecycleAction = createSerializedOperationQueue();

const reportSourceFailures = (failures) =>
    reportMarketplaceSourceFailures({
        failures,
        privateFailureKeys: PRIVATE_SOURCE_FAILURE_KEYS,
        i18n,
        showToast,
    });

const startMarketplacePolling = createModulesPagePolling({
    isRefreshPending: () =>
        uiCtx.capabilities.get("offline:state")?.isOffline() === true ||
        marketplaceRefreshPending ||
        pendingModuleActions.size > 0 ||
        pendingDependencyChecks.size > 0,
    loadKnownModules: (signal) => loadKnownModules(false, signal),
    discoverSources: (signal) => discoverConfiguredSources(false, signal),
    log: (...args) => uiCtx.capabilities.get("ui:log")?.(...args),
    translate: (key) => i18n.t(key),
});

function renderAvailableVersion(module) {
    return renderVersion({
        module,
        selectedBranch,
        releaseChannels,
        compareVersions,
        formatVersion,
        escapeHtml,
    });
}

function renderPresentationError(module) {
    if (!module.presentationError) return "";
    const key =
        module.presentationError === "missing_translation"
            ? "ui.app.modules.presentation_translation_missing"
            : "ui.app.modules.presentation_unavailable";
    return `<p>${escapeHtml(i18n.t(key))}</p>`;
}

function renderCard(module) {
    const presentation = module.localizedPresentation ?? module;
    const avatarUrl = resolveModuleAssetUrl(module.assets?.icon);
    const avatar = avatarUrl
        ? `<img class="module-store-avatar module-picture" src="${escapeHtml(avatarUrl)}" data-resource-id="${escapeHtml(module.uuid)}" data-resource-fallback="${MODULE_ICON_FALLBACK_URL}" alt="" loading="lazy" width="64" height="64">`
        : `<img class="module-store-avatar module-picture" src="${MODULE_ICON_FALLBACK_URL}" alt="" loading="lazy" width="64" height="64">`;
    return `<article class="module-store-card" data-tutorial-module="${escapeHtml(module.id)}" data-module-uuid="${module.uuid}" tabindex="0">
      ${avatar}
      <div class="module-store-card-copy">
        <div class="module-store-card-heading"><h3>${escapeHtml(module.presentationError ? (module.id ?? module.uuid) : presentation.name)}${renderRestartWarning(module)}</h3>${module.recommended ? `<span class="state-pill pill-active">${escapeHtml(i18n.t("ui.app.modules.recommended"))}</span>` : ""}</div>
        ${module.presentationError ? renderPresentationError(module) : `<p>${escapeHtml(presentation.summary ?? presentation.description ?? "")}</p>`}
        <span class="module-store-publisher">${escapeHtml(module.publisher ?? "")} · ${escapeHtml(formatVersion(module.installed ? (module.installedVersion ?? module.version) : module.version))}</span>
        ${renderAvailableVersion(module)}
      </div>
      <div class="module-store-card-actions">${renderLifecycleActions(module)}</div>
    </article>`;
}

function renderRepositoryLink(module) {
    return renderRepository({
        module,
        resolveUrl: resolveModuleRepositoryUrl,
        escapeHtml,
    });
}

function renderRestartWarning(module) {
    return renderRestart({ module, i18n, escapeHtml });
}

function renderLifecycleActions(module) {
    if (module.restartRequired) {
        return `<button type="button" class="btn-neutral" disabled>${escapeHtml(i18n.t("ui.app.modules.restart_required"))}</button>`;
    }
    if (!module.installed && !module.status) {
        return renderLifecycleButton(module, "install", "confirm");
    }
    const pendingAction = pendingModuleActions.get(module.uuid);
    const installedLabel =
        pendingAction === "change-channel"
            ? i18n.t("ui.app.modules.changing_release_channel")
            : pendingAction === "force-update"
              ? i18n.t("ui.app.modules.installing")
              : i18n.t("ui.reuse.installed");
    const installedPending = ["change-channel", "force-update"].includes(
        pendingAction,
    );
    const installedState = `<button type="button" class="btn-neutral${installedPending ? " button-loading" : ""}" disabled${installedPending ? ' aria-busy="true"' : ""}>${escapeHtml(installedLabel)}</button>`;
    if (module.status === "enabled") {
        return `${installedState}${hasModuleUpdate(module, selectedBranch(module)) ? renderLifecycleButton(module, "update", "confirm") : ""}${renderLifecycleButton(module, "disable", "cancel")}`;
    }
    return `${installedState}${hasModuleUpdate(module, selectedBranch(module)) ? renderLifecycleButton(module, "update", "confirm") : ""}${renderLifecycleButton(module, "enable", "confirm")}${renderLifecycleButton(module, "uninstall", "cancel")}`;
}

function renderLifecycleButton(module, action, consequence) {
    const pendingAction = pendingModuleActions.get(module.uuid);
    const isPending = pendingAction === action;
    const isBlocked = Boolean(pendingAction);
    const updateDirection =
        action === "update"
            ? moduleChangeDirection(module, selectedBranch(module))
            : action;
    const pendingLabelKey =
        {
            enable: "ui.app.modules.enabling",
            disable: "ui.app.modules.disabling",
            uninstall: "ui.app.modules.uninstalling",
            upgrade: "ui.app.modules.upgrading",
            downgrade: "ui.app.modules.downgrading",
        }[updateDirection] ?? "ui.app.modules.installing";
    const labelKey = isPending
        ? pendingLabelKey
        : `ui.${["upgrade", "downgrade"].includes(updateDirection) ? "app.modules" : "reuse"}.${updateDirection}`;
    const hint = ["enable", "install"].includes(action)
        ? dependencyMessage(module, modules, i18n)
        : "";
    return `<button type="button"${hint ? ` title="${escapeHtml(hint)}"` : ""} class="btn-${consequence}${isPending ? " button-loading" : ""}" data-module-${action}="${escapeHtml(module.uuid)}"${isBlocked ? " disabled" : ""}${isPending ? ' aria-busy="true"' : ""}>${escapeHtml(i18n.t(labelKey))}</button>`;
}

function renderModuleDetails(module) {
    const presentation = module.localizedPresentation ?? module;
    const bannerUrl = resolveModuleAssetUrl(module.assets?.banner);
    const screenshotUrls = (module.assets?.screenshots ?? [])
        .map(resolveModuleAssetUrl)
        .filter(Boolean);
    const screenshots = screenshotUrls
        .map(
            (url, index) =>
                `<img class="module-detail-screenshot module-picture" data-screenshot-index="${index}" src="${escapeHtml(url)}" alt="" loading="lazy">`,
        )
        .join("");
    const screenshotCarousel = screenshots
        ? `<div class="module-detail-screenshots" data-screenshot-carousel="${escapeHtml(module.uuid)}"><button type="button" class="btn-neutral module-screenshot-control is-previous" data-screenshot-step="-1" aria-label="${escapeHtml(i18n.t("ui.reuse.previous"))}"><span class="module-icon module-icon-back" aria-hidden="true"></span></button><div class="module-screenshot-stage">${screenshots}</div><button type="button" class="btn-neutral module-screenshot-control is-next" data-screenshot-step="1" aria-label="${escapeHtml(i18n.t("ui.reuse.next"))}"><span class="module-icon module-icon-back module-icon-next" aria-hidden="true"></span></button></div>`
        : "";
    const media = (module.assets?.media ?? [])
        .map((entry) => {
            const url = escapeHtml(resolveModuleAssetUrl(entry.url));
            return entry.contentType?.startsWith("video/")
                ? `<video class="module-detail-media-item" controls preload="metadata"><source src="${url}" type="${escapeHtml(entry.contentType)}"></video>`
                : `<img class="module-detail-media-item module-picture" src="${url}" alt="" loading="lazy">`;
        })
        .join("");
    const metadata = [
        ...(module.localizedPresentation?.categories ?? []),
        ...(module.localizedPresentation?.tags ?? []),
    ]
        .filter(Boolean)
        .map((value) => `<span>${escapeHtml(value)}</span>`)
        .join("");
    const branchSelector =
        !module.installed && module.branches?.length
            ? `<label class="module-detail-branch"><span>${escapeHtml(i18n.t("ui.app.modules.release_channel"))}</span><select data-module-branch="${escapeHtml(module.uuid)}"><optgroup label="${escapeHtml(i18n.t("ui.app.modules.branches"))}">${module.branches.map((branch) => `<option value="${escapeHtml(branch.name)}"${branch.name === selectedBranch(module) ? " selected" : ""}>${escapeHtml(branch.name)}${branch.name === module.defaultBranch ? ` (${escapeHtml(i18n.t("ui.app.modules.default_branch"))})` : ""}</option>`).join("")}</optgroup>${module.releases?.length ? `<optgroup label="${escapeHtml(i18n.t("ui.app.modules.releases"))}">${module.releases.map((release) => `<option value="${escapeHtml(release.name)}"${release.name === selectedBranch(module) ? " selected" : ""}>${escapeHtml(release.name)}</option>`).join("")}</optgroup>` : ""}</select></label>`
            : "";
    const license = module.license
        ? `<p class="module-detail-license"><strong>${escapeHtml(i18n.t("ui.reuse.license"))}:</strong> ${escapeHtml(module.license)}</p>`
        : "";
    const displayedChannel = selectedBranch(module);
    const displayedVersion = module.installed
        ? (module.installedVersion ?? module.version)
        : (releaseChannels(module).find(
              (channel) => channel.name === displayedChannel,
          )?.version ?? module.version);
    const release = `<div class="module-detail-release"><p><strong>${escapeHtml(i18n.t("ui.app.modules.release_channel"))}:</strong> ${escapeHtml(displayedChannel ?? "")}${displayedVersion ? `, ${escapeHtml(formatVersion(displayedVersion))}` : ""}${renderRestartWarning(module)}</p>${renderAvailableVersion(module)}</div>`;
    const advanced =
        module.installed && !module.restartRequired
            ? `<button type="button" class="btn-neutral module-icon-button module-detail-advanced" data-module-menu="${escapeHtml(module.uuid)}" aria-label="${escapeHtml(i18n.t("ui.app.modules.advanced_options"))}"${pendingModuleActions.has(module.uuid) ? " disabled" : ""}>☰</button>`
            : "";
    const settings =
        module.installed && module.ui?.preferences?.length
            ? `<button type="button" class="btn-neutral module-icon-button module-detail-settings" data-module-preferences="${escapeHtml(module.uuid)}" title="${escapeHtml(i18n.t("ui.reuse.settings"))}" aria-label="${escapeHtml(i18n.t("ui.reuse.settings"))}"><span class="module-icon module-icon-settings" aria-hidden="true"></span></button>`
            : "";
    const headerActions =
        advanced || settings
            ? `<div class="module-detail-header-actions">${advanced}${settings}</div>`
            : "";
    return `<article class="module-detail" data-tutorial-module="${escapeHtml(module.id)}">${bannerUrl ? `<img class="module-detail-banner module-picture" src="${escapeHtml(bannerUrl)}" data-resource-id="${escapeHtml(module.uuid)}" data-resource-fallback-text="${escapeHtml(i18n.t("ui.reuse.image_unavailable"))}" data-resource-fallback-class="module-detail-banner module-image-unavailable" alt="">` : `<div class="module-detail-banner module-image-unavailable">${escapeHtml(i18n.t("ui.reuse.image_unavailable"))}</div>`}<header class="module-detail-header"><div><h2>${escapeHtml(module.presentationError ? (module.id ?? module.uuid) : presentation.name)}</h2>${renderRepositoryLink(module)}${module.presentationError ? renderPresentationError(module) : `<p>${escapeHtml(presentation.summary ?? "")}</p>`}<p class="module-detail-provider"><strong>${escapeHtml(module.publisher ?? "")}</strong></p>${release}${license}<div class="module-detail-metadata">${metadata}</div><div class="module-configuration-links"></div>${branchSelector}</div>${headerActions}</header>${media ? `<div class="module-detail-media" aria-label="${escapeHtml(i18n.t("ui.app.modules.media"))}">${media}</div>` : ""}${screenshotCarousel}<div class="module-detail-readme">${renderMarkdown(resolveLocalizedReadme(module, i18n.locale))}</div></article>`;
}

function renderDetailActions(module) {
    return `<button type="button" class="btn-neutral module-icon-button module-detail-back" data-module-back title="${escapeHtml(i18n.t("ui.reuse.back"))}" aria-label="${escapeHtml(i18n.t("ui.reuse.back"))}"><span class="module-icon module-icon-back" aria-hidden="true"></span></button>${renderLifecycleActions(module)}`;
}

const formatTag = (tag) => formatModuleTag(tag, modules, i18n);

function renderSidebar(categories) {
    return renderModuleFilters(categories, filters, {
        i18n,
        escapeHtml,
        formatTag,
    });
}

function renderStore() {
    const refreshPending = isMarketplaceRefreshPending();
    const refreshButtonClass = `btn-neutral module-icon-button${refreshPending ? " button-loading module-icon-button-loading" : ""}`;
    const refreshIcon = refreshPending
        ? ""
        : '<span class="module-icon module-icon-refresh" aria-hidden="true"></span>';
    const refreshBusyAttributes = refreshPending
        ? " disabled" + ' aria-busy="true"'
        : "";
    return `<section class="module-store-results">
        ${selectedModule ? renderModuleDetails(selectedModule) : `<div class="module-store-toolbar"><h2>${escapeHtml(i18n.t("ui.reuse.modules"))}</h2><div class="module-store-toolbar-actions"><button id="module-source-refresh" class="${refreshButtonClass}" type="button" title="${escapeHtml(i18n.t("ui.reuse.refresh"))}" aria-label="${escapeHtml(i18n.t("ui.reuse.refresh"))}"${refreshBusyAttributes}>${refreshIcon}</button><button id="module-marketplace-settings" class="btn-neutral module-icon-button" type="button" title="${escapeHtml(i18n.t("ui.reuse.settings"))}" aria-label="${escapeHtml(i18n.t("ui.reuse.settings"))}"><span class="module-icon module-icon-settings" aria-hidden="true"></span></button></div></div><div class="module-store-grid">${filterModules(modules, filters).map(renderCard).join("") || `<p>${escapeHtml(i18n.t("ui.app.modules.empty"))}</p>`}</div>`}
      </section>`;
}

async function ensureModuleDependenciesReady(module) {
    const dependencySelection = await confirmModuleDependencies(
        module,
        modules,
        i18n,
        installAndEnableDependency,
        reviewedDependencies,
    );
    if (!dependencySelection) return false;
    for (const dependency of resolveInstallDependencies(
        module,
        modules,
        dependencySelection.soft,
    )) {
        if (!(await installAndEnableDependency(dependency))) return false;
    }
    return true;
}

async function runLifecycleAction(
    module,
    action,
    { dependenciesReady = false, signal = pageMountController?.signal } = {},
) {
    if (module.restartRequired) return false;
    if (
        ["install", "enable"].includes(action) &&
        !dependenciesReady &&
        !(await ensureModuleDependenciesReady(module))
    ) {
        return false;
    }
    if (signal?.aborted) return false;
    // Dependency prompts can outlive the snapshot they opened with.
    module = modules.find((entry) => entry.uuid === module.uuid) ?? module;
    if (action === "enable") {
        const result = await activateModule(module, i18n, signal);
        if (!result) return false;
    }
    if (
        ["install", "update", "force-update", "change-channel"].includes(action)
    ) {
        let branch = selectedBranch(module);
        if (action === "change-channel") {
            const releaseChannel = await selectReleaseChannel(
                module,
                selectedBranch(module),
                i18n,
            );
            if (!releaseChannel) return false;
            if (releaseChannel === module.installedBranch) return false;
            branch = releaseChannel;
        }
        const restoreEnabledState =
            ["update", "force-update", "change-channel"].includes(action) &&
            module.status === "enabled";
        const changeDirection = moduleChangeDirection(module, branch);
        if (module.installed && changeDirection === "downgrade") {
            const result = await openPopup({
                title: i18n.t("ui.app.modules.downgrade_title"),
                body: escapeHtml(i18n.t("ui.app.modules.downgrade_warning")),
                variant: "warning",
                actions: [
                    {
                        id: "confirm",
                        label: i18n.t("ui.app.modules.downgrade"),
                        variant: "cancel",
                    },
                    {
                        id: "cancel",
                        label: i18n.t("ui.reuse.cancel"),
                        variant: "neutral",
                    },
                ],
            });
            if (result !== "confirm") return false;
        }
        if (restoreEnabledState) {
            await setModuleEnabled(module.id, false, {
                preserveEnabledState: true,
            });
        }
        try {
            const installedManifest = await installModule(
                module,
                branch,
                restoreEnabledState,
            );
            module.version = installedManifest.version;
            module.restartRequired = installedManifest.restartRequired;
        } finally {
            if (restoreEnabledState && !module.restartRequired) {
                const enabled = await enableModuleWithIntegrityCheck(
                    module.id,
                    i18n,
                );
                if (enabled) module.status = "enabled";
            }
        }
        module.installed = true;
        if (module.restartRequired || !restoreEnabledState) {
            module.status = "disabled";
        }
        module.installedBranch = branch;
        module.installedCommit = [
            ...(module.branches ?? []),
            ...(module.releases ?? []),
        ].find((entry) => entry.name === branch)?.commit;
        module.installedVersion = module.version;
        module.updateAvailable = false;
        selectedBranches.set(module.uuid, branch);
        if (action === "update" && changeDirection !== "none") {
            action = changeDirection;
        }
    }
    if (action === "disable") {
        await setModuleEnabled(module.id, false);
    }
    if (action === "enable" || action === "disable") {
        module.status = action === "enable" ? "enabled" : "disabled";
    }
    if (action === "uninstall") {
        const options = await confirmModuleUninstall(i18n);
        if (!options) return false;
        await uninstallModule(module.uuid, options);
        await deleteModuleConfig(module.id);
        module.installed = false;
        delete module.status;
    }
    if (!signal?.aborted) {
        discoverySequence++;
        modules = modules.map((entry) =>
            entry.uuid === module.uuid ? module : entry,
        );
        selectedModule =
            selectedModule?.uuid === module.uuid ? module : selectedModule;
        refreshMarketplace();
    }
    dispatchLifecycleRefresh(module, action);
    showToast(i18n.t(`ui.app.modules.${action}_complete`), {
        variant: "success",
    });
    if (module.restartRequired) {
        showToast(i18n.t("ui.app.modules.restart_required"), {
            variant: "warning",
        });
    }
    void loadKnownModules(false, signal).catch((error) =>
        reportMarketplaceLoadFailure(error, signal),
    );
    return true;
}

async function installAndEnableDependency(dependency) {
    if (!dependency.installed) {
        const installed = await runLifecycleAction(dependency, "install");
        if (!installed) return false;
    }
    if (dependency.status === "enabled") return true;
    return runLifecycleAction(dependency, "enable");
}

function refreshMarketplace() {
    const scrollPosition = {
        left: window.scrollX,
        top: window.scrollY,
    };
    const modulesWithLabels = modules.filter(
        (module) => !module.presentationError,
    );
    const availableCategories = new Set(
        modulesWithLabels.flatMap((module) => module.tags ?? []),
    );
    for (const category of filters.categories)
        if (!availableCategories.has(category))
            filters.categories.delete(category);

    composer?.refreshElements(["module-store"]);
    if (selectedModule?.status === "enabled")
        void mountConfigurationLinks(
            pageRoot,
            selectedModule,
            i18n,
            pageMountController?.signal,
        );
    const sidebar = pageRoot?.querySelector("[data-module-sidebar]");
    if (sidebar) {
        const categories = [
            ...new Set(
                filterModules(modules, {
                    ...filters,
                    categories: new Set(),
                })
                    .filter((module) => !module.presentationError)
                    .flatMap((module) => module.tags ?? []),
            ),
        ].sort((left, right) => left.localeCompare(right));
        sidebar.outerHTML = renderSidebar(categories);
    }
    refreshDetailActions();
    revealLoadedModulePictures(pageRoot);
    refreshScreenshotCarousels();
    restoreWindowScrollPosition(scrollPosition.left, scrollPosition.top);
}

function refreshDetailActions() {
    const actions = getFloatingSlot(pageRoot, "module-actions");
    if (actions) {
        actions.innerHTML = selectedModule
            ? renderDetailActions(selectedModule)
            : "";
        actions.hidden = !selectedModule;
    }
}

async function loadKnownModules(
    restoreDetailRoute = false,
    signal = pageMountController?.signal,
) {
    if (signal?.aborted) return;
    const sequence = ++discoverySequence;
    const selectedModuleUuid = restoreDetailRoute
        ? detailModuleUuid()
        : selectedModule?.uuid;
    const snapshot = await loadMarketplaceState(marketplaceEtag, { signal });
    if (sequence !== discoverySequence || signal?.aborted) return;
    if (!snapshot) return { sourceRevision: marketplaceSourceRevision };
    const { sources: loadedSources, installed, cached } = snapshot;
    const sourceRevision = JSON.stringify(loadedSources);
    const prepared = await prepareInstalledCatalog(cached, installed, i18n, {
        signal,
    });
    if (sequence !== discoverySequence || signal?.aborted) return;
    sources = loadedSources;
    marketplaceEtag = snapshot.etag;
    marketplaceSourceRevision = sourceRevision;
    modules = prepared;
    selectedModule = selectedModuleUuid
        ? (modules.find(
              (module) =>
                  module.uuid === selectedModuleUuid &&
                  module.template !== true,
          ) ?? null)
        : null;
    refreshMarketplace();
    return { sourceRevision };
}

function reportMarketplaceLoadFailure(error, signal) {
    if (
        signal?.aborted &&
        (error === signal.reason || error?.name === "AbortError")
    )
        return;
    void log("error", "module_marketplace_load_failed", {
        component: "module-marketplace",
        operation: "loadMarketplace",
        error,
    });
    if (!signal?.aborted)
        showToast(i18n.t("ui.reuse.load_failed"), { variant: "error" });
}

async function discoverConfiguredSources(
    forceRefresh = false,
    signal = pageMountController?.signal,
) {
    const sequence = ++discoverySequence;
    const selectedModuleUuid = selectedModule?.uuid;
    const { modules: discovered, sourceFailures } = await loadAvailableModules(
        sources.map((source) => source.uuid),
        forceRefresh,
        { signal },
    );
    if (sequence !== discoverySequence || signal?.aborted) return;
    reportSourceFailures(sourceFailures);
    const prepared = await prepareDiscoveredCatalog(modules, discovered, i18n, {
        signal,
    });
    if (sequence !== discoverySequence || signal?.aborted) return;
    modules = prepared;
    selectedModule = selectedModuleUuid
        ? (modules.find((module) => module.uuid === selectedModuleUuid) ?? null)
        : null;
    refreshMarketplace();
}

async function refreshMarketplaceData(signal) {
    // Repair the source cache before reading presentation data that may be broken.
    discoverySequence++;
    const { sourceFailures } = await loadAvailableModules(undefined, true, {
        signal,
    });
    if (signal.aborted) return;
    reportSourceFailures(sourceFailures);
    marketplaceEtag = undefined;
    await loadKnownModules(false, signal);
    return sourceFailures.length === 0;
}

function bindInteractions(root, signal) {
    root.addEventListener(
        "load",
        (event) => {
            if (event.target.matches?.(".module-picture")) {
                event.target.classList.add("is-loaded");
            }
        },
        { capture: true, signal },
    );
    root.addEventListener(
        "change",
        async (event) => {
            const selector = event.target.closest("[data-module-branch]");
            if (!selector) return;
            try {
                await saveModuleReleaseChannel(
                    selector.dataset.moduleBranch,
                    selector.value,
                );
                selectedBranches.set(
                    selector.dataset.moduleBranch,
                    selector.value,
                );
                refreshMarketplace();
            } catch (error) {
                showToast(error.message, { variant: "error" });
            }
        },
        { signal },
    );
    root.addEventListener(
        "keydown",
        (event) => {
            if (!["Enter", " "].includes(event.key)) return;
            const card = event.target.closest(".module-store-card");
            if (!card || event.target.closest("a, button")) return;
            event.preventDefault();
            card.click();
        },
        { signal },
    );
    root.addEventListener(
        "click",
        async (event) => {
            if (event.target.closest("a")) return;
            const target =
                event.target.closest("button") ??
                event.target.closest(".module-store-card");
            if (!target) return;
            if (target.dataset.screenshotStep) {
                updateScreenshotCarousel(
                    target.closest("[data-screenshot-carousel]"),
                    screenshotIndexes,
                    Number(target.dataset.screenshotStep),
                );
                return;
            }
            if (applyModuleFilterSelection(filters, target.dataset)) {
                selectedModule = null;
                await uiCtx.capabilities.get("ui:navigate")?.(
                    "/administration/modules",
                );
                return;
            }
            if (target.id === "module-marketplace-settings") {
                sources = await openMarketplaceSettings(i18n, "settings", {
                    signal,
                });
                if (signal.aborted) return;
                return;
            }
            if (target.id === "module-source-refresh") {
                if (isMarketplaceRefreshPending()) return;
                marketplaceRefreshPending = true;
                refreshMarketplace();
                try {
                    const refreshed = await refreshMarketplaceData(signal);
                    if (refreshed && !signal.aborted)
                        showToast(i18n.t("ui.app.modules.refresh_complete"), {
                            variant: "success",
                        });
                } catch (error) {
                    reportMarketplaceLoadFailure(error, signal);
                } finally {
                    marketplaceRefreshPending = false;
                    refreshMarketplace();
                }
                return;
            }
            if (target.hasAttribute("data-module-back")) {
                selectedModule = null;
                await uiCtx.capabilities.get("ui:navigate")?.(
                    "/administration/modules",
                );
                return;
            }
            if (target.dataset.modulePreferences) {
                const module = modules.find(
                    (entry) => entry.uuid === target.dataset.modulePreferences,
                );
                if (module) {
                    const settingsSignal = uiCtx.capabilities
                        .get("ui:moduleTutorialTargets")
                        ?.settingsSignal(module.id);
                    const wasDisabled = module.status !== "enabled";
                    if (wasDisabled) {
                        const enabled = await enableModuleWithIntegrityCheck(
                            module.id,
                            i18n,
                        );
                        if (!enabled) return;
                    }
                    let didSave;
                    try {
                        didSave = await openModulePreferences(
                            module,
                            modulePreferenceLabels(i18n),
                            { signal: settingsSignal },
                        );
                    } finally {
                        if (wasDisabled && !didSave) {
                            await setModuleEnabled(module.id, false);
                        }
                    }
                    if (didSave) {
                        module.status = "enabled";
                        if (wasDisabled)
                            dispatchLifecycleRefresh(module, "enable");
                        refreshMarketplace();
                        showToast(i18n.t("ui.app.modules.preferences_saved"), {
                            variant: "success",
                        });
                    }
                }
                return;
            }
            let action = [
                "install",
                "update",
                "force-update",
                "change-channel",
                "enable",
                "disable",
                "uninstall",
            ].find((name) => target.hasAttribute(`data-module-${name}`));
            const moduleUuid = target.dataset.moduleMenu
                ? target.dataset.moduleMenu
                : action
                  ? target.getAttribute(`data-module-${action}`)
                  : target.dataset.moduleUuid;
            const module = modules.find((entry) => entry.uuid === moduleUuid);
            if (target.dataset.moduleMenu && module) {
                const items = [
                    {
                        id: "force-update",
                        label: i18n.t("ui.app.modules.force_update"),
                        variant: "danger",
                    },
                    ...(releaseChannels(module).length
                        ? [
                              {
                                  id: "change-channel",
                                  label: i18n.t(
                                      "ui.app.modules.change_release_channel",
                                  ),
                              },
                          ]
                        : []),
                ];
                action = await openHamburgerMenu(target, { items });
                if (!action) return;
            }
            if (action && module) {
                if (
                    pendingModuleActions.has(module.uuid) ||
                    pendingDependencyChecks.has(module.uuid)
                )
                    return;
                let dependenciesReady = false;
                if (["install", "enable"].includes(action)) {
                    pendingDependencyChecks.add(module.uuid);
                    try {
                        dependenciesReady =
                            await ensureModuleDependenciesReady(module);
                    } finally {
                        pendingDependencyChecks.delete(module.uuid);
                    }
                    if (!dependenciesReady) return;
                }
                discoverySequence += 1;
                pendingModuleActions.set(module.uuid, action);
                const finishLoading = target.dataset.moduleMenu
                    ? null
                    : beginButtonLoading(target);
                refreshDetailActions();
                try {
                    const completed = await queueModuleLifecycleAction(() =>
                        runLifecycleAction(module, action, {
                            dependenciesReady,
                            signal,
                        }),
                    );
                    if (completed === false && action === "install") {
                        showToast(i18n.t("ui.app.modules.install_cancelled"), {
                            variant: "info",
                        });
                    }
                } catch (error) {
                    void log("error", "module_lifecycle_action_failed", {
                        action,
                        moduleId: module.id,
                        moduleUuid: module.uuid,
                        code: error.code,
                        status: error.status,
                        conflict: error.conflict,
                        error,
                    });
                    const dependencyMessage =
                        resolveModuleDependencyErrorMessage(error, i18n);
                    showToast(
                        dependencyMessage ??
                            (error.code === "github_connection_timeout"
                                ? i18n.t(
                                      "ui.app.modules.github_timeout_warning",
                                  )
                                : error.code === "module_install_timeout"
                                  ? i18n.t("ui.app.modules.install_timeout")
                                  : error.code === "module_validation_failed"
                                    ? i18n.t("ui.app.modules.validation_failed")
                                    : error.message),
                        { variant: "error" },
                    );
                } finally {
                    pendingModuleActions.delete(module.uuid);
                    finishLoading?.();
                    if (!signal.aborted) refreshDetailActions();
                }
                return;
            }
            if (target.classList.contains("module-store-card")) {
                await uiCtx.capabilities.get("ui:navigate")?.(
                    `/administration/modules/${encodeURIComponent(module.uuid)}`,
                );
                return;
            }
        },
        { signal, capture: true },
    );
}

function elements() {
    return [
        {
            id: "module-store",
            label: i18n.t("ui.reuse.modules"),
            pinned: true,
            gridSize: {
                default: [12, 8],
                min: [6, 5],
                max: "full",
            },
            render: renderStore,
        },
    ];
}

export async function mount(root, { signal } = {}) {
    if (globalThis.__spaRouter && !signal) return;
    pageMountController = replaceMountScope(pageMountController, signal);
    const mountSignal = pageMountController.signal;
    selectedModule = null;
    reviewedDependencies = new Map();
    marketplaceEtag = undefined;
    marketplaceSourceRevision = undefined;
    const finishPageLoading = beginPageLoading();
    try {
        pageRoot = root;
        i18n = await createI18n({
            componentStringBaseUrls: ["/static/app/modules/languages"],
        });
        applyDocumentTitle(i18n, "ui.page.title.modules");
        composer = createPageComposer(root, {
            tutorials: guides,
            allowCustomization: false,
            subPageNavigation: true,
            preferenceKey: "administration-modules-layout",
            i18n,
            pageContext: {
                title: i18n.t("ui.reuse.modules"),
                subtitle: i18n.t("ui.app.modules.subtitle"),
            },
            elements: elements(),
            toolbar: [
                {
                    id: "module-navigation",
                    label: i18n.t("ui.reuse.navigation"),
                    render: () => renderSidebar([]),
                },
            ],
            floatingMenu: [
                {
                    id: "module-actions",
                    label: i18n.t("ui.reuse.actions"),
                    render: () => "",
                },
            ],
            signal: mountSignal,
        });
        await composer.init();
        bindInteractions(root, mountSignal);
        refreshScreenshotCarousels = initializeScreenshotCarousels(
            root,
            mountSignal,
            screenshotIndexes,
        );
        void loadKnownModules(true, mountSignal).catch((error) =>
            reportMarketplaceLoadFailure(error, mountSignal),
        );
        startMarketplacePolling(mountSignal);
    } finally {
        finishPageLoading();
    }
}

await mountWhenDirect(mount);
