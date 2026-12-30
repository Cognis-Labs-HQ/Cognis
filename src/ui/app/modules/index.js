import { bindCapability } from "../../reuse/capabilities.js";
import { beginButtonLoading } from "../../reuse/button-loading.js";
import { loadTemplate } from "../../reuse/template-loader.js";
import { mountConfigurationLinks } from "./activation.js";
import {
    captureModuleAuthority,
    captureModuleOwner,
    moduleActivationReady,
    modulePendingAction,
    moduleLifecycleUnsettled,
    reconcileObservedModuleStates,
    dispatchModuleLifecycleRefresh as dispatchLifecycleRefresh,
    runModuleLifecycleAction,
    reportModuleStateReadFailure,
    reportModuleActionFailure,
} from "./lifecycle.js";

import { guides, settingsSignal } from "./guides.js";
import {
    createStoreView,
    storeElements,
    pendingModuleTask,
} from "./store-view.js";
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
    loadAvailableModules,
    loadMarketplaceState,
    loadModuleTasks,
    saveModuleReleaseChannel,
} from "./api.js";
import {
    applyModuleFilterSelection,
    createModuleFilters,
    categoryCounts,
    moduleCategories,
    filterModules,
    renderModuleFilters,
} from "./filters.js";
import {
    hasModuleUpdate,
    moduleChangeDirection,
    compareVersions,
    detailModuleUuid,
    formatVersion,
    resolveModuleRepositoryUrl,
    resolveLocalizedReadme,
    resolveSelectedBranch,
} from "./presentation.js";
import { openMarketplaceSettings } from "./source-settings.js";
import { resolveModuleAssetUrl } from "./assets.js";
import {
    confirmModuleDependencies,
    moduleActionNeedsDependencies,
    dependencyMessage,
    resolveInstallDependencies,
} from "./dependencies.js";
import { releaseChannels } from "./release-channels.js";
import {
    createSerializedOperationQueue,
    createModulesPagePolling,
    startTaskPolling,
    reportMarketplaceSourceFailures,
} from "./polling.js";
import {
    renderAvailableVersion as renderVersion,
    renderState,
    renderLifecycleActions as renderModuleLifecycleActions,
    createSelectedBranchResolver,
    renderRepositoryLink as renderRepository,
    renderRestartWarning as renderRestart,
} from "./detail-rendering.js";

const log = bindCapability("ui:log");
const queueModuleLifecycleAction = createSerializedOperationQueue();
let i18n;
let composer;
let pageRoot;
let reviewedDependencies = new Map();
let modules = [];
let sources = [];
let marketplaceEtag;
let marketplaceSourceRevision;
const filters = createModuleFilters();
let selectedModule = null;
let discoverySequence = 0;
let marketplaceRefreshPending = false;
let refreshScreenshotCarousels = () => {};
let pageMountController = null;
const selectedBranches = new Map();
const pendingModuleActions = new Map();
let serverTasks = [];
let storeView;
const pendingActionOwners = new Map();
const pendingDependencyChecks = new Set();
const uncertainModuleActions = new Map();
let pageAuthority = () => false;
const screenshotIndexes = new Map();
const selectedBranch = createSelectedBranchResolver(
    selectedBranches,
    resolveSelectedBranch,
);
const MODULE_ICON_FALLBACK_URL = "/assets/reuse/module-icon-unknown.svg";
export const isMarketplaceRefreshPending = () => marketplaceRefreshPending;

const pendingFor = (uuid) =>
    pendingModuleTask(uuid, serverTasks, pendingModuleActions);

const reportSourceFailures = (failures) =>
    reportMarketplaceSourceFailures({
        failures,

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
    return renderModuleLifecycleActions({
        hint: dependencyMessage(module, modules, i18n),
        module,
        i18n,
        pendingAction:
            pendingFor(module.uuid)?.action ?? modulePendingAction(module),
        uncertain: uncertainModuleActions.get(module.uuid)?.current(),
        uncertaintyKind: uncertainModuleActions.get(module.uuid)
            ?.uncertaintyKind,
        selectedBranch,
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
            ? `<button type="button" class="btn-neutral module-icon-button module-detail-advanced" data-module-menu="${escapeHtml(module.uuid)}" aria-label="${escapeHtml(i18n.translate("ui.app.modules.advanced_options"))}"${pendingFor(module.uuid) || moduleLifecycleUnsettled(module) ? " disabled" : ""}>☰</button>`
            : "";
    const settings =
        module.installed && module.ui?.preferences?.length
            ? `<button type="button" class="btn-neutral module-icon-button module-detail-settings" data-module-preferences="${escapeHtml(module.uuid)}" title="${escapeHtml(i18n.translate("ui.reuse.settings"))}" aria-label="${escapeHtml(i18n.translate("ui.reuse.settings"))}"${pendingFor(module.uuid) || moduleLifecycleUnsettled(module) ? " disabled" : ""}><span class="module-icon module-icon-settings" aria-hidden="true"></span></button>`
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

async function ensureModuleDependenciesReady(module, owner, selection) {
    const dependencySelection =
        selection ??
        (await confirmModuleDependencies(
            module,
            modules,
            i18n,
            (dependency) => installAndEnableDependency(dependency, owner),
            reviewedDependencies,
        ));
    if (!dependencySelection) return false;
    for (const dependency of resolveInstallDependencies(
        module,
        modules,
        dependencySelection.soft,
    )) {
        if (!moduleActivationReady(dependency, owner)) return false;
        if (!dependency.installed) {
            const installed = await runLifecycleAction(dependency, "install", {
                owner,
            });
            if (!installed) return false;
        }
        if (dependency.status !== "enabled") {
            const enabled = await runLifecycleAction(dependency, "enable", {
                owner,
            });
            if (!enabled) return false;
        }
    }
    return dependencySelection;
}

async function runLifecycleAction(
    module,
    action,
    { dependencySelection, owner = lifecycleOwner(), settingsSignal } = {},
) {
    if (module.restartRequired || !owner.current()) return false;
    discoverySequence++;
    if (moduleActionNeedsDependencies(module, action)) {
        dependencySelection = await ensureModuleDependenciesReady(
            module,
            owner,
            dependencySelection,
        );
        if (!dependencySelection) return false;
    }
    // Complete activation feedback before navigation releases the marketplace.
    let configurationTarget;
    const result = await runModuleLifecycleAction(module, action, owner, {
        onConfigure(target) {
            configurationTarget = target;
        },
        settingsSignal,
        branch: selectedBranch(module),
        onBranchSelected: (branch) => selectedBranches.set(module.uuid, branch),
        beforeEnable() {
            for (const dependency of resolveInstallDependencies(
                module,
                modules,
                dependencySelection?.soft ?? [],
            )) {
                if (
                    !moduleActivationReady(dependency, owner) ||
                    !dependency.installed ||
                    dependency.status !== "enabled"
                )
                    throw Object.assign(
                        new Error("module_dependency_disabled"),
                        {
                            code: "module_dependency_disabled",
                        },
                    );
            }
        },
    });
    const { outcome } = result;
    if (["cancelled", "obsolete"].includes(outcome)) return false;
    if (outcome === "unknown") {
        uncertainModuleActions.set(module.uuid, {
            current: owner.current,
            expectedStatus: result.expectedStatus,
            uncertaintyKind: result.uncertaintyKind,
        });
        if (owner.visible()) {
            refreshMarketplace();
            showToast(
                owner.i18n.translate(
                    result.uncertaintyKind === "installation"
                        ? "ui.app.modules.installation_unknown"
                        : "ui.app.modules.outcome_unknown",
                ),
                {
                    variant: "warning",
                },
            );
        }
        return false;
    }
    action = result.action ?? action;
    if (result.status) module.status = result.status;
    if (!owner.current()) return false;
    uncertainModuleActions.delete(module.uuid);
    const replacement = modules.find(
        (candidate) => candidate.uuid === module.uuid,
    );
    if (replacement && result.status) replacement.status = result.status;
    dispatchLifecycleRefresh(
        module,
        outcome === "reconciled"
            ? result.status === "enabled"
                ? "enable"
                : "disable"
            : action,
        outcome === "reconciled" ? "observed-state" : "acknowledged-response",
    );
    if (owner.visible()) {
        selectedModule =
            selectedModule?.uuid === module.uuid ? module : selectedModule;
        refreshMarketplace();
        showToast(
            owner.i18n.translate(
                outcome === "reconciled"
                    ? "ui.app.modules.state_reconciled"
                    : action === "configure"
                      ? "ui.app.modules.preferences_saved"
                      : `ui.app.modules.${action}_complete`,
            ),
            { variant: outcome === "reconciled" ? "info" : "success" },
        );
        if (module.restartRequired) {
            showToast(owner.i18n.translate("ui.app.modules.restart_required"), {
                variant: "warning",
            });
        }
        if (outcome === "confirmed" && configurationTarget && owner.visible()) {
            try {
                await uiCtx.capabilities.get("ui:navigate")?.(
                    configurationTarget,
                );
            } catch (error) {
                if (owner.visible()) {
                    uiCtx.capabilities.get("ui:log")?.(
                        "warn",
                        "module_activation_guidance_unavailable",
                        {
                            moduleId: module.id,
                            name: error?.name,
                        },
                    );
                    showToast(
                        owner.i18n.translate(
                            "ui.app.modules.guidance_unavailable",
                        ),
                        {
                            variant: "warning",
                        },
                    );
                }
            }
        }
        if (owner.visible()) void refreshAfterLifecycle(owner);
    }
    // An observed state does not acknowledge activation or required setup.
    return outcome === "confirmed";
}

async function installAndEnableDependency(dependency, owner) {
    if (!moduleActivationReady(dependency, owner)) return false;
    if (!dependency.installed) {
        const installed = await runLifecycleAction(dependency, "install", {
            owner,
        });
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
    return runLifecycleAction(dependency, "enable", { owner });
}

const lifecycleOwner = (signal = pageMountController?.signal) =>
    captureModuleOwner({
        signal,
        i18n,
        currentSignal: () => pageMountController?.signal,
    });

function refreshAfterLifecycle(owner) {
    return loadKnownModules(false, owner.signal).catch((error) =>
        reportModuleStateReadFailure(error, owner),
    );
}

function refreshMarketplace() {
    if (pageMountController?.signal.aborted || !pageAuthority()) return;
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
    if (pageMountController?.signal.aborted || !pageAuthority()) return;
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
    const current = pageAuthority;
    const sequence = ++discoverySequence;
    const selectedModuleUuid =
        selectedModule?.uuid ??
        (restoreDetailRoute ? detailModuleUuid() : null);
    const snapshot = await loadMarketplaceState(marketplaceEtag, { signal });
    if (sequence !== discoverySequence || signal?.aborted || !current()) return;
    if (!snapshot) return { sourceRevision: marketplaceSourceRevision };
    const { sources: loadedSources, installed, cached } = snapshot;
    const sourceRevision = JSON.stringify(loadedSources);
    const prepared = await prepareInstalledCatalog(cached, installed, i18n, {
        signal,
    });
    if (sequence !== discoverySequence || signal?.aborted || !current()) return;
    if (marketplaceSourceRevision)
        reconcileLifecycle(
            modules,
            installed,
            (module, action, refreshNavigation) =>
                dispatchLifecycleRefresh(
                    module,
                    action,
                    "observed-state",
                    refreshNavigation,
                ),
            (uuid) =>
                !uncertainModuleActions.has(uuid) &&
                !pendingModuleActions.has(uuid),
        );
    serverTasks = snapshot.tasks ?? serverTasks;
    sources = loadedSources;
    marketplaceEtag = snapshot.etag;
    marketplaceSourceRevision = sourceRevision;
    modules = prepared;
    reconcileObservedModuleStates(
        uncertainModuleActions,
        modules,
        dispatchLifecycleRefresh,
    );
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
    void uiCtx.capabilities.get("ui:log")?.(
        "error",
        "module_marketplace_load_failed",
        {
            component: "module-marketplace",
            operation: "loadMarketplace",
            error,
        },
    );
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
    const owner = lifecycleOwner(signal);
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
            if (!owner.current()) return;
            if (target.dataset.moduleRecheck) {
                target.disabled = true;
                try {
                    const state = await loadKnownModules(false, signal);
                    if (!state || !owner.visible()) return;
                    refreshMarketplace();
                } catch (error) {
                    reportModuleStateReadFailure(error, owner);
                } finally {
                    if (owner.visible()) target.disabled = false;
                }
                return;
            }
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
            let action = target.dataset.modulePreferences
                ? "configure"
                : [
                      "install",
                      "update",
                      "force-update",
                      "change-channel",
                      "enable",
                      "disable",
                      "uninstall",
                  ].find((name) => target.hasAttribute(`data-module-${name}`));
            const moduleUuid =
                target.dataset.modulePreferences ??
                (target.dataset.moduleMenu
                    ? target.dataset.moduleMenu
                    : action
                      ? target.getAttribute(`data-module-${action}`)
                      : target.dataset.moduleUuid);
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
                action = await openHamburgerMenu(target, { items, signal });
                if (!action) return;
            }
            if (action && module) {
                const settingsSignal =
                    action === "configure"
                        ? uiCtx.capabilities
                              .get("ui:moduleTutorialTargets")
                              ?.settingsSignal(module.id)
                        : undefined;
                if (
                    pendingFor(module.uuid) ||
                    moduleLifecycleUnsettled(module) ||
                    pendingDependencyChecks.has(module.uuid)
                )
                    return;
                let dependencySelection;
                if (moduleActionNeedsDependencies(module, action)) {
                    pendingDependencyChecks.add(module.uuid);
                    try {
                        dependencySelection =
                            await ensureModuleDependenciesReady(module, owner);
                    } finally {
                        pendingDependencyChecks.delete(module.uuid);
                    }
                    if (!dependencySelection) return;
                }
                discoverySequence += 1;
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
                pendingActionOwners.set(module.uuid, owner);
                const finishLoading = target.dataset.moduleMenu
                    ? null
                    : beginButtonLoading(target);
                refreshMarketplace();
                try {
                    const completed = await queueModuleLifecycleAction(() =>
                        runLifecycleAction(module, action, {
                            dependencySelection,
                            owner,
                            settingsSignal,
                        }),
                    );
                    if (
                        owner.visible() &&
                        completed === false &&
                        action === "install"
                    ) {
                        showToast(
                            i18n.translate("ui.app.modules.install_cancelled"),
                            {
                                variant: "info",
                            },
                        );
                    }
                } catch (error) {
                    reportModuleActionFailure(error, module, action, owner);
                } finally {
                    if (pendingActionOwners.get(module.uuid) !== owner) return;
                    pendingModuleActions.delete(module.uuid);
                    pendingActionOwners.delete(module.uuid);
                    if (owner.visible()) {
                        finishLoading?.();
                        refreshMarketplace();
                    } else if (
                        owner.current() &&
                        !pageMountController?.signal.aborted
                    ) {
                        void refreshAfterLifecycle(lifecycleOwner());
                    }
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

export async function mount(root, { signal } = {}) {
    if (globalThis.__spaRouter && !signal) return;
    pageMountController = replaceMountScope(pageMountController, signal);
    const mountSignal = pageMountController.signal;
    for (const [uuid, owner] of pendingActionOwners) {
        if (!owner.current()) {
            pendingActionOwners.delete(uuid);
            pendingModuleActions.delete(uuid);
        }
    }
    pageAuthority = captureModuleAuthority();
    const current = pageAuthority;
    modules = [];
    reviewedDependencies = new Map();
    selectedModule = null;
    discoverySequence++;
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
        const owner = lifecycleOwner(mountSignal);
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
            elements: storeElements(i18n, renderStore),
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
        if (mountSignal.aborted || !current()) return;
        bindInteractions(root, mountSignal);
        refreshScreenshotCarousels = initializeScreenshotCarousels(
            root,
            mountSignal,
            screenshotIndexes,
        );
        await loadKnownModules(true, mountSignal).catch((error) =>
            reportModuleStateReadFailure(error, owner),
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
