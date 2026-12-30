import { loadTemplate } from "../../reuse/template-loader.js";
import { bindCapability } from "../../reuse/capabilities.js";

import { guides, settingsSignal } from "./guides.js";
import { createStoreView } from "./store-view.js";
import {
    prepareInstalledCatalog,
    reconcileLifecycle,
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
    loadModuleTasks,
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
    categoryCounts,
    moduleCategories,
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
    resolveModuleLifecycleErrorMessage,
} from "./dependencies.js";
import { releaseChannels, selectReleaseChannel } from "./release-channels.js";
import {
    createModulesPagePolling,
    startTaskPolling,
    reportMarketplaceSourceFailures,
} from "./polling.js";
import {
    renderAvailableVersion as renderVersion,
    renderActions,
    renderState,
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
let serverTasks = [];
let storeView;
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

function pendingFor(uuid) {
    return (
        serverTasks.find(
            (task) =>
                task.moduleUuid === uuid &&
                ["queued", "running"].includes(task.status),
        ) ?? pendingModuleActions.get(uuid)
    );
}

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
        marketplaceRefreshPending,
    loadKnownModules: (signal) => loadKnownModules(false, signal),
    discoverSources: (signal) => discoverConfiguredSources(false, signal),
    log: (...args) => uiCtx.capabilities.get("ui:log")?.(...args),
    translate: (key) => i18n.translate(key),
});

function renderAvailableVersion(module) {
    return (
        renderState(
            module,
            i18n,
            selectedBranch,
            hasModuleUpdate,
            moduleChangeDirection,
            escapeHtml,
        ) +
        renderVersion({
            module,
            selectedBranch,
            releaseChannels,
            compareVersions,
            formatVersion,
            escapeHtml,
        })
    );
}

function renderPresentationError(module) {
    if (!module.presentationError) return "";
    const key =
        module.presentationError === "missing_translation"
            ? "ui.app.modules.presentation_translation_missing"
            : "ui.app.modules.presentation_unavailable";
    return `<p>${escapeHtml(i18n.translate(key))}</p>`;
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
        <div class="module-store-card-heading"><h3>${escapeHtml(module.presentationError ? (module.id ?? module.uuid) : presentation.name)}${renderRestartWarning(module)}</h3>${module.recommended ? `<span class="state-pill pill-active">${escapeHtml(i18n.translate("ui.app.modules.recommended"))}</span>` : ""}</div>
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
    return renderActions(module, {
        pendingAction: pendingFor(module.uuid)?.action,
        i18n,
        escapeHtml,
        selectedBranch,
        hasModuleUpdate,
        moduleChangeDirection,
        dependencyHint: () => dependencyMessage(module, modules, i18n),
    });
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
        ? `<div class="module-detail-screenshots" data-screenshot-carousel="${escapeHtml(module.uuid)}"><button type="button" class="btn-neutral module-screenshot-control is-previous" data-screenshot-step="-1" aria-label="${escapeHtml(i18n.translate("ui.reuse.previous"))}"><span class="module-icon module-icon-back" aria-hidden="true"></span></button><div class="module-screenshot-stage">${screenshots}</div><button type="button" class="btn-neutral module-screenshot-control is-next" data-screenshot-step="1" aria-label="${escapeHtml(i18n.translate("ui.reuse.next"))}"><span class="module-icon module-icon-back module-icon-next" aria-hidden="true"></span></button></div>`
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
        ...moduleCategories(module).values(),
        ...(module.localizedPresentation?.tags ?? []),
    ]
        .filter(Boolean)
        .map((value) => `<span>${escapeHtml(value)}</span>`)
        .join("");
    const branchSelector =
        !module.installed && module.branches?.length
            ? `<label class="module-detail-branch"><span>${escapeHtml(i18n.translate("ui.app.modules.release_channel"))}</span><select data-module-branch="${escapeHtml(module.uuid)}"${pendingFor(module.uuid) ? " disabled" : ""}><optgroup label="${escapeHtml(i18n.translate("ui.app.modules.branches"))}">${module.branches.map((branch) => `<option value="${escapeHtml(branch.name)}"${branch.name === selectedBranch(module) ? " selected" : ""}>${escapeHtml(branch.name)}${branch.name === module.defaultBranch ? ` (${escapeHtml(i18n.translate("ui.app.modules.default_branch"))})` : ""}</option>`).join("")}</optgroup>${module.releases?.length ? `<optgroup label="${escapeHtml(i18n.translate("ui.app.modules.releases"))}">${module.releases.map((release) => `<option value="${escapeHtml(release.name)}"${release.name === selectedBranch(module) ? " selected" : ""}>${escapeHtml(release.name)}</option>`).join("")}</optgroup>` : ""}</select></label>`
            : "";
    const license = module.license
        ? `<p class="module-detail-license"><strong>${escapeHtml(i18n.translate("ui.reuse.license"))}:</strong> ${escapeHtml(module.license)}</p>`
        : "";
    const displayedChannel = selectedBranch(module);
    const displayedVersion = module.installed
        ? (module.installedVersion ?? module.version)
        : (releaseChannels(module).find(
              (channel) => channel.name === displayedChannel,
          )?.version ?? module.version);
    const release = `<div class="module-detail-release"><p><strong>${escapeHtml(i18n.translate("ui.app.modules.release_channel"))}:</strong> ${escapeHtml(displayedChannel ?? "")}${displayedVersion ? `, ${escapeHtml(formatVersion(displayedVersion))}` : ""}${renderRestartWarning(module)}</p>${renderAvailableVersion(module)}</div>`;
    const advanced =
        module.installed && !module.restartRequired
            ? `<button type="button" class="btn-neutral module-icon-button module-detail-advanced" data-module-menu="${escapeHtml(module.uuid)}" aria-label="${escapeHtml(i18n.translate("ui.app.modules.advanced_options"))}"${pendingFor(module.uuid) ? " disabled" : ""}>☰</button>`
            : "";
    const settings =
        module.installed && module.ui?.preferences?.length
            ? `<button type="button" class="btn-neutral module-icon-button module-detail-settings" data-module-preferences="${escapeHtml(module.uuid)}"${pendingFor(module.uuid) || module.restartRequired ? " disabled" : ""} title="${escapeHtml(i18n.translate("ui.reuse.settings"))}" aria-label="${escapeHtml(i18n.translate("ui.reuse.settings"))}"><span class="module-icon module-icon-settings" aria-hidden="true"></span></button>`
            : "";
    const headerActions =
        advanced || settings
            ? `<div class="module-detail-header-actions">${advanced}${settings}</div>`
            : "";
    return `<article class="module-detail" data-tutorial-module="${escapeHtml(module.id)}">${bannerUrl ? `<img class="module-detail-banner module-picture" src="${escapeHtml(bannerUrl)}" data-resource-id="${escapeHtml(module.uuid)}" data-resource-fallback-text="${escapeHtml(i18n.translate("ui.reuse.image_unavailable"))}" data-resource-fallback-class="module-detail-banner module-image-unavailable" alt="">` : `<div class="module-detail-banner module-image-unavailable">${escapeHtml(i18n.translate("ui.reuse.image_unavailable"))}</div>`}<header class="module-detail-header"><div><h2>${escapeHtml(module.presentationError ? (module.id ?? module.uuid) : presentation.name)}</h2>${renderRepositoryLink(module)}${module.presentationError ? renderPresentationError(module) : `<p>${escapeHtml(presentation.summary ?? "")}</p>`}<p class="module-detail-provider"><strong>${escapeHtml(module.publisher ?? "")}</strong></p>${release}${license}<div class="module-detail-metadata">${metadata}</div><div class="module-configuration-links"></div>${branchSelector}</div>${headerActions}</header>${media ? `<div class="module-detail-media" aria-label="${escapeHtml(i18n.translate("ui.app.modules.media"))}">${media}</div>` : ""}${screenshotCarousel}<div class="module-detail-readme">${renderMarkdown(resolveLocalizedReadme(module, i18n.locale))}</div></article>`;
}

function renderDetailActions(module) {
    return `<button type="button" class="btn-neutral module-icon-button module-detail-back" data-module-back title="${escapeHtml(i18n.translate("ui.reuse.back"))}" aria-label="${escapeHtml(i18n.translate("ui.reuse.back"))}"><span class="module-icon module-icon-back" aria-hidden="true"></span></button>${renderLifecycleActions(module)}`;
}

function renderSidebar(categories) {
    return renderModuleFilters(categories, filters, {
        i18n,
        escapeHtml,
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
    const history = storeView.render(
        serverTasks,
        pendingModuleActions,
        modules,
    );
    return `<section class="module-store-results">
        ${selectedModule ? renderModuleDetails(selectedModule) : `<div class="module-store-toolbar"><h2>${escapeHtml(i18n.translate("ui.reuse.modules"))}</h2><div class="module-store-toolbar-actions"><button id="module-source-refresh" class="${refreshButtonClass}" type="button" title="${escapeHtml(i18n.translate("ui.reuse.refresh"))}" aria-label="${escapeHtml(i18n.translate("ui.reuse.refresh"))}"${refreshBusyAttributes}>${refreshIcon}</button><button id="module-marketplace-settings" class="btn-neutral module-icon-button" type="button" title="${escapeHtml(i18n.translate("ui.reuse.settings"))}" aria-label="${escapeHtml(i18n.translate("ui.reuse.settings"))}"><span class="module-icon module-icon-settings" aria-hidden="true"></span></button></div></div><div class="module-store-grid">${filterModules(modules, filters).map(renderCard).join("") || `<p>${escapeHtml(i18n.translate("ui.app.modules.empty"))}</p>`}</div>`}
      ${history}</section>`;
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
    signal = pageMountController?.signal,
) {
    if (module.restartRequired) return false;
    if (pendingFor(module.uuid)) return false;
    const direction =
        action === "update"
            ? moduleChangeDirection(module, selectedBranch(module))
            : action;
    pendingModuleActions.set(module.uuid, {
        moduleUuid: module.uuid,
        moduleId: module.id,
        action: direction === "none" ? action : direction,
        status: "queued",
    });
    refreshMarketplace();
    try {
        if (
            ["install", "enable"].includes(action) &&
            !(await ensureModuleDependenciesReady(module))
        )
            return false;
        return await submitLifecycleAction(module, action, signal);
    } finally {
        pendingModuleActions.delete(module.uuid);
        const activeSignal = pageMountController?.signal;
        void loadKnownModules(false, activeSignal).catch((error) =>
            reportMarketplaceLoadFailure(error, activeSignal),
        );
        if (!pageMountController?.signal.aborted) refreshMarketplace();
    }
}

async function submitLifecycleAction(module, action, signal) {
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
                title: i18n.translate("ui.app.modules.downgrade_title"),
                body: escapeHtml(
                    i18n.translate("ui.app.modules.downgrade_warning"),
                ),
                variant: "warning",
                actions: [
                    {
                        id: "confirm",
                        label: i18n.translate("ui.app.modules.downgrade"),
                        variant: "cancel",
                    },
                    {
                        id: "cancel",
                        label: i18n.translate("ui.reuse.cancel"),
                        variant: "neutral",
                    },
                ],
            });
            if (result !== "confirm") return false;
        }
        if (signal?.aborted) return false;
        const installedManifest = await installModule(
            module,
            branch,
            restoreEnabledState,
            action === "update" && changeDirection !== "none"
                ? changeDirection
                : action,
        );
        module.version = installedManifest.version;
        module.restartRequired = installedManifest.restartRequired;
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
        if (!options || signal?.aborted) return false;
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
    showToast(i18n.translate(`ui.app.modules.${action}_complete`), {
        variant: "success",
    });
    if (module.restartRequired) {
        showToast(i18n.translate("ui.app.modules.restart_required"), {
            variant: "warning",
        });
    }

    return true;
}

async function installAndEnableDependency(dependency) {
    if (!dependency.installed) {
        const installed = await runLifecycleAction(dependency, "install");
        if (!installed) return false;
        // The shared poll can still show the install that just finished.
        if (pendingFor(dependency.uuid)) {
            const signal = pageMountController.signal;
            const tasks = await loadModuleTasks(signal);
            if (signal.aborted) return false;
            serverTasks = tasks;
        }
    }
    if (dependency.status === "enabled") return true;
    return runLifecycleAction(dependency, "enable");
}

function refreshMarketplace() {
    const scrollPosition = {
        left: window.scrollX,
        top: window.scrollY,
    };
    const categories = categoryCounts(modules, filters, i18n);
    storeView?.refresh(() => composer?.refreshElements(["module-store"]));
    if (selectedModule?.status === "enabled")
        void mountConfigurationLinks(
            pageRoot,
            selectedModule,
            i18n,
            pageMountController?.signal,
        );
    const sidebar = pageRoot?.querySelector("[data-module-sidebar]");
    if (sidebar) sidebar.outerHTML = renderSidebar(categories);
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
    if (marketplaceSourceRevision)
        reconcileLifecycle(modules, installed, dispatchLifecycleRefresh);
    serverTasks = snapshot.tasks ?? [];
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
        showToast(i18n.translate("ui.reuse.load_failed"), { variant: "error" });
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
        { signal, automatic: true },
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
                    signal: settingsSignal(target, signal),
                    modules,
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
                        showToast(
                            i18n.translate("ui.app.modules.refresh_complete"),
                            {
                                variant: "success",
                            },
                        );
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
                        showToast(
                            i18n.translate("ui.app.modules.preferences_saved"),
                            {
                                variant: "success",
                            },
                        );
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
                        label: i18n.translate("ui.app.modules.force_update"),
                        variant: "danger",
                    },
                    ...(releaseChannels(module).length
                        ? [
                              {
                                  id: "change-channel",
                                  label: i18n.translate(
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
                if (pendingFor(module.uuid)) return;
                try {
                    const completed = await runLifecycleAction(
                        module,
                        action,
                        signal,
                    );
                    if (completed === false && action === "install") {
                        showToast(
                            i18n.translate("ui.app.modules.install_cancelled"),
                            {
                                variant: "info",
                            },
                        );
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
                    showToast(
                        resolveModuleLifecycleErrorMessage(error, i18n) ??
                            error.message,
                        { variant: "error" },
                    );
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
            label: i18n.translate("ui.reuse.modules"),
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
    serverTasks = [];
    reviewedDependencies = new Map();
    marketplaceEtag = undefined;
    marketplaceSourceRevision = undefined;
    const finishPageLoading = beginPageLoading();
    try {
        pageRoot = root;
        const [translations, activityTemplate] = await Promise.all([
            createI18n({
                componentStringBaseUrls: ["/static/app/modules/languages"],
            }),
            loadTemplate("modules/activity"),
        ]);
        if (mountSignal.aborted) return;
        i18n = translations;
        storeView = createStoreView(root, i18n, mountSignal, activityTemplate);
        applyDocumentTitle(i18n, "ui.page.title.modules");
        composer = createPageComposer(root, {
            tutorials: guides,
            allowCustomization: false,
            subPageNavigation: true,
            preferenceKey: "administration-modules-layout",
            i18n,
            pageContext: {
                title: i18n.translate("ui.reuse.modules"),
                subtitle: i18n.translate("ui.app.modules.subtitle"),
            },
            elements: elements(),
            toolbar: [
                {
                    id: "module-navigation",
                    label: i18n.translate("ui.reuse.navigation"),
                    render: () => renderSidebar([]),
                },
            ],
            floatingMenu: [
                {
                    id: "module-actions",
                    label: i18n.translate("ui.reuse.actions"),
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
        startTaskPolling(
            mountSignal,
            loadModuleTasks,
            () =>
                uiCtx.capabilities.get("offline:state")?.isOffline() === true ||
                !marketplaceSourceRevision,
            async (tasks) => {
                if (JSON.stringify(tasks) === JSON.stringify(serverTasks))
                    return;
                serverTasks = tasks;
                refreshMarketplace();
                if (!marketplaceRefreshPending)
                    await loadKnownModules(false, mountSignal);
            },
            (error) =>
                log("error", "module_tasks_poll_failed", {
                    component: "module-marketplace",
                    operation: "loadTasks",
                    error,
                }),
        );
        startMarketplacePolling(mountSignal);
    } finally {
        finishPageLoading();
    }
}

await mountWhenDirect(mount);
