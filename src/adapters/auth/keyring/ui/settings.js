import { bindCapability } from "/static/reuse/capabilities.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import { openPopup } from "/static/reuse/popup.js";
import { showToast } from "/static/reuse/toast.js";
import { formatDateTime } from "/static/reuse/timestamp.js";
import { ensurePageStylesheet } from "/static/reuse/page-styles.js";
import { renderInfoTooltip } from "/static/reuse/info-tooltip.js";
import { createFormBuilder } from "/static/reuse/form-builder.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import {
    bindSecretVisibilityToggles,
    renderSecretVisibilityField,
} from "/static/reuse/secret-visibility-toggle.js";
import { KEYRING_RELOCK_OPTIONS } from "./relock-options.js";

const log = bindCapability("ui:log");
export function createSettingsSection({ i18n, root, signal }) {
    signal?.throwIfAborted();
    const settingsRoot = root ?? document;
    let dismissCurrentPopup = null;
    let popupController;
    const actions = new AbortController();
    signal?.addEventListener("abort", () => actions.abort(), { once: true });
    actions.signal.addEventListener("abort", () => popupController?.abort(), {
        once: true,
    });
    const pagination = uiCtx.capabilities.get("ui:pagination");
    if (!pagination) {
        throw new Error("Required UI capability unavailable: ui:pagination");
    }
    const {
        bindPaginationControls,
        createPagination,
        preservePaginationFocus,
        renderPaginationControls,
    } = pagination;
    const createKeyringScope = uiCtx.capabilities.get("keyring:forComponent");
    const deleteKeyringValue = uiCtx.capabilities.get("keyring:delete");
    const getKeyringRelockMinutes = uiCtx.capabilities.get(
        "keyring:getRelockMinutes",
    );
    const isKeyringUnlocked = uiCtx.capabilities.get("keyring:isUnlocked");
    const listKeyringEntries = uiCtx.capabilities.get("keyring:list");
    const listKeyringEvents = uiCtx.capabilities.get("keyring:listEvents");
    const clearKeyringValues = uiCtx.capabilities.get("keyring:clear");
    const destroyKeyring = uiCtx.capabilities.get("keyring:destroy");
    const createKeyring = uiCtx.capabilities.get("keyring:create");
    const changeKeyringPassword = uiCtx.capabilities.get(
        "keyring:changePassword",
    );
    const lockKeyring = uiCtx.capabilities.get("keyring:lock");
    const requestKeyringUnlock = uiCtx.capabilities.get(
        "keyring:requestUnlock",
    );
    const setKeyringRelockMinutes = uiCtx.capabilities.get(
        "keyring:setRelockMinutes",
    );
    const readKeyringState = uiCtx.capabilities.get("keyring:readState");
    if (!readKeyringState) throw new Error("keyring_state_reader_unavailable");
    let loadState = "loading";
    let loadSequence = 0;
    let keyringPresent = false;
    let watchingEvents = false;

    function handleKeyringEvent(event) {
        if (event.detail?.type === "identityChanged") {
            actions.abort();
            settingsRoot
                .querySelector("#settings-keyring-manager")
                ?.replaceChildren();
        } else if (event.detail?.type === "locked") {
            popupController?.abort();
            dismissCurrentPopup = null;
            rerender();
        } else if (
            ["created", "destroy"].includes(event.detail?.type) &&
            settingsRoot.querySelector("#settings-keyring-manager")
        ) {
            void section.onRender();
        }
    }

    const keyring = createKeyringScope(
        i18n.translate("adapter.auth.keyring.component_name"),
    );
    let unbindSecretVisibility = null;
    actions.signal.addEventListener("abort", () => unbindSecretVisibility?.(), {
        once: true,
    });
    const keyPagination = createPagination({ data: [], perPage: 10 });
    const eventPagination = createPagination({ data: [], perPage: 10 });
    let keysExpanded = true;
    let logsExpanded = true;

    async function openOwnedPopup(options) {
        const controller = new AbortController();
        popupController = controller;
        try {
            return await openPopup({
                ...options,
                signal: AbortSignal.any([actions.signal, controller.signal]),
            });
        } finally {
            if (popupController === controller) popupController = undefined;
        }
    }

    function renderEntries(unlocked = isKeyringUnlocked()) {
        if (!unlocked) {
            keyPagination.updateData([]);
            const obscured = `<span class="settings-keyring-obscured" aria-hidden="true">••••••••</span>`;
            return `<div class="pagination-table-wrap settings-keyring-entries"><table class="pagination-table settings-keyring-table">
              <thead><tr>
                <th>${escapeHtml(i18n.translate("gateway.auth.keyring.label"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.auth.keyring.identifier"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.auth.keyring.source"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.auth.keyring.updated"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.auth.keyring.actions"))}</th>
              </tr></thead>
              <tbody class="is-locked" aria-label="${escapeHtml(i18n.translate("gateway.auth.keyring.locked"))}">
                <tr>${Array.from({ length: 5 }, () => `<td>${obscured}</td>`).join("")}</tr>
              </tbody>
            </table></div>`;
        }
        const entries = listKeyringEntries();
        // The paginator outlives a render. Only retain positions, never secret values.
        const page = keyPagination.updateData(Array.from(entries.keys()));
        const rows = page.items.length
            ? page.items
                  .map((index) => entries[index])
                  .map(
                      (
                          entry,
                          index,
                      ) => `<tr class="settings-keyring-entry" data-keyring-id="${escapeHtml(entry.id)}" data-keyring-expand tabindex="0" aria-expanded="false">
              <td><strong>${escapeHtml(entry.label)}</strong></td>
              <td><code>${escapeHtml(entry.id)}</code></td>
              <td>${escapeHtml(entry.source)}</td>
              <td>${escapeHtml(formatDateTime(entry.updatedAt))}</td>
              <td class="settings-keyring-actions">
                <button type="button" data-keyring-edit${unlocked ? "" : " disabled"}>${escapeHtml(i18n.translate("gateway.auth.keyring.edit_title"))}</button>
                <button type="button" class="btn-cancel" data-keyring-delete${unlocked ? "" : " disabled"}>${escapeHtml(i18n.translate("ui.reuse.remove"))}</button>
              </td>
            </tr>
            <tr class="settings-keyring-detail" data-keyring-detail hidden><td colspan="5">
              ${unlocked ? renderSecretVisibilityField({ id: `keyring-secret-${index}`, value: entry.value, label: i18n.translate("gateway.auth.keyring.value"), toggleLabel: i18n.translate("gateway.auth.keyring.toggle_visibility"), escapeHtml }) : ""}
            </td></tr>`,
                  )
                  .join("")
            : `<tr><td colspan="5" class="profile-empty">${escapeHtml(i18n.translate("gateway.auth.keyring.empty"))}</td></tr>`;
        return `<div class="pagination-table-wrap settings-keyring-entries"><table class="pagination-table settings-keyring-table">
          <thead><tr>
            <th>${escapeHtml(i18n.translate("gateway.auth.keyring.label"))}</th>
            <th>${escapeHtml(i18n.translate("gateway.auth.keyring.identifier"))}</th>
            <th>${escapeHtml(i18n.translate("gateway.auth.keyring.source"))}</th>
            <th>${escapeHtml(i18n.translate("gateway.auth.keyring.updated"))}</th>
            <th>${escapeHtml(i18n.translate("gateway.auth.keyring.actions"))}</th>
          </tr></thead><tbody class="${unlocked ? "" : "is-locked"}">${rows}</tbody>
        </table></div>${renderPager(page, "gateway.auth.keyring.keys")}`;
    }

    function renderPager(page, labelKey) {
        if (!page.items.length) return "";
        return renderPaginationControls({
            page,
            labels: {
                previous: i18n.translate("ui.reuse.previous"),
                next: i18n.translate("ui.reuse.next"),
                status: i18n.translate("ui.reuse.pagination_page"),
            },
            ariaLabel: i18n.translate(labelKey),
            escapeHtml,
        });
    }

    function renderManager() {
        if (loadState === "loading")
            return `<p role="status">${escapeHtml(i18n.translate("ui.reuse.loading"))}</p>`;
        if (loadState === "unavailable")
            return `<p role="status">${escapeHtml(i18n.translate("gateway.auth.keyring.unavailable"))}</p><button type="button" id="settings-keyring-retry" class="btn-neutral">${escapeHtml(i18n.translate("ui.reuse.retry"))}</button>`;
        if (!keyringPresent) {
            return `<section class="settings-keyring-missing" role="status">
              <h3>${escapeHtml(i18n.translate("gateway.auth.keyring.not_found"))}</h3>
              <p>${escapeHtml(i18n.translate("gateway.auth.keyring.not_found_message"))}</p>
              <button id="settings-keyring-create" type="button" class="btn-confirm">${escapeHtml(i18n.translate("gateway.auth.keyring.create"))}</button>
            </section>`;
        }
        const unlocked = isKeyringUnlocked();
        const timeout = getKeyringRelockMinutes();
        return `<div class="components-section-body settings-keyring-toolbar">
          ${renderInfoTooltip(i18n.translate("gateway.auth.keyring.description"), i18n.translate("gateway.auth.keyring.info"), "settings-keyring-info")}
          <span class="settings-keyring-status" role="status">${escapeHtml(i18n.translate(unlocked ? "gateway.auth.keyring.unlocked" : "gateway.auth.keyring.locked"))}</span>
          <button id="settings-keyring-toggle" type="button" class="${unlocked ? "btn-cancel" : "btn-confirm"}">${escapeHtml(i18n.translate(unlocked ? "gateway.auth.keyring.lock" : "gateway.auth.keyring.unlock"))}</button>
          <button id="settings-keyring-add" type="button" class="btn-confirm"${unlocked ? "" : " disabled"}>${escapeHtml(i18n.translate("gateway.auth.keyring.add"))}</button>
          <button id="settings-keyring-change-password" type="button" class="btn-neutral"${unlocked ? "" : " disabled"}>${escapeHtml(i18n.translate("gateway.auth.keyring.change_password"))}</button>
          <button id="settings-keyring-clear" type="button" class="btn-cancel">${escapeHtml(i18n.translate(unlocked ? "gateway.auth.keyring.clear" : "gateway.auth.keyring.destroy"))}</button>
        </div>
        <section class="components-section">
          <h3 class="components-section-heading">${escapeHtml(i18n.translate("gateway.auth.keyring.relock"))}</h3>
          <div class="components-section-body">
            <label class="settings-keyring-timeout">
              <select id="settings-keyring-relock" class="theme-select">
                ${KEYRING_RELOCK_OPTIONS.map(
                    ([minutes, labelKey]) =>
                        `<option value="${minutes}"${timeout === minutes ? " selected" : ""}>${escapeHtml(i18n.translate(labelKey))}</option>`,
                ).join("")}
              </select>
            </label>
          </div>
        </section>
        <details class="components-section settings-keyring-section" data-keyring-section="keys"${keysExpanded ? " open" : ""}>
          <summary class="components-section-heading">${escapeHtml(i18n.translate("gateway.auth.keyring.keys"))}</summary>
          <div id="settings-keyring-entries" class="components-section-body">${renderEntries(unlocked)}</div>
        </details>
        <details class="components-section settings-keyring-section" data-keyring-section="logs"${logsExpanded ? " open" : ""}>
          <summary class="components-section-heading">${escapeHtml(i18n.translate("gateway.auth.keyring.logs"))}</summary>
          <div class="components-section-body">${renderEventLog(unlocked)}</div>
        </details>`;
    }

    function renderEventLog(unlocked) {
        const events = unlocked ? listKeyringEvents() : [];
        const eventPage = eventPagination.updateData(events);
        const pageEvents = eventPage.items;
        const rows = pageEvents.length
            ? pageEvents
                  .map(
                      (event) => `<tr>
                <td>${escapeHtml(i18n.translate(`gateway.auth.keyring.event_${event.type}`))}</td>
                <td><code>${escapeHtml(event.identifier || i18n.translate("gateway.auth.keyring.event_keyring"))}</code></td>
                <td>${escapeHtml(formatDateTime(event.timestamp))}</td>
              </tr>`,
                  )
                  .join("")
            : `<tr><td colspan="3" class="profile-empty">${escapeHtml(i18n.translate(unlocked ? "gateway.auth.keyring.event_empty" : "gateway.auth.keyring.event_locked"))}</td></tr>`;
        return `<section class="settings-keyring-log" aria-labelledby="settings-keyring-log-title">
          <h4 id="settings-keyring-log-title" class="structured-content__subheading">${escapeHtml(i18n.translate("gateway.auth.keyring.event_log"))}</h4>
          <div class="pagination-table-wrap"><table class="pagination-table settings-keyring-table">
            <thead><tr><th>${escapeHtml(i18n.translate("gateway.auth.keyring.event"))}</th><th>${escapeHtml(i18n.translate("gateway.auth.keyring.identifier"))}</th><th>${escapeHtml(i18n.translate("gateway.auth.keyring.updated"))}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
          ${renderPager(eventPage, "gateway.auth.keyring.log_pages")}
        </section>`;
    }

    function rerender() {
        if (actions.signal.aborted) return;
        const container = settingsRoot.querySelector(
            "#settings-keyring-manager",
        );
        if (container) container.innerHTML = renderManager();
        bindActions();
    }

    async function promptToUnlock() {
        return requestKeyringUnlock({
            request: {
                component: i18n.translate("gateway.auth.keyring.section_title"),
                action: i18n.translate(
                    "gateway.auth.keyring.request_action_manage",
                ),
                process: i18n.translate(
                    "gateway.auth.keyring.request_process_stored_secrets",
                ),
            },
        });
    }

    async function readEntryInput(entry = null) {
        let labelInput = null;
        let idInput = null;
        let valueInput = null;
        const result = await openOwnedPopup({
            title: i18n.translate(
                entry
                    ? "gateway.auth.keyring.edit_title"
                    : "gateway.auth.keyring.add_title",
            ),
            body: `<div class="stack">
              <label><span>${escapeHtml(i18n.translate("gateway.auth.keyring.label"))}</span><input id="keyring-entry-label" maxlength="80" value="${escapeHtml(entry?.label ?? "")}" required></label>
              <label><span>${escapeHtml(i18n.translate("gateway.auth.keyring.identifier"))}</span><input id="keyring-entry-id" maxlength="160" value="${escapeHtml(entry?.id ?? "")}" ${entry ? "disabled" : ""} required></label>
              <label><span>${escapeHtml(i18n.translate("gateway.auth.keyring.value"))}</span><input id="keyring-entry-value" type="password" autocomplete="off" required></label>
            </div>`,
            actions: [
                {
                    id: "save",
                    label: i18n.translate("ui.reuse.save"),
                    variant: "confirm",
                },
                {
                    id: "cancel",
                    label: i18n.translate("ui.reuse.cancel"),
                    variant: "cancel",
                },
            ],
            onOpen(overlay, dismiss) {
                dismissCurrentPopup = dismiss;
                if (actions.signal.aborted) {
                    dismiss();
                    return;
                }
                actions.signal.addEventListener("abort", dismiss, {
                    once: true,
                });
                labelInput = overlay.querySelector("#keyring-entry-label");
                idInput = overlay.querySelector("#keyring-entry-id");
                valueInput = overlay.querySelector("#keyring-entry-value");
            },
            onAction: (actionId) =>
                actionId !== "save" ||
                Boolean(
                    labelInput?.value.trim() &&
                    idInput?.value.trim() &&
                    valueInput?.value,
                ),
        });
        if (result !== "save") return null;
        return {
            id: idInput.value.trim(),
            label: labelInput.value.trim(),
            value: valueInput.value,
        };
    }

    async function confirmClearKeyring(destroy = false) {
        const actionKey = destroy
            ? "gateway.auth.keyring.destroy"
            : "gateway.auth.keyring.clear";
        return (
            (await openOwnedPopup({
                title: i18n.translate(
                    destroy
                        ? "gateway.auth.keyring.destroy_title"
                        : "gateway.auth.keyring.clear_title",
                ),
                body: `<p>${escapeHtml(i18n.translate(destroy ? "gateway.auth.keyring.destroy_message" : "gateway.auth.keyring.clear_message"))}</p>`,
                actions: [
                    {
                        id: "clear",
                        label: i18n.translate(actionKey),
                        variant: "cancel",
                    },
                    {
                        id: "cancel",
                        label: i18n.translate("ui.reuse.cancel"),
                        variant: "neutral",
                    },
                ],
            })) === "clear"
        );
    }

    async function readNewKeyringPassword() {
        const formBuilder = createFormBuilder(
            { i18n, escapeHtml },
            {
                formId: "keyring-change-password-form",
                formClassName: "keyring-password-form",
                includeSubmitButton: false,
                fields: [
                    {
                        name: "password",
                        labelKey: "gateway.auth.keyring.new_password",
                        type: "password",
                        required: true,
                        attributes: { autocomplete: "new-password" },
                    },
                    {
                        name: "confirmation",
                        labelKey: "gateway.auth.keyring.confirm_password",
                        type: "password",
                        required: true,
                        attributes: { autocomplete: "new-password" },
                        criteria: [
                            {
                                id: "keyring-password-change-match",
                                type: "custom",
                                test: (value, values) =>
                                    value === values.password,
                                messageKey:
                                    "adapter.auth.keyring.setup_password_match",
                                mode: "submit",
                            },
                        ],
                    },
                ],
            },
        );
        let formController = null;
        const result = await openOwnedPopup({
            title: i18n.translate("gateway.auth.keyring.change_password_title"),
            body: formBuilder.render(),
            actions: [
                {
                    id: "change",
                    label: i18n.translate(
                        "gateway.auth.keyring.change_password",
                    ),
                    variant: "confirm",
                },
                {
                    id: "cancel",
                    label: i18n.translate("ui.reuse.cancel"),
                    variant: "cancel",
                },
            ],
            onOpen(overlay, dismiss) {
                dismissCurrentPopup = dismiss;
                if (actions.signal.aborted) {
                    dismiss();
                    return;
                }
                actions.signal.addEventListener("abort", dismiss, {
                    once: true,
                });
                const formElement = overlay.querySelector(
                    "#keyring-change-password-form",
                );
                if (formElement instanceof HTMLFormElement) {
                    formController = formBuilder.attach(formElement);
                    formElement.elements.namedItem("password")?.focus();
                }
            },
            onAction: (actionId) =>
                actionId !== "change" ||
                Boolean(formController?.validateAll(true)),
        });
        if (result !== "change" || !formController) return "";
        return String(formController.getValues().password ?? "");
    }

    function bindActions() {
        settingsRoot.querySelector("#settings-keyring-retry")?.addEventListener(
            "click",
            () => {
                loadState = "loading";
                rerender();
                void section.onRender();
            },
            { signal: actions.signal },
        );
        unbindSecretVisibility?.();
        unbindSecretVisibility = bindSecretVisibilityToggles({
            root: settingsRoot.querySelector("#settings-keyring-manager"),
        });
        settingsRoot
            .querySelector("#settings-keyring-create")
            ?.addEventListener("click", async () => {
                if (await createKeyring()) await section.onRender();
            });
        settingsRoot
            .querySelector('[data-keyring-section="keys"]')
            ?.addEventListener("toggle", (event) => {
                keysExpanded = event.currentTarget.open;
            });
        settingsRoot
            .querySelector('[data-keyring-section="logs"]')
            ?.addEventListener("toggle", (event) => {
                logsExpanded = event.currentTarget.open;
            });
        for (const [selector, pager] of [
            ['[data-keyring-section="keys"]', keyPagination],
            ['[data-keyring-section="logs"]', eventPagination],
        ]) {
            bindPaginationControls(
                settingsRoot.querySelector(selector),
                pager,
                {
                    onChange: () =>
                        preservePaginationFocus(
                            settingsRoot,
                            rerender,
                            selector,
                        ),
                },
            );
        }
        settingsRoot
            .querySelector("#settings-keyring-toggle")
            ?.addEventListener(
                "click",
                async () => {
                    if (isKeyringUnlocked()) await lockKeyring();
                    else if (!(await promptToUnlock())) {
                        rerender();
                        return;
                    }
                    rerender();
                },
                { once: true },
            );
        settingsRoot
            .querySelector("#settings-keyring-relock")
            ?.addEventListener(
                "change",
                async (event) => {
                    await setKeyringRelockMinutes(Number(event.target.value));
                    showToast(
                        i18n.translate("gateway.auth.keyring.timeout_saved"),
                        {
                            variant: "success",
                        },
                    );
                    rerender();
                },
                { once: true },
            );
        settingsRoot.querySelector("#settings-keyring-add")?.addEventListener(
            "click",
            async () => {
                if (!isKeyringUnlocked()) return;
                const input = await readEntryInput();
                if (!input || actions.signal.aborted) return;
                await keyring.set(input.id, input.value, {
                    label: input.label,
                });
                rerender();
                showToast(i18n.translate("gateway.auth.keyring.saved"), {
                    variant: "success",
                });
            },
            { once: true },
        );
        settingsRoot.querySelector("#settings-keyring-clear")?.addEventListener(
            "click",
            async () => {
                const destroy = !isKeyringUnlocked();
                if (!(await confirmClearKeyring(destroy))) return;
                if (actions.signal.aborted) return;
                const completed = destroy
                    ? await destroyKeyring()
                    : await clearKeyringValues();
                if (destroy) {
                    rerender();
                    return;
                }
                if (!completed) return;
                rerender();
                showToast(i18n.translate("gateway.auth.keyring.cleared"), {
                    variant: "success",
                });
            },
            { once: true },
        );
        settingsRoot
            .querySelector("#settings-keyring-change-password")
            ?.addEventListener(
                "click",
                async () => {
                    const password = await readNewKeyringPassword();
                    if (!password || actions.signal.aborted) return;
                    await changeKeyringPassword(password);
                    rerender();
                    showToast(
                        i18n.translate("gateway.auth.keyring.password_changed"),
                        {
                            variant: "success",
                        },
                    );
                },
                { once: true },
            );
        settingsRoot.querySelectorAll("[data-keyring-id]").forEach((row) => {
            const id = row.getAttribute("data-keyring-id");
            const toggleDetail = (event) => {
                if (event?.target?.closest?.("button")) return;
                if (
                    event?.type === "keydown" &&
                    !["Enter", " "].includes(event.key)
                )
                    return;
                event?.preventDefault?.();
                const detail = row.nextElementSibling;
                if (!detail?.matches?.("[data-keyring-detail]")) return;
                const expanded = detail.hidden;
                detail.hidden = !expanded;
                row.setAttribute("aria-expanded", String(expanded));
            };
            row.addEventListener("click", toggleDetail, { once: false });
            row.addEventListener("keydown", toggleDetail, { once: false });
            row.querySelector("[data-keyring-edit]")?.addEventListener(
                "click",
                async () => {
                    const entry = listKeyringEntries().find(
                        (candidate) => candidate.id === id,
                    );
                    if (!entry) return;
                    if (!isKeyringUnlocked()) return;
                    const input = await readEntryInput(entry);
                    if (!input) return;
                    await keyring.set(id, input.value, {
                        label: input.label,
                    });
                    rerender();
                    showToast(i18n.translate("gateway.auth.keyring.saved"), {
                        variant: "success",
                    });
                },
                { once: true },
            );
            row.querySelector("[data-keyring-delete]")?.addEventListener(
                "click",
                async () => {
                    if (!isKeyringUnlocked()) return;
                    await deleteKeyringValue(id);
                    rerender();
                    showToast(i18n.translate("gateway.auth.keyring.deleted"), {
                        variant: "success",
                    });
                },
                { once: true },
            );
        });
    }

    const section = {
        id: "keyring",
        label: i18n.translate("gateway.auth.keyring.section_title"),
        heading: i18n.translate("gateway.auth.keyring.section_title"),
        preferenceKey: "settings-keyring-layout",
        renderContent: () =>
            `<section class="settings-keyring-manager" id="settings-keyring-manager">${renderManager()}</section>`,
        async onRender() {
            if (actions.signal.aborted) return;
            const sequence = ++loadSequence;
            // Read on entry, not when the Settings catalog constructs this section.
            // Snapshot the current actor before subscribing to later identity changes.
            const reading = readKeyringState().then(
                (state) => ({ state }),
                (error) => ({ error }),
            );
            if (!watchingEvents) {
                window.addEventListener(
                    "cognis:keyring-event",
                    handleKeyringEvent,
                    { signal: actions.signal },
                );
                watchingEvents = true;
            }
            await Promise.all([
                ensurePageStylesheet(
                    "/static/adapters/auth/keyring/settings.css",
                ),
                ensurePageStylesheet("/static/styles/reuse/page-sections.css"),
            ]);
            const result = await reading;
            if (actions.signal.aborted || sequence !== loadSequence) return;
            loadState = result.error ? "unavailable" : "ready";
            if (result.state) keyringPresent = result.state.exists === true;
            if (result.error) {
                void log("error", "[keyring] settings metadata unavailable", {
                    component: "auth-keyring",
                    operation: "readSettings",
                    errorName: result.error.name,
                });
                showToast(i18n.translate("gateway.auth.keyring.unavailable"), {
                    variant: "error",
                });
            }
            rerender();
        },
        isDirty: () => false,
        async save() {},
        commit() {},
        discard() {},
    };
    return section;
}
