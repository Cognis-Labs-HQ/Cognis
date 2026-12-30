import { bindComponentToggle } from "./reuse/component-status.js";
import { bindDependencyLinks } from "./dependency-links.js";
import {
    createAdministrationSave,
    confirmAdministrationSectionSwitch,
} from "./save.js";
import { uiCtx } from "../../reuse/ui-ctx.js";
import { guides } from "./guides.js";
import { apiFetch } from "../../reuse/api-client.js";
import {
    applyDocumentTitle,
    createI18n,
    extendI18n,
} from "../../reuse/i18n.js";
import { createPageComposer } from "../../reuse/page-composer/index.js";
import { mountWhenDirect } from "../../reuse/page-entry.js";
import { openPopup } from "../../reuse/popup.js";
import { escapeHtml } from "../../reuse/escape-html.js";
import { resolveModuleConfigScriptUrl } from "./module-config.js";
import {
    bindGithubModuleImportButton as bindAdministrationGithubModuleImportButton,
    bindModuleConfigureButtons as bindAdministrationModuleConfigureButtons,
    bindModuleToggles as bindAdministrationModuleToggles,
} from "./bind-module-controls.js";
import { initializeSecuritySection } from "./security.js";
import {
    bindExpandedStateListeners,
    bindDetailsToggleClicks,
    bindSummarySliderClicks,
    restoreExpandedState,
} from "./ui-state-bindings.js";
import { createUnsavedChangesBar } from "../../reuse/unsaved-changes.js";
import { updateNavbarAvatar } from "../../layouts/dashboard-layout.js";
import { showToast } from "../../reuse/toast.js";
import { createAdapterConfigPopup } from "./adapter-config-popup.js";
import {
    loadAdminSections,
    loadAllAdapters,
    loadGatewayAdapters,
    loadGatewaySection,
    loadGateways,
    loadIntegrity,
    loadHealth,
    loadModules,
    adapterRequiresSetup,
    toggleGateway,
    toggleModule,
    importGithubModule,
} from "./api-loaders.js";
import {
    renderComponentsContent,
    renderStatusContent,
} from "./render-components.js";
import {
    getAdapterDisableContext,
    getGatewayAdapters,
    getGatewayEnableableAdapters,
    isModuleEnabled,
    shouldQueryGatewayAdapters,
} from "./toggle-flows.js";
import {
    adapterCompositeKey,
    resolveAdapterControlUrl as resolveAdapterControlEndpoint,
} from "./adapter-controls.js";
import { createAdministrationControlBindings } from "./control-bindings.js";
import { createAdministrationReloaders } from "./reloaders.js";
import { syncRuntimeToggleControls as syncToggleControls } from "./runtime-toggles.js";
let root = null;
let i18n = null;
let modules = [];
let integrityRows = [];
let healthStatus = null;
let gateways = [];
let allAdapters = [];
let moduleById = new Map();
let gatewayById = new Map();
let adapterByCompositeKey = new Map();
let composer = null;
let changesBar = null;
let securitySection = null;
let gatewaySections = [];
let elements = [];
function setModules(nextModules) {
    modules = nextModules;
    moduleById = new Map(
        nextModules.map((moduleRecord) => [moduleRecord.id, moduleRecord]),
    );
}
function setGateways(nextGateways) {
    gateways = nextGateways;
    gatewayById = new Map(nextGateways.map((gateway) => [gateway.id, gateway]));
}
function setAllAdapters(nextAdapters) {
    allAdapters = nextAdapters;
    adapterByCompositeKey = new Map(
        nextAdapters.map((adapter) => [
            adapterCompositeKey(
                adapter._gatewayId,
                adapter.senderId ?? adapter.id,
            ),
            adapter,
        ]),
    );
}

const {
    reloadModules,
    reloadGateways,
    reloadAdapters,
    reloadHealthStatus,
    reloadGatewaysAndAdapters,
} = createAdministrationReloaders({
    loadModules,
    loadGateways,
    loadAdapters: loadAllAdapters,
    loadHealth,
    setModules,
    setGateways,
    setAdapters: setAllAdapters,
    setHealth: (health) => (healthStatus = health),
    getGateways: () => gateways,
});

const resolveAdapterControlUrl = (
    gatewayId,
    adapterId,
    controlName,
    adapterOverride = null,
) =>
    resolveAdapterControlEndpoint(
        adapterByCompositeKey,
        gatewayId,
        adapterId,
        controlName,
        adapterOverride,
    );

/** Synchronizes runtime toggle controls after page-composer refreshes. */
function syncRuntimeToggleControls() {
    syncToggleControls({
        root,
        moduleById,
        gatewayById,
        adapterByCompositeKey,
        adapterCompositeKey,
        isModuleEnabled,
    });
}

function getAdministrationControlBindings() {
    return createAdministrationControlBindings({
        getI18n: () => i18n,
        getModuleById: () => moduleById,
        getGatewayById: () => gatewayById,
        getComposer: () => composer,
        getElements: () => elements,
        controls: {
            apiFetch,
            openPopup,
            showToast,
            escapeHtml,
            toggleModule,
            toggleGateway,
            toggleAdapter,
            log: (...args) => uiCtx.capabilities.get("ui:log")?.(...args),
            reconcile: async () => {
                await Promise.all([
                    reloadModules(),
                    reloadGatewaysAndAdapters(),
                ]);
                await composer.refresh(elements);
            },
            importGithubModule,
            reloadModules,
            reloadGateways,
            reloadHealthStatus,
        },
    });
}

function bindGatewayToggles(controls) {
    root.querySelectorAll(
        'input[type="checkbox"][data-gateway]:not([data-adapter])',
    ).forEach((toggle) => {
        bindComponentToggle(toggle, controls, async (status) => {
            const gatewayId = toggle.dataset.gateway;
            const previousState = !toggle.checked;
            const action = toggle.checked ? "enable" : "disable";
            const gateway = gatewayById.get(gatewayId);

            if (action === "enable") {
                const disabledDependencies = (gateway?.requires ?? []).filter(
                    (dependencyId) => {
                        const dependency = gatewayById.get(dependencyId);
                        return dependency && dependency.status === "disabled";
                    },
                );
                if (disabledDependencies.length > 0) {
                    const dependencyNames = disabledDependencies.map(
                        (dependencyId) => {
                            const dependency = gatewayById.get(dependencyId);
                            return dependency ? dependency.name : dependencyId;
                        },
                    );
                    const result = await openPopup({
                        title: i18n.translate(
                            "ui.app.admin.enable_confirm_gateway",
                        ),
                        body: `<p>${i18n.translate("ui.app.admin.enable_deps_will_enable")}</p><ul>${dependencyNames.map((dependencyName) => `<li><strong>${escapeHtml(dependencyName)}</strong></li>`).join("")}</ul>`,
                        actions: [
                            {
                                id: "confirm",
                                label: i18n.translate("ui.reuse.enable"),
                                variant: "confirm",
                            },
                            {
                                id: "cancel",
                                label: i18n.translate("ui.reuse.cancel"),
                                variant: "cancel",
                            },
                        ],
                    });
                    if (result !== "confirm") {
                        toggle.checked = previousState;
                        return;
                    }
                    for (const dependencyId of disabledDependencies) {
                        await status.toggleGateway(dependencyId, "enable");
                    }
                    await reloadGatewaysAndAdapters();
                }
                await status.toggleGateway(gatewayId, action);

                await reloadGatewaysAndAdapters();

                const enableableAdapters = getGatewayEnableableAdapters(
                    allAdapters,
                    gatewayId,
                );

                if (enableableAdapters.length > 0) {
                    let popupOverlay = null;
                    const enableAdaptersResult = await openPopup({
                        title: i18n.translate(
                            "ui.app.admin.enable_confirm_gateway",
                        ),
                        body: () => `
                            <p>${escapeHtml(i18n.translate("ui.app.admin.enable_gateway_select_adapters"))}</p>
                            <div class="stack">${enableableAdapters
                                .map((adapter) => {
                                    const currentAdapterId =
                                        adapter.senderId ?? adapter.id;
                                    return `<label class="provider-option-row">
                                        <span class="provider-option-label">${escapeHtml(adapter.name ?? currentAdapterId)}</span>
                                        <input type="checkbox" name="gateway-enable-adapter" value="${escapeHtml(currentAdapterId)}" />
                                    </label>`;
                                })
                                .join("")}</div>
                        `,
                        actions: [
                            {
                                id: "confirm",
                                label: i18n.translate("ui.reuse.enable"),
                                variant: "confirm",
                            },
                            {
                                id: "skip",
                                label: i18n.translate("ui.reuse.cancel"),
                                variant: "cancel",
                            },
                        ],
                        onOpen: (overlay) => {
                            popupOverlay = overlay;
                        },
                    });
                    if (
                        enableAdaptersResult === "confirm" &&
                        popupOverlay instanceof HTMLElement
                    ) {
                        const selectedAdapterIds = [
                            ...popupOverlay.querySelectorAll(
                                'input[name="gateway-enable-adapter"]:checked',
                            ),
                        ].map((input) => input.value);
                        for (const selectedAdapterId of selectedAdapterIds) {
                            const selectedAdapter = enableableAdapters.find(
                                (adapter) =>
                                    (adapter.senderId ?? adapter.id) ===
                                    selectedAdapterId,
                            );
                            await status.toggleAdapter(
                                gatewayId,
                                selectedAdapterId,
                                "enable",
                                selectedAdapter ?? null,
                            );
                        }
                    }
                }
            } else {
                const liveAdapters = await loadGatewayAdapters(gatewayId);
                const gatewayDisableWarning =
                    liveAdapters.length > 0
                        ? `<p>${escapeHtml(i18n.translate("ui.app.admin.disable_gateway_with_adapters_warning"))}</p>`
                        : "";
                const result = await openPopup({
                    title: i18n.translate(
                        "ui.app.admin.disable_confirm_gateway",
                    ),
                    body: `${gatewayDisableWarning}<strong>${escapeHtml(gateway?.name ?? gatewayId)}</strong>`,
                    variant: "danger",
                    actions: [
                        {
                            id: "confirm",
                            label: i18n.translate("ui.reuse.disable"),
                            variant: "confirm",
                        },
                        {
                            id: "cancel",
                            label: i18n.translate("ui.reuse.cancel"),
                            variant: "cancel",
                        },
                    ],
                });
                if (result !== "confirm") {
                    toggle.checked = previousState;
                    return;
                }

                for (const adapter of liveAdapters) {
                    const currentAdapterId = adapter.senderId ?? adapter.id;
                    if (
                        currentAdapterId &&
                        (adapter.active ?? adapter.enabled)
                    ) {
                        await status.toggleAdapter(
                            gatewayId,
                            currentAdapterId,
                            "disable",
                            adapter,
                        );
                    }
                }

                await status.toggleGateway(gatewayId, action);
            }

            await reloadGatewaysAndAdapters();
            window.dispatchEvent(new Event("cognis:navbar-plugins-refresh"));
            window.dispatchEvent(new Event("cognis:navbar-refresh"));
            composer.refresh(elements);
            updateNavbarAvatar().catch(() => {});
        });
    });
}

async function toggleAdapter(
    gatewayId,
    adapterId,
    action,
    adapterOverride = null,
) {
    return apiFetch(
        resolveAdapterControlUrl(gatewayId, adapterId, action, adapterOverride),
        { method: "POST" },
    );
}

function bindAdapterToggles(controls) {
    root.querySelectorAll(
        ".adapter-toggle[data-adapter][data-gateway]",
    ).forEach((toggle) => {
        if (!(toggle instanceof HTMLInputElement)) return;
        bindComponentToggle(toggle, controls, async (status) => {
            const adapterId = toggle.dataset.adapter;
            const gatewayId = toggle.dataset.gateway;
            if (!adapterId || !gatewayId) return;
            const previouslyChecked = !toggle.checked;
            const action = toggle.checked ? "enable" : "disable";
            const adapter = adapterByCompositeKey.get(
                adapterCompositeKey(gatewayId, adapterId),
            );

            if (action === "enable") {
                if (
                    adapter?.controls?.config &&
                    (await adapterRequiresSetup(
                        resolveAdapterControlUrl(
                            gatewayId,
                            adapterId,
                            "config",
                            adapter,
                        ),
                    ))
                ) {
                    toggle.checked = previouslyChecked;
                    showToast(i18n.translate("ui.app.admin.setup_required"), {
                        variant: "warning",
                    });
                    return;
                }
                const requires = adapter?.requires ?? [];
                const disabledDependencyNames = [];
                const disabledGatewayDependencies = [];
                const disabledAdapterDependencies = [];

                for (const req of requires) {
                    const parts = req.split(":");
                    if (parts.length === 2) {
                        const [dependencyGatewayId, dependencyAdapterId] =
                            parts;
                        const dependencyAdapter = adapterByCompositeKey.get(
                            adapterCompositeKey(
                                dependencyGatewayId,
                                dependencyAdapterId,
                            ),
                        );
                        if (
                            dependencyAdapter &&
                            !(
                                dependencyAdapter.active ??
                                dependencyAdapter.enabled
                            )
                        ) {
                            disabledAdapterDependencies.push({
                                gatewayId: dependencyGatewayId,
                                adapterId: dependencyAdapterId,
                            });
                            disabledDependencyNames.push(
                                dependencyAdapter.name ?? dependencyAdapterId,
                            );
                        }
                    } else {
                        const dependencyGateway = gatewayById.get(req);
                        if (
                            dependencyGateway &&
                            dependencyGateway.status === "disabled"
                        ) {
                            disabledGatewayDependencies.push(req);
                            disabledDependencyNames.push(
                                dependencyGateway.name ?? req,
                            );
                        }
                    }
                }

                if (disabledDependencyNames.length > 0) {
                    const result = await openPopup({
                        title: i18n.translate(
                            "ui.app.admin.enable_confirm_adapter",
                        ),
                        body: `<p>${i18n.translate("ui.app.admin.enable_deps_will_enable")}</p><ul>${disabledDependencyNames.map((dependencyName) => `<li><strong>${escapeHtml(dependencyName)}</strong></li>`).join("")}</ul>`,
                        actions: [
                            {
                                id: "confirm",
                                label: i18n.translate("ui.reuse.enable"),
                                variant: "confirm",
                            },
                            {
                                id: "cancel",
                                label: i18n.translate("ui.reuse.cancel"),
                                variant: "cancel",
                            },
                        ],
                    });
                    if (result !== "confirm") {
                        toggle.checked = previouslyChecked;
                        return;
                    }
                    for (const dependencyGatewayId of disabledGatewayDependencies) {
                        await status.toggleGateway(
                            dependencyGatewayId,
                            "enable",
                        );
                    }
                    for (const dependency of disabledAdapterDependencies) {
                        const dependentAdapter = adapterByCompositeKey.get(
                            adapterCompositeKey(
                                dependency.gatewayId,
                                dependency.adapterId,
                            ),
                        );
                        await status.toggleAdapter(
                            dependency.gatewayId,
                            dependency.adapterId,
                            "enable",
                            dependentAdapter ?? null,
                        );
                    }
                    await reloadGatewaysAndAdapters();
                }

                await status.toggleAdapter(
                    gatewayId,
                    adapterId,
                    "enable",
                    adapter ?? null,
                );
                await reloadHealthStatus();
            }

            if (action === "disable") {
                const { isLastEnabled, targetAdapter } =
                    getAdapterDisableContext(allAdapters, gatewayId, adapterId);
                const adapterName =
                    targetAdapter?.name ??
                    targetAdapter?.senderId ??
                    targetAdapter?.id ??
                    adapterId;
                const disableWarning = isLastEnabled
                    ? `<p>${escapeHtml(i18n.translate("ui.app.admin.disable_last_adapter_warning"))}</p>`
                    : "";
                const result = await openPopup({
                    title: i18n.translate(
                        "ui.app.admin.disable_confirm_adapter",
                    ),
                    body: `${disableWarning}<strong>${escapeHtml(adapterName)}</strong>`,
                    variant: "danger",
                    actions: [
                        {
                            id: "confirm",
                            label: i18n.translate("ui.reuse.disable"),
                            variant: "confirm",
                        },
                        {
                            id: "cancel",
                            label: i18n.translate("ui.reuse.cancel"),
                            variant: "cancel",
                        },
                    ],
                });
                if (result !== "confirm") {
                    toggle.checked = previouslyChecked;
                    return;
                }

                await status.toggleAdapter(
                    gatewayId,
                    adapterId,
                    "disable",
                    targetAdapter ?? adapter ?? null,
                );

                if (isLastEnabled) {
                    await status.toggleGateway(gatewayId, "disable");
                    await reloadGateways();
                }
            }

            await reloadGatewaysAndAdapters();
            window.dispatchEvent(new Event("cognis:navbar-plugins-refresh"));
            window.dispatchEvent(new Event("cognis:navbar-refresh"));
            composer.refresh(elements);
        });
    });
}

function bindAdapterRows(pageSignal) {
    root.querySelectorAll(
        ".adapter-inline-row[data-adapter-id][data-gateway-id]",
    ).forEach((row) => {
        if (!(row instanceof HTMLElement)) return;
        const adapterId = row.dataset.adapterId;
        const gatewayId = row.dataset.gatewayId;
        if (!adapterId || !gatewayId) return;

        const adapter = adapterByCompositeKey.get(
            adapterCompositeKey(gatewayId, adapterId),
        ) ?? { senderId: adapterId, name: adapterId };

        async function handleOpen(event) {
            if (event.target.closest?.("[data-details-toggle]")) return;
            const switchLabel = row.querySelector(".switch--inline");
            if (
                switchLabel &&
                (event.target === switchLabel ||
                    switchLabel.contains(event.target))
            ) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const openedSettings = await openAdapterConfig(
                gatewayId,
                adapterId,
                adapter.name ?? adapterId,
                adapter,
                pageSignal,
            );
            if (pageSignal?.aborted) return;
            if (!openedSettings) {
                row.open = !row.open;
            }
        }

        row.addEventListener("click", handleOpen);
        row.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") handleOpen(event);
        });
    });
}

function bindStatusRerun() {
    const rerunButton = root.querySelector("#rerun-status");
    if (!rerunButton) return;
    rerunButton.addEventListener("click", async () => {
        /** @type {HTMLButtonElement} */
        const button = rerunButton;
        button.disabled = true;
        button.textContent = i18n.translate("ui.app.admin.checking");
        const [nextHealthStatus, nextIntegrityRows] = await Promise.all([
            loadHealth(),
            loadIntegrity(),
        ]);
        healthStatus = nextHealthStatus;
        integrityRows = nextIntegrityRows;
        composer.refresh(elements);
    });
}

// prettier-ignore
async function openAdapterConfig(gatewayId, adapterId, name, adapterOverride, pageSignal) {
    const tutorialSignal = uiCtx.capabilities.get("ui:moduleTutorialTargets")?.settingsSignal(adapterId);
    const signal = pageSignal && tutorialSignal
        ? AbortSignal.any([pageSignal, tutorialSignal])
        : pageSignal ?? tutorialSignal;
    if (signal?.aborted) return false;
    const configUrl = resolveAdapterControlUrl(gatewayId, adapterId, "config", adapterOverride);
    const testUrl = resolveAdapterControlUrl(gatewayId, adapterId, "test", adapterOverride);
    const adapterI18n = await extendI18n(i18n, adapterOverride?.stringsBaseUrl);
    if (signal?.aborted) return false;
    const adapterConfigPopup = createAdapterConfigPopup({
        i18n: adapterI18n,
        escapeHtml,
        apiFetch,
        openPopup,
        showToast,
    });
    return adapterConfigPopup.openAdapterConfig(name, {
        signal,
        gatewayId,
        adapterId,
        configUrl,
        testUrl,
        enableUrl: resolveAdapterControlUrl(gatewayId, adapterId, "enable", adapterOverride),
        disableUrl: resolveAdapterControlUrl(gatewayId, adapterId, "disable", adapterOverride),
        adapterEnabled: Boolean(adapterOverride?.active ?? adapterOverride?.enabled),
        adapterLocked: Boolean(adapterOverride?.locked),
        onSaved: async () => {
            await reloadAdapters();
            composer.refresh(elements);
        },
    });
}

export async function mount(rootElement, { signal } = {}) {
    root = rootElement;
    i18n = await createI18n();
    i18n = await extendI18n(i18n, "/static/gateways/tfa/languages");
    applyDocumentTitle(i18n, "ui.page.title.administration");

    setModules([]);
    integrityRows = [];
    healthStatus = null;
    setGateways([]);
    setAllAdapters([]);

    const [loadedModules, loadedHealthStatus, loadedIntegrityRows] =
        await Promise.all([loadModules(), loadHealth(), loadIntegrity()]);
    setModules(loadedModules);
    healthStatus = loadedHealthStatus;
    integrityRows = loadedIntegrityRows;
    await reloadGatewaysAndAdapters();

    securitySection = initializeSecuritySection(root, {
        i18n,
        signal,
        onDirtyChange: (dirty) => changesBar?.markDirty("security", dirty),
    });

    const sectionMetadata = await loadAdminSections();
    gatewaySections = (
        await Promise.all(
            sectionMetadata.map((section) =>
                loadGatewaySection(section, {
                    signal,
                    i18n,
                    extendI18n,
                    escapeHtml,
                    openPopup,
                    showToast,
                    onDirtyChange: (sectionId, dirty) =>
                        changesBar?.markDirty(sectionId, dirty),
                }),
            ),
        )
    ).filter(Boolean);
    const securityOwnedGatewaySections = gatewaySections.filter(
        (section) => section.parentSectionId === "security",
    );
    const topLevelGatewaySections = gatewaySections.filter(
        (section) => section.parentSectionId !== "security",
    );
    const securityOwnedElements = securityOwnedGatewaySections.flatMap(
        (section) => section.subComposerOptions?.elements ?? [],
    );

    const baseElements = [
        {
            id: "components",
            label: i18n.translate("ui.app.admin.components"),
            subComposerOptions: {
                allowCustomization: false,
                preferenceKey: "administration-components-layout",
                heading: i18n.translate("ui.app.admin.components"),
                elements: [
                    {
                        id: "components-content",
                        label: i18n.translate("ui.app.admin.components"),
                        pinned: true,
                        render: () =>
                            renderComponentsContent(
                                modules,
                                gateways,
                                allAdapters,
                                {
                                    i18n,
                                    escapeHtml,
                                    resolveModuleConfigScriptUrl,
                                    isModuleEnabled,
                                    healthStatus,
                                },
                            ),
                    },
                ],
                onRender: () => {
                    const moduleControlBindings =
                        getAdministrationControlBindings();
                    bindAdministrationGithubModuleImportButton(
                        root,
                        moduleControlBindings,
                    );
                    bindAdministrationModuleToggles(
                        root,
                        moduleControlBindings,
                    );
                    bindAdministrationModuleConfigureButtons(
                        root,
                        moduleControlBindings,
                    );
                    bindGatewayToggles(moduleControlBindings);
                    bindAdapterToggles(moduleControlBindings);
                    bindAdapterRows(signal);
                    bindSummarySliderClicks(root);
                    bindDetailsToggleClicks(root);
                    bindDependencyLinks(root);
                    restoreExpandedState(root);
                    syncRuntimeToggleControls();
                    bindExpandedStateListeners(root);
                },
            },
        },
        {
            id: "status",
            label: i18n.translate("ui.reuse.status"),
            subComposerOptions: {
                allowCustomization: false,
                preferenceKey: "administration-status-layout",
                heading: i18n.translate("ui.reuse.status"),
                elements: [
                    {
                        id: "status-content",
                        label: i18n.translate("ui.reuse.status"),
                        pinned: true,
                        render: () => `
            <div class="integrity-header">
              <button id="rerun-status" class="btn-confirm btn-animated" type="button">${i18n.translate("ui.reuse.refresh")}</button>
            </div>
            ${renderStatusContent(healthStatus, integrityRows, i18n)}
          `,
                    },
                ],
                onRender: () => {
                    bindStatusRerun();
                },
            },
        },
        {
            id: "security",
            label: i18n.translate("ui.app.admin.security.title"),
            subComposerOptions: {
                allowCustomization: false,
                preferenceKey: "administration-security-layout",
                heading: i18n.translate("ui.app.admin.security.title"),
                elements: [
                    {
                        id: "security-content",
                        label: i18n.translate("ui.app.admin.security.title"),
                        pinned: true,
                        render: () => securitySection.renderContent(),
                    },
                    ...securityOwnedElements,
                ],
                onRender: () => {
                    const refreshed = securitySection.refresh().catch(() => {
                        if (signal?.aborted) return;
                        const log = uiCtx.capabilities.get("ui:log");
                        log?.("error", "security_load_failed", {
                            component: "administration",
                            operation: "loadSecurity",
                        });
                        showToast(i18n.translate("ui.reuse.load_failed"), {
                            variant: "error",
                        });
                    });
                    securityOwnedGatewaySections.forEach((section) => {
                        section.subComposerOptions?.onRender?.(root);
                    });
                    return refreshed;
                },
            },
        },
    ];

    elements = [
        ...baseElements,
        ...topLevelGatewaySections.map((seconds) => ({
            id: seconds.id,
            registeredId: seconds.registeredId,
            label: seconds.label,
            subComposerOptions: {
                ...seconds.subComposerOptions,
                onRender: () => seconds.subComposerOptions?.onRender?.(root),
            },
        })),
    ];

    const navigationItems = [
        `<li><button data-composer-scroll="components">${i18n.translate("ui.app.admin.components")}</button></li>`,
        `<li><button data-composer-scroll="status">${i18n.translate("ui.reuse.status")}</button></li>`,
        `<li><button data-composer-scroll="security">${i18n.translate("ui.app.admin.security.title")}</button></li>`,
        ...topLevelGatewaySections.map(
            (seconds) =>
                `<li><button data-composer-scroll="${escapeHtml(seconds.id)}">${escapeHtml(seconds.label)}</button></li>`,
        ),
    ];

    composer = createPageComposer(root, {
        tutorials: guides,
        signal,
        allowCustomization: false,
        subPageNavigation: true,
        elements,
        preferenceKey: "administration-layout",
        i18n,
        onBeforeSubPageSwitch: () =>
            confirmAdministrationSectionSwitch({
                changesBar,
                securitySection,
                gatewaySections,
                i18n,
                openPopup,
            }),
        pageContext: {
            title: i18n.translate("ui.reuse.administration"),
            subtitle: i18n.translate("ui.app.admin.page_subtitle"),
        },
        toolbar: [
            {
                id: "admin-nav",
                label: i18n.translate("ui.reuse.administration"),
                render: () => `
        <h2>${i18n.translate("ui.reuse.administration")}</h2>
        <ul>
          ${navigationItems.join("\n")}
        </ul>
      `,
            },
        ],
        floatingMenu: [
            {
                id: "admin-changes-bar",
                label: i18n.translate("ui.reuse.unsaved_changes"),
                render: () => `
        <span>${i18n.translate("ui.reuse.unsaved_changes")}</span>
        <button class="btn-cancel btn-animated" type="button" data-action="discard">${i18n.translate("ui.reuse.discard")}</button>
        <button class="btn-confirm btn-animated" type="button" data-action="save">${i18n.translate("ui.reuse.save")}</button>
      `,
            },
        ],
    });
    await composer.init();

    const floatingSlot = composer.getFloatingSlot("admin-changes-bar");

    changesBar = createUnsavedChangesBar(floatingSlot, {
        onSave: createAdministrationSave({
            securitySection,
            gatewaySections,
            markDirty: (id, dirty) => changesBar.markDirty(id, dirty),
            refresh: async () => {
                await reloadGatewaysAndAdapters();
                syncRuntimeToggleControls();
            },
            i18n,
            showToast,
            log: (...args) => uiCtx.capabilities.get("ui:log")?.(...args),
        }),
        onDiscard: async () => {
            securitySection?.discard();
            gatewaySections.forEach((section) => section.discard?.());
            composer.refresh(elements);
        },
    });

    window.addEventListener(
        "beforeunload",
        (event) => {
            if (changesBar?.isAnyDirty()) {
                event.preventDefault();
            }
        },
        { signal },
    );
}

await mountWhenDirect(mount);
