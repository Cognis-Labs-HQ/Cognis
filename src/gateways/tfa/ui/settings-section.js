import { createButtonCooldowns } from "/static/reuse/button-countdown.js";
import { bindCapability } from "/static/reuse/capabilities.js";
import { createSetupDismissalGuard } from "./setup-dismissal.js";
import { apiFetch } from "/static/reuse/api-client.js";
import { showToast } from "/static/reuse/toast.js";
import { openPopup } from "/static/reuse/popup.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import { renderInfoTooltip } from "/static/reuse/info-tooltip.js";
import { formatTemplate } from "/static/reuse/format-template.js";
import { createQrImageSource } from "/static/reuse/qr-image-source.js";
import { createRepromptGuard } from "/static/gateways/auth/reuse/password-confirmation.js";
import {
    bindSecretVisibilityToggles,
    renderSecretVisibilityField,
} from "/static/reuse/secret-visibility-toggle.js";
import { ensurePageStylesheet } from "/static/reuse/page-styles.js";
import {
    loadTfaStatus,
    beginTfaSetup,
    verifyTfaSetup,
    cancelTfaSetup,
    disableTfaMethod,
    enableTfaMethod,
    loadTfaMethodDetails,
    savePreferredTfaMethods,
    rotateRecoveryCodes,
    loadRecoveryCodesStatus,
} from "/static/gateways/tfa/security-api.js";

const log = bindCapability("ui:log");

let requiredSetupPromptActive = false;

export function createSettingsSection({ i18n, root, markDirty, signal }) {
    const reprompt = createRepromptGuard({ i18n });
    let tfaStatus = null;
    let recoveryCodesStatus = {
        codes: [],
        totalCount: 0,
        usedCount: 0,
        remainingCount: 0,
        lowThreshold: 2,
    };
    let generatedRecoveryCodes = [];
    let recoveryCodesVisible = false;
    let dragTfaMethodId = null;
    let enforcingTfaSetup = false;
    let tfaDragAndDropBound = false;
    let pendingPreferredIds = [];
    let savedPreferredIds = [];
    const settingsRoot = root ?? document;

    const fetchTfaStatus = () => loadTfaStatus(apiFetch);
    const fetchRecoveryCodesStatus = () => loadRecoveryCodesStatus(apiFetch);
    const setupCooldowns = createButtonCooldowns(
        (setup) => setup?.view?.retryAfterSeconds ?? setup?.retryAfterSeconds,
    );
    const verifySetup = (methodId, setupId, verification) =>
        verifyTfaSetup(apiFetch, methodId, setupId, verification);
    const cancelSetup = (methodId, setupId) =>
        cancelTfaSetup(apiFetch, methodId, setupId);
    const disableMethod = (methodId) => disableTfaMethod(apiFetch, methodId);
    const enableMethod = (methodId) => enableTfaMethod(apiFetch, methodId);
    const fetchMethodDetails = (methodId) =>
        loadTfaMethodDetails(apiFetch, methodId);
    const savePreferred = (methodIds) =>
        savePreferredTfaMethods(apiFetch, methodIds);
    const rotateCodes = () => rotateRecoveryCodes(apiFetch);

    async function activateMethod(method, button) {
        if (!method?.id) return false;
        if (method?.configuredAt) {
            return enableMethod(method.id);
        }
        return runTfaSetupFlow(method.id, button);
    }

    function resolveTranslatedMessage(key) {
        if (typeof key !== "string" || !key.trim()) {
            return null;
        }
        const translated = i18n.t(key);
        if (translated && translated !== key) {
            return translated;
        }
        return null;
    }

    function resolveTranslatedTfaErrorMessage(message) {
        const normalizedMessage = String(message ?? "").trim();
        const messageKeyByCode = {
            invalid_verification_code: "ui.app.login.tfa.error_invalid",
            invalid_recovery_code: "ui.app.login.tfa.error_invalid",
            code_required: "ui.app.login.tfa.error_invalid",
            recovery_code_required: "ui.app.login.tfa.error_invalid",
            email_rate_limited: "ui.reuse.delivery_wait",
            email_delivery_unavailable:
                "ui.app.settings.emails_verify_unavailable",
            primary_email_required: "ui.app.settings.notif_email_required_body",
            primary_email_address_not_verified:
                "ui.app.settings.notif_email_required_body",
            setup_not_found: "gateway.tfa.settings.setup_failed",
            setup_expired: "gateway.tfa.settings.setup_failed",
            tfa_method_unavailable: "gateway.tfa.settings.setup_failed",
            method_not_configured: "gateway.tfa.settings.setup_failed",
            verification_failed: "gateway.tfa.settings.setup_failed",
            tfa_method_enable_failed: "gateway.tfa.settings.setup_failed",
            tfa_preferences_not_confirmed: "gateway.tfa.settings.setup_failed",
        };
        const mappedMessage = resolveTranslatedMessage(
            messageKeyByCode[normalizedMessage],
        );
        if (mappedMessage) {
            return mappedMessage;
        }
        return (
            resolveTranslatedMessage(normalizedMessage) ||
            i18n.t("gateway.tfa.settings.setup_failed")
        );
    }

    function resolveTfaErrorToastVariant(message) {
        const warningCodes = new Set([
            "primary_email_required",
            "primary_email_address_not_verified",
        ]);
        return warningCodes.has(message) ? "warning" : "error";
    }

    function renderManualSecretField(fieldId, manualSecret) {
        if (!manualSecret) return "";
        return renderSecretVisibilityField({
            id: fieldId,
            value: manualSecret,
            label: i18n.t("gateway.tfa.settings.manual_secret"),
            toggleLabel: i18n.t("gateway.tfa.settings.manual_secret_toggle"),
            escapeHtml,
        });
    }

    function makeEmptyMethodRow() {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.setAttribute("colspan", "2");
        cell.className = "language-table-empty-cell";
        cell.textContent = "\u00A0";
        row.append(cell);
        return row;
    }

    function makeEmptyRecoveryCodeRow() {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.setAttribute("colspan", "2");
        cell.className = "language-table-empty-cell";
        cell.textContent = i18n.t("gateway.tfa.settings.recovery_codes_none");
        row.append(cell);
        return row;
    }

    function renderTfaRows(methods, isPreferred) {
        if (!Array.isArray(methods) || methods.length === 0) {
            return makeEmptyMethodRow().outerHTML;
        }
        return methods
            .map(
                (method) =>
                    `<tr draggable="true" data-tfa-method-row="${escapeHtml(method.id)}">
                      <td>${escapeHtml(method.name)}</td>
                      <td class="drag-handle">\u2B0D</td>
                    </tr>`,
            )
            .join("");
    }

    function getAllUniqueMethods() {
        const all = [
            ...(tfaStatus?.availableMethods ?? []),
            ...(tfaStatus?.enabledMethods ?? []),
        ];
        const seen = new Set();
        return all.filter((method) => {
            if (seen.has(method.id)) return false;
            seen.add(method.id);
            return true;
        });
    }

    function resolveTfaLists() {
        const allMethods = getAllUniqueMethods();
        const pendingSet = new Set(pendingPreferredIds);
        return {
            preferred: pendingPreferredIds
                .map((id) => allMethods.find((method) => method.id === id))
                .filter(Boolean),
            available: allMethods.filter(
                (method) => !pendingSet.has(method.id),
            ),
        };
    }

    function renderRecoveryCodesRows() {
        if (!Array.isArray(recoveryCodesStatus.codes)) {
            return makeEmptyRecoveryCodeRow().outerHTML;
        }
        if (recoveryCodesStatus.codes.length === 0) {
            return makeEmptyRecoveryCodeRow().outerHTML;
        }
        return recoveryCodesStatus.codes
            .map((entry, index) => {
                const codeText = generatedRecoveryCodes[index];
                const canRevealCode = typeof codeText === "string";
                const codeDisplay = canRevealCode
                    ? recoveryCodesVisible
                        ? escapeHtml(codeText)
                        : "\u2022\u2022\u2022\u2022-\u2022\u2022\u2022\u2022"
                    : `${i18n.t("gateway.tfa.settings.recovery_codes_prefix")} ${escapeHtml(entry.label)}`;
                return `
                    <tr data-recovery-code-row="${escapeHtml(entry.id)}">
                      <td class="settings-recovery-code-cell">${codeDisplay}</td>
                      <td class="settings-recovery-code-status-cell">${entry.used ? `<span class="settings-recovery-code-used-marker">\u2715 ${i18n.t("gateway.tfa.settings.recovery_codes_used")}</span>` : `<span class="settings-recovery-code-ready-marker">${i18n.t("gateway.tfa.settings.recovery_codes_ready_marker")}</span>`}</td>
                    </tr>
                `;
            })
            .join("");
    }

    function clearTfaDropMarkers() {
        settingsRoot
            .querySelectorAll(
                ".drop-target-before, .drop-target-after, .language-row-dragging",
            )
            .forEach((row) => {
                row.classList.remove(
                    "drop-target-before",
                    "drop-target-after",
                    "language-row-dragging",
                );
            });
    }

    function resolveTfaDropTarget(targetNode, clientY) {
        const targetTable = targetNode?.closest(
            "#available-tfa-methods, #preferred-tfa-methods",
        );
        const targetRow = targetNode?.closest("[data-tfa-method-row]");
        const targetIsAfter = Boolean(
            targetRow &&
            clientY >
                targetRow.getBoundingClientRect().top +
                    targetRow.getBoundingClientRect().height / 2,
        );
        return { targetTable, targetRow, targetIsAfter };
    }

    function insertPreferredMethodId({
        preferredMethodIds,
        methodId,
        targetRow,
        targetIsAfter,
    }) {
        const nextPreferredMethodIds = preferredMethodIds.filter(
            (entry) => entry !== methodId,
        );
        if (!targetRow) {
            nextPreferredMethodIds.push(methodId);
            return nextPreferredMethodIds;
        }
        const targetMethodId = targetRow.getAttribute("data-tfa-method-row");
        const targetIndex = nextPreferredMethodIds.indexOf(targetMethodId);
        if (targetIndex < 0) {
            nextPreferredMethodIds.push(methodId);
            return nextPreferredMethodIds;
        }
        nextPreferredMethodIds.splice(
            targetIsAfter ? targetIndex + 1 : targetIndex,
            0,
            methodId,
        );
        return nextPreferredMethodIds;
    }

    async function runTfaSetupFlow(methodId, button) {
        if (signal?.aborted) return false;
        const setup = await setupCooldowns.run(
            button,
            methodId,
            () =>
                beginTfaSetup(apiFetch, methodId, signal).catch((error) => {
                    if (signal?.aborted || error?.name === "AbortError") return;
                    void log("error", "tfa_setup_request_failed", {
                        component: "tfa",
                        operation: "beginSetup",
                        methodId,
                        errorName: error?.name,
                    });
                    return null;
                }),
            signal,
        );
        if (signal?.aborted || setup === undefined) return false;
        if (!setup?.setupId) {
            showToast(resolveTranslatedTfaErrorMessage(setup?.errorMessage), {
                variant: resolveTfaErrorToastVariant(setup?.errorMessage),
            });
            return false;
        }
        let codeInput = null;
        const setupPrompt = setup.view?.prompt
            ? i18n.t(setup.view.prompt) || setup.view.prompt
            : "";
        const codeLabelKey = setup.view?.fields?.[0]?.label;
        const codeMaxLength = setup.view?.fields?.[0]?.maxLength;
        const codeLabel = codeLabelKey
            ? i18n.t(codeLabelKey) || codeLabelKey
            : i18n.t("ui.app.login.tfa.code_label");
        const setupDetails =
            setup.view?.details && typeof setup.view.details === "object"
                ? setup.view.details
                : {};
        const manualSecret =
            typeof setupDetails.manualSecret === "string"
                ? setupDetails.manualSecret
                : "";
        const qrSvg =
            typeof setupDetails.qrSvg === "string" ? setupDetails.qrSvg : "";
        const qrImage = createQrImageSource(qrSvg);
        const detailsHtml = Object.entries(setupDetails)
            .filter(([key]) => key !== "manualSecret" && key !== "qrSvg")
            .map(
                ([key, value]) => `
                  <p><strong>${escapeHtml(key)}</strong>: ${escapeHtml(String(value))}</p>`,
            )
            .join("");
        let popupResult = null;
        let resumeNavigation;
        let cancellationFailed = false;
        const dismissal = createSetupDismissalGuard({
            signal,
            onError: (error) => {
                void log("error", "tfa_setup_dismissal_failed", {
                    component: "tfa",
                    operation: "dismissSetup",
                    errorName: error?.name,
                });
                showToast(i18n.t("gateway.tfa.settings.setup_failed"), {
                    variant: "error",
                });
            },
        });
        try {
            popupResult = await openPopup({
                signal,
                closeProtection: true,
                title: i18n.t("gateway.tfa.settings.setup_title"),
                maxWidth: "520px",
                body: () => `
                <div class="stack">
                  <p class="settings-tfa-setup-prompt">${escapeHtml(setupPrompt)}</p>
                  ${qrImage.src ? `<img src="${escapeHtml(qrImage.src)}" alt="${escapeHtml(i18n.t("gateway.tfa.settings.qr_code_alt"))}" class="settings-tfa-setup-qr" />` : ""}
                  ${renderManualSecretField("settings-tfa-manual-secret", manualSecret)}
                  ${detailsHtml}
                  <label>
                    ${escapeHtml(codeLabel)}
                    <input id="settings-tfa-code" type="text" inputmode="numeric" />
                  </label>
                </div>`,
                actions: [
                    {
                        id: "confirm",
                        label: i18n.t("ui.reuse.confirm"),
                        variant: "confirm",
                    },
                    {
                        id: "cancel",
                        label: i18n.t("ui.reuse.cancel"),
                        variant: "cancel",
                    },
                ],
                onOpen: (overlay, requestClose, api) => {
                    dismissal.onOpen(overlay, requestClose, api);
                    codeInput = overlay.querySelector("#settings-tfa-code");
                    if (
                        codeInput instanceof HTMLInputElement &&
                        Number.isInteger(codeMaxLength) &&
                        codeMaxLength > 0
                    ) {
                        codeInput.maxLength = codeMaxLength;
                    }
                    bindSecretVisibilityToggles({ root: overlay });
                },
                onAction: async (actionId) => {
                    if (actionId !== "confirm") {
                        return true;
                    }
                    if (!(codeInput instanceof HTMLInputElement)) {
                        showToast(i18n.t("gateway.tfa.settings.setup_failed"), {
                            variant: "error",
                        });
                        return false;
                    }
                    const result = await verifySetup(methodId, setup.setupId, {
                        code: codeInput.value.trim(),
                    });
                    if (!result.ok) {
                        showToast(
                            resolveTranslatedTfaErrorMessage(result.message),
                            {
                                variant: "error",
                            },
                        );
                        return false;
                    }
                    showToast(i18n.t("gateway.tfa.settings.setup_success"), {
                        variant: "success",
                    });
                    return true;
                },
            });
        } finally {
            resumeNavigation = dismissal.close();
            qrImage.revoke();
            if (popupResult !== "confirm") {
                try {
                    cancellationFailed = !(await cancelSetup(
                        methodId,
                        setup.setupId,
                    ));
                } catch (error) {
                    cancellationFailed = true;
                    void log("error", "tfa_setup_cancellation_failed", {
                        component: "tfa",
                        operation: "cancelSetup",
                        errorName: error?.name,
                    });
                }
            }
        }
        if (cancellationFailed) {
            void log("error", "tfa_setup_cancellation_unconfirmed", {
                component: "tfa",
                operation: "cancelSetup",
            });
            if (!signal?.aborted)
                showToast(i18n.t("gateway.tfa.settings.setup_failed"), {
                    variant: "error",
                });
            return false;
        }
        if (popupResult !== "confirm") {
            await resumeNavigation?.();
            return false;
        }
        return true;
    }

    async function openConfiguredMethodPopup(methodId) {
        const details = await fetchMethodDetails(methodId);
        if (!details || typeof details !== "object") {
            showToast(i18n.t("gateway.tfa.settings.method_details_failed"), {
                variant: "error",
            });
            return false;
        }
        const manualSecret =
            typeof details.manualSecret === "string"
                ? details.manualSecret
                : "";
        const qrSvg = typeof details.qrSvg === "string" ? details.qrSvg : "";
        const qrImage = createQrImageSource(qrSvg);
        const methodManagePrompt =
            qrImage.src || manualSecret
                ? i18n.t("gateway.tfa.settings.method_manage_prompt")
                : i18n.t("gateway.tfa.settings.method_manage_prompt_no_secret");
        let action = null;
        try {
            action = await openPopup({
                signal,
                title: i18n.t("gateway.tfa.settings.method_manage_title"),
                maxWidth: "520px",
                body: () => `
                <div class="stack">
                  <p class="settings-tfa-setup-prompt">${escapeHtml(methodManagePrompt)}</p>
                  ${qrImage.src ? `<img src="${escapeHtml(qrImage.src)}" alt="${escapeHtml(i18n.t("gateway.tfa.settings.qr_code_alt"))}" class="settings-tfa-setup-qr" />` : ""}
                  ${renderManualSecretField("settings-tfa-manual-secret", manualSecret)}
                </div>`,
                actions: [
                    {
                        id: "rotate",
                        label: i18n.t("gateway.tfa.settings.method_rotate"),
                        variant: "confirm",
                    },
                    {
                        id: "close",
                        label: i18n.t("ui.reuse.close"),
                        variant: "cancel",
                    },
                ],
                onOpen: (overlay) => {
                    bindSecretVisibilityToggles({ root: overlay });
                },
            });
        } finally {
            qrImage.revoke();
        }
        if (action !== "rotate") {
            return false;
        }
        return runTfaSetupFlow(methodId);
    }

    function bindTfaDragAndDrop() {
        if (tfaDragAndDropBound) return;
        tfaDragAndDropBound = true;
        settingsRoot.addEventListener("dragstart", (event) => {
            const target =
                event.target instanceof Element ? event.target : null;
            if (!target) return;
            const row = target.closest("[data-tfa-method-row]");
            if (!row) return;
            dragTfaMethodId = row.getAttribute("data-tfa-method-row");
            row.classList.add("language-row-dragging");
            event.dataTransfer?.setData("text/plain", dragTfaMethodId || "");
        });

        settingsRoot.addEventListener("dragend", () => {
            clearTfaDropMarkers();
            dragTfaMethodId = null;
        });

        settingsRoot.addEventListener("dragover", (event) => {
            const target =
                event.target instanceof Element ? event.target : null;
            if (!target) return;
            const zone = target.closest(
                "#available-tfa-methods, #preferred-tfa-methods, [data-tfa-method-row]",
            );
            if (!zone) return;
            event.preventDefault();
            clearTfaDropMarkers();
            const row = zone.closest("[data-tfa-method-row]");
            if (row) {
                const rectangle = row.getBoundingClientRect();
                const isAfter =
                    event.clientY > rectangle.top + rectangle.height / 2;
                row.classList.add(
                    isAfter ? "drop-target-after" : "drop-target-before",
                );
                return;
            }
            const placeholderRow = zone.querySelector(
                "tr:not([data-tfa-method-row])",
            );
            if (placeholderRow) {
                placeholderRow.classList.add("drop-target-before");
            }
        });

        settingsRoot.addEventListener("drop", (event) => {
            const target =
                event.target instanceof Element ? event.target : null;
            if (!target) return;
            const { targetTable, targetRow, targetIsAfter } =
                resolveTfaDropTarget(target, event.clientY);
            if (!targetTable) return;
            event.preventDefault();
            clearTfaDropMarkers();
            const methodId =
                dragTfaMethodId || event.dataTransfer?.getData("text/plain");
            dragTfaMethodId = null;
            if (!methodId) return;
            const isCurrentlyPreferred = pendingPreferredIds.includes(methodId);
            if (
                targetTable.id === "available-tfa-methods" &&
                isCurrentlyPreferred
            ) {
                pendingPreferredIds = pendingPreferredIds.filter(
                    (entry) => entry !== methodId,
                );
                rerender();
                markDirty?.("security-tfa", isDirtyTfa());
                const allMethods = [
                    ...(tfaStatus?.availableMethods ?? []),
                    ...(tfaStatus?.enabledMethods ?? []),
                ];
                const deactivatedMethod = allMethods.find(
                    (method) => method.id === methodId,
                );
                if (deactivatedMethod) {
                    showToast(
                        i18n.t("gateway.tfa.settings.method_deactivated", {
                            method: deactivatedMethod.name,
                        }),
                        { variant: "info" },
                    );
                }
                return;
            }
            if (
                targetTable.id === "preferred-tfa-methods" &&
                !isCurrentlyPreferred
            ) {
                pendingPreferredIds = insertPreferredMethodId({
                    preferredMethodIds: pendingPreferredIds,
                    methodId,
                    targetRow,
                    targetIsAfter,
                });
                rerender();
                markDirty?.("security-tfa", isDirtyTfa());
                return;
            }
            if (
                targetTable.id === "preferred-tfa-methods" &&
                isCurrentlyPreferred
            ) {
                pendingPreferredIds = insertPreferredMethodId({
                    preferredMethodIds: pendingPreferredIds,
                    methodId,
                    targetRow,
                    targetIsAfter,
                });
                rerender();
                markDirty?.("security-tfa", isDirtyTfa());
            }
        });
    }

    async function enforceTfaSetupFlow() {
        if (signal?.aborted || enforcingTfaSetup || requiredSetupPromptActive)
            return;
        if (tfaStatus?.requiresSetup !== true) return;
        if ((tfaStatus?.enabledMethods?.length ?? 0) > 0) return;
        enforcingTfaSetup = true;
        requiredSetupPromptActive = true;
        try {
            while (
                !signal?.aborted &&
                (tfaStatus?.enabledMethods?.length ?? 0) === 0
            ) {
                const available = resolveTfaLists().available;
                if (available.length === 0) {
                    break;
                }
                let methodSelect = null;
                const action = await openPopup({
                    signal,
                    title: i18n.t("gateway.tfa.settings.required_title"),
                    body: () => `
                    <div class="stack">
                      <p>${escapeHtml(i18n.t("gateway.tfa.settings.required_prompt"))}</p>
                      <select id="settings-required-tfa-method" class="theme-select">
                        ${available
                            .map(
                                (method) =>
                                    `<option value="${escapeHtml(method.id)}">${escapeHtml(method.name)}</option>`,
                            )
                            .join("")}
                      </select>
                    </div>`,
                    actions: [
                        {
                            id: "confirm",
                            label: i18n.t("ui.reuse.confirm"),
                            variant: "confirm",
                        },
                    ],
                    onOpen: (overlay) => {
                        methodSelect = overlay.querySelector(
                            "#settings-required-tfa-method",
                        );
                        const confirm = overlay.querySelector(
                            '[data-popup-action="confirm"]',
                        );
                        const sync = () =>
                            setupCooldowns.bind(
                                confirm,
                                methodSelect.value,
                                signal,
                            );
                        methodSelect.addEventListener("change", sync);
                        sync();
                    },
                });
                if (
                    action !== "confirm" ||
                    !(methodSelect instanceof HTMLSelectElement)
                ) {
                    break;
                }
                const setupCompleted = await runTfaSetupFlow(
                    methodSelect.value,
                );
                if (!setupCompleted) continue;
                tfaStatus = await fetchTfaStatus();
                if (signal?.aborted) return;
                savedPreferredIds = (tfaStatus?.enabledMethods ?? []).map(
                    (method) => method.id,
                );
                pendingPreferredIds = [...savedPreferredIds];
                rerender();
            }
        } finally {
            if (generatedRecoveryCodes.length === 0) {
                recoveryCodesVisible = false;
            }
            enforcingTfaSetup = false;
            requiredSetupPromptActive = false;
        }
    }

    function bindTfaInteractions() {
        settingsRoot
            .querySelectorAll("#available-tfa-methods tr[data-tfa-method-row]")
            .forEach((row) => {
                if (!(row instanceof HTMLTableRowElement)) return;
                const control = row.querySelector?.("td");
                setupCooldowns.bind(
                    control,
                    row.getAttribute("data-tfa-method-row"),
                    signal,
                );
                row.onclick = async () => {
                    if (control?.disabled) return;
                    const methodId = row.getAttribute("data-tfa-method-row");
                    if (!methodId) return;
                    const method = getAllUniqueMethods().find(
                        (entry) => entry.id === methodId,
                    );
                    const activated = await activateMethod(method, control);
                    if (!activated) return;
                    tfaStatus = await fetchTfaStatus();
                    savedPreferredIds = (tfaStatus?.enabledMethods ?? []).map(
                        (method) => method.id,
                    );
                    pendingPreferredIds = [...savedPreferredIds];
                    markDirty?.("security-tfa", false);
                    rerender();
                };
            });

        settingsRoot
            .querySelectorAll("#preferred-tfa-methods tr[data-tfa-method-row]")
            .forEach((row) => {
                if (!(row instanceof HTMLTableRowElement)) return;
                row.onclick = async () => {
                    const methodId = row.getAttribute("data-tfa-method-row");
                    if (!methodId) return;
                    const updated = await openConfiguredMethodPopup(methodId);
                    if (!updated) return;
                    tfaStatus = await fetchTfaStatus();
                    rerender();
                };
            });

        const recoveryCodesButton = settingsRoot.querySelector(
            "#settings-recovery-codes-btn",
        );
        if (recoveryCodesButton instanceof HTMLButtonElement) {
            recoveryCodesButton.onclick = async () => {
                const recoveryCodes = await rotateCodes();
                if (!recoveryCodes) {
                    showToast(
                        i18n.t("gateway.tfa.settings.recovery_codes_failed"),
                        {
                            variant: "error",
                        },
                    );
                    return;
                }
                generatedRecoveryCodes = [...recoveryCodes];
                recoveryCodesVisible = false;
                recoveryCodesStatus = await fetchRecoveryCodesStatus();
                tfaStatus = await fetchTfaStatus();
                rerender();
                showToast(
                    i18n.t("gateway.tfa.settings.recovery_codes_generated"),
                    {
                        variant: "success",
                    },
                );
            };
        }
        const recoveryCodesToggleButton = settingsRoot.querySelector(
            "#settings-recovery-codes-toggle-btn",
        );
        if (recoveryCodesToggleButton instanceof HTMLButtonElement) {
            recoveryCodesToggleButton.onclick = () => {
                recoveryCodesVisible = !recoveryCodesVisible;
                rerender();
            };
        }
    }

    function rerender() {
        const panel = settingsRoot.querySelector("#tfa-settings-panel");
        if (panel) {
            panel.innerHTML = renderBody();
        }
        bindTfaInteractions();
    }

    function renderBody() {
        const { available, preferred } = resolveTfaLists();
        const hasRecoveryCodes = tfaStatus?.hasRecoveryCodes === true;
        if (!tfaStatus) {
            return `<p>${i18n.t("gateway.tfa.settings.loading")}</p>`;
        }
        const recoveryCodesHint = renderInfoTooltip(
            i18n.t("gateway.tfa.settings.recovery_codes_hint"),
            i18n.t("ui.reuse.more_information"),
        );
        return `
      <div class="settings-auth-tfa">
        <div class="sub-composer-inner content-grid--two-column">
          <section class="components-section">
            <h3 class="components-section-heading">${i18n.t("gateway.tfa.settings.available_methods")}</h3>
            <div class="components-section-body">
              <table id="available-tfa-methods" class="language-table">${renderTfaRows(available, false)}</table>
            </div>
          </section>
          <section class="components-section">
            <h3 class="components-section-heading">${i18n.t("gateway.tfa.settings.preferred_methods")}</h3>
            <div class="components-section-body">
              <table id="preferred-tfa-methods" class="language-table">${renderTfaRows(preferred, true)}</table>
            </div>
          </section>
        </div>
      </div>
      <section class="components-section settings-auth-recovery-codes">
        <h3 class="components-section-heading">${i18n.t("gateway.tfa.settings.recovery_codes_title")}${recoveryCodesHint}</h3>
        <div class="components-section-body">
          <p class="structured-content__text">${i18n.t(hasRecoveryCodes ? "gateway.tfa.settings.recovery_codes_ready" : "gateway.tfa.settings.recovery_codes_missing")} ${i18n.t("gateway.tfa.settings.recovery_codes_remaining_label").replace("{count}", String(recoveryCodesStatus.remainingCount))}</p>
          <div class="settings-auth-recovery-actions">
            <button class="btn-animated" type="button" id="settings-recovery-codes-btn">${i18n.t(hasRecoveryCodes ? "gateway.tfa.settings.recovery_codes_action" : "gateway.tfa.settings.recovery_codes_create_action")}</button>
            <button class="btn-animated" type="button" id="settings-recovery-codes-toggle-btn" ${generatedRecoveryCodes.length === 0 ? "disabled" : ""}>${i18n.t(recoveryCodesVisible ? "gateway.tfa.settings.recovery_codes_hide" : "gateway.tfa.settings.recovery_codes_reveal")}</button>
          </div>
          <table id="settings-recovery-codes-table" class="language-table">${renderRecoveryCodesRows()}</table>
        </div>
      </section>
    `;
    }

    function renderContent() {
        return `<div id="tfa-settings-panel">${renderBody()}</div>`;
    }

    function isDirtyTfa() {
        if (pendingPreferredIds.length !== savedPreferredIds.length) {
            return true;
        }
        return pendingPreferredIds.some(
            (id, index) => id !== savedPreferredIds[index],
        );
    }

    return {
        id: "tfa",
        label: i18n.t("gateway.tfa.settings.section_title"),
        heading: i18n.t("gateway.tfa.settings.section_title"),
        preferenceKey: "settings-tfa-layout",
        renderContent,
        async onRender() {
            if (signal?.aborted) return;
            await ensurePageStylesheet("/static/gateways/tfa/settings.css");
            [tfaStatus, recoveryCodesStatus] = await Promise.all([
                fetchTfaStatus(),
                fetchRecoveryCodesStatus(),
            ]);
            savedPreferredIds = (tfaStatus?.enabledMethods ?? []).map(
                (method) => method.id,
            );
            pendingPreferredIds = [...savedPreferredIds];
            const panel = settingsRoot.querySelector("#tfa-settings-panel");
            if (panel) {
                panel.innerHTML = renderBody();
            }
            bindTfaInteractions();
            bindTfaDragAndDrop();
            enforceTfaSetupFlow();
        },
        isDirty: () => isDirtyTfa(),
        async save() {
            const workingPreferredIds = [...pendingPreferredIds];
            const currentStatus = await fetchTfaStatus();
            const currentEnabledIds = new Set(
                (currentStatus.enabledMethods ?? []).map((method) => method.id),
            );
            const removesEnabledMethod = [...currentEnabledIds].some(
                (id) => !workingPreferredIds.includes(id),
            );
            if (removesEnabledMethod) {
                const confirmed = await reprompt.runWithReprompt(() => {});
                if (!confirmed) return;
            }
            for (const id of [...workingPreferredIds]) {
                if (!currentEnabledIds.has(id)) {
                    const method = (currentStatus.availableMethods ?? []).find(
                        (entry) => entry.id === id,
                    );
                    const activated = await activateMethod(method);
                    if (!activated) {
                        const preferredIndex = workingPreferredIds.indexOf(id);
                        if (preferredIndex >= 0) {
                            workingPreferredIds.splice(preferredIndex, 1);
                        }
                        continue;
                    }
                }
            }
            for (const id of currentEnabledIds) {
                if (!workingPreferredIds.includes(id)) {
                    await disableMethod(id);
                }
            }
            await savePreferred(workingPreferredIds);
            tfaStatus = await fetchTfaStatus();
            const confirmedPreferredIds = (tfaStatus?.enabledMethods ?? []).map(
                (method) => method.id,
            );
            // Both arrays contain unique IDs: TFA methods are configured at most once per account.
            // Use Set-based equality so result is independent of server-returned order.
            const confirmedSet = new Set(confirmedPreferredIds);
            if (
                confirmedPreferredIds.length !== workingPreferredIds.length ||
                workingPreferredIds.some((id) => !confirmedSet.has(id))
            ) {
                pendingPreferredIds = [...workingPreferredIds];
                rerender();
                markDirty?.("security-tfa", true);
                throw new Error("tfa_preferences_not_confirmed");
            }
            pendingPreferredIds = [...confirmedPreferredIds];
            savedPreferredIds = [...confirmedPreferredIds];
            rerender();
            markDirty?.("security-tfa", false);
        },
        commit() {
            savedPreferredIds = [...pendingPreferredIds];
            markDirty?.("security-tfa", false);
        },
        discard() {
            pendingPreferredIds = [...savedPreferredIds];
            rerender();
            markDirty?.("security-tfa", false);
        },
    };
}
