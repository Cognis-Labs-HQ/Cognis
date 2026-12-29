import { bindCapability } from "/static/reuse/capabilities.js";
import { ACCESS_ROLES, getRoleLabel } from "/static/reuse/access-role.js";
import { ensurePageStylesheet } from "/static/reuse/page-styles.js";
import { renderMarkdown } from "/static/reuse/markdown-renderer.js";
import { formatDateTime } from "/static/reuse/timestamp.js";
import {
    isTrustedHttpUrl,
    loadTrustedDomains,
} from "/static/reuse/trusted-domains.js";

const log = bindCapability("ui:log");

/**
 * Broadcast administration section for the notification gateway.
 *
 * Contributes broadcast creation and status management controls to the
 * Administration page as its own section.
 *
 * Public exports:
 *   createAdminSection({ i18n, apiFetch, escapeHtml, showToast, openPopup, signal }) — returns a
 *     page-composer-compatible element definition with a dataReady promise.
 *
 * Usage:
 *   const mod = await import('/static/gateways/notify/broadcast-admin-section.js');
 *   const def = mod.createAdminSection({ i18n, apiFetch, escapeHtml, showToast, openPopup, signal });
 *   await def.dataReady;
 *
 * @param {{ i18n: object, apiFetch: Function, escapeHtml: Function, showToast: Function, openPopup: Function, signal?: AbortSignal }} deps
 * @returns {{ id: string, label: string, dataReady: Promise<void>, subComposerOptions: object }}
 */
export function createAdminSection({
    i18n,
    apiFetch,
    escapeHtml,
    showToast,
    openPopup,
    signal,
}) {
    const stylesheetReady = ensurePageStylesheet(
        "/static/gateways/notify/broadcast-admin.css",
    );

    async function loadUsers() {
        const response = await apiFetch("/api/v1/users");
        if (!response.ok) return [];
        const payload = await response.json();
        return Array.isArray(payload?.data) ? payload.data : [];
    }

    let availableRoles = ACCESS_ROLES;
    async function loadBroadcasts() {
        const response = await apiFetch("/api/v1/notify/broadcasts");
        if (!response.ok) return [];
        const payload = await response.json();
        if (Array.isArray(payload?.availableRoles))
            availableRoles = payload.availableRoles;
        return Array.isArray(payload?.data) ? payload.data : [];
    }

    async function loadBroadcastStates(broadcastId) {
        const response = await apiFetch(
            `/api/v1/notify/broadcasts/${encodeURIComponent(broadcastId)}/states`,
        );
        if (!response.ok) return [];
        const payload = await response.json();
        return Array.isArray(payload?.data) ? payload.data : [];
    }

    function parseDateTimeLocalInput(inputValue) {
        const normalizedValue = String(inputValue ?? "").trim();
        if (!normalizedValue) {
            return { isInvalid: false, value: null };
        }
        const parsedDate = Date.parse(normalizedValue);
        if (!Number.isFinite(parsedDate)) {
            return { isInvalid: true, value: null };
        }
        return { isInvalid: false, value: parsedDate };
    }

    function resolveUserRole(userRecord) {
        const declaredRole = String(userRecord?.role ?? "").trim();
        if (declaredRole) return declaredRole;
        return "user";
    }

    function renderScheduleText(broadcast) {
        const startText = broadcast.startAt
            ? formatDateTime(broadcast.startAt)
            : "";
        const endText = broadcast.endAt ? formatDateTime(broadcast.endAt) : "";
        if (startText && endText) {
            return `${startText} → ${endText}`;
        }
        return startText || endText || "—";
    }

    function getTargetedUsersForBroadcast(broadcast, userRows) {
        const targetRoles = Array.isArray(broadcast.targetRoles)
            ? new Set(broadcast.targetRoles.map((role) => String(role)))
            : new Set();
        if (!targetRoles.size) return [];
        return userRows
            .filter((userRecord) =>
                targetRoles.has(resolveUserRole(userRecord)),
            )
            .map((userRecord) => {
                const username = String(userRecord?.username ?? "").trim();
                return {
                    accountId: username,
                    username,
                };
            })
            .filter((targetUser) => targetUser.accountId.length > 0)
            .sort((leftUser, rightUser) =>
                leftUser.username.localeCompare(rightUser.username),
            );
    }

    function renderBroadcastRows(broadcastRows) {
        if (!broadcastRows.length) {
            return `
        <tr>
          <td colspan="8" class="notif-broadcast-empty-cell">${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_none"))}</td>
        </tr>
      `;
        }

        return broadcastRows
            .map((broadcast) => {
                const roleText = Array.isArray(broadcast.targetRoles)
                    ? broadcast.targetRoles
                          .map((role) => getRoleLabel(i18n, role))
                          .join(", ")
                    : "";
                const statusText = broadcast.enabled
                    ? i18n.translate("ui.reuse.enabled")
                    : i18n.translate("ui.reuse.disabled");
                const toggleAction = broadcast.enabled ? "disable" : "enable";
                const toggleLabel = broadcast.enabled
                    ? i18n.translate("ui.reuse.disable")
                    : i18n.translate("ui.reuse.enable");
                const title = escapeHtml(broadcast.title ?? "");
                const deleteLabel = escapeHtml(
                    i18n.translate("ui.reuse.delete"),
                );
                const detailsCell = broadcast.requireAcknowledgement
                    ? `<button type="button" class="btn-neutral notif-broadcast-details" aria-expanded="false" aria-label="${escapeHtml(detailRowLabel(false))} · ${title}"><span class="notif-broadcast-row-indicator" aria-hidden="true">▸</span>${escapeHtml(i18n.translate("ui.reuse.yes"))}</button>`
                    : escapeHtml(i18n.translate("ui.reuse.no"));
                const expandableAttributes = broadcast.requireAcknowledgement
                    ? ' data-expandable="true"'
                    : "";

                return `
          <tr class="notif-broadcast-row${broadcast.requireAcknowledgement ? " notif-broadcast-row--expandable" : ""}" data-broadcast-id="${escapeHtml(broadcast.id)}"${expandableAttributes}>
            <td>${title}</td>
            <td class="notif-broadcast-message-cell">${renderMarkdown(broadcast.message ?? "")}</td>
            <td>${escapeHtml(roleText)}</td>
            <td>${escapeHtml(renderScheduleText(broadcast))}</td>
            <td>${escapeHtml(broadcast.displayMode === "popup" ? i18n.translate("gateway.notify.admin.broadcast_mode_popup") : i18n.translate("gateway.notify.admin.broadcast_mode_bar"))}</td>
            <td>${detailsCell}</td>
            <td>
              <span class="state-pill ${broadcast.enabled ? "pill-active" : "pill-disabled"}">${escapeHtml(statusText)}</span>
            </td>
            <td><div class="notif-broadcast-actions">
              <button type="button" class="notif-broadcast-toggle ${broadcast.enabled ? "btn-cancel btn-pause" : "btn-confirm btn-play"}" data-broadcast-action="${toggleAction}" title="${escapeHtml(toggleLabel)}" aria-label="${escapeHtml(toggleLabel)} · ${title}"></button>
              <button type="button" class="btn-cancel btn-trash notif-broadcast-delete" data-broadcast-action="delete" title="${deleteLabel}" aria-label="${deleteLabel} · ${title}"></button>
            </div></td>
          </tr>
        `;
            })
            .join("");
    }

    function renderBroadcastContent(broadcastRows) {
        const roleCheckboxes = availableRoles
            .map(
                (role) => `
          <tr><td><label class="notif-checkbox-option">
            <input type="checkbox" name="broadcastRoles" checked value="${escapeHtml(role)}" />
            <span>${escapeHtml(getRoleLabel(i18n, role))}</span>
          </label></td></tr>
        `,
            )
            .join("");

        return `
      <div class="notif-broadcast-panel">
        <div class="notif-debug-fields">
          <label class="notif-debug-field notif-debug-field--full">
            ${i18n.translate("gateway.notify.admin.broadcast_title")}
            <input name="broadcastTitle" type="text" />
          </label>
          <label class="notif-debug-field notif-debug-field--full">
            ${i18n.translate("gateway.notify.admin.broadcast_message")}
            <textarea name="broadcastMessage" rows="4"></textarea>
          </label>
          <label class="notif-debug-field">
            ${i18n.translate("gateway.notify.admin.broadcast_mode")}
            <select name="broadcastMode" class="theme-select">
              <option value="bar">${i18n.translate("gateway.notify.admin.broadcast_mode_bar")}</option>
              <option value="popup">${i18n.translate("gateway.notify.admin.broadcast_mode_popup")}</option>
            </select>
          </label>
          <label class="notif-debug-field">
            ${i18n.translate("gateway.notify.admin.broadcast_start")}
            <input name="broadcastStartAt" type="datetime-local" class="notif-broadcast-datetime-input" />
          </label>
          <label class="notif-debug-field">
            ${i18n.translate("gateway.notify.admin.broadcast_end")}
            <input name="broadcastEndAt" type="datetime-local" class="notif-broadcast-datetime-input" />
          </label>
          <label class="notif-debug-field notif-debug-field--full">
            ${i18n.translate("gateway.notify.admin.broadcast_redirect")}
            <input name="broadcastRedirectUrl" type="url" placeholder="/dashboard" />
          </label>
          <div class="notif-debug-field notif-debug-field--full">
            <table class="notif-broadcast-role-options">
              <caption>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_roles"))}</caption>
              <thead><tr><th scope="col">
            <label class="notif-checkbox-option">
              <input type="checkbox" name="broadcastAll" checked />
              <span>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_all_users"))}</span>
            <span class="notif-role-count" aria-hidden="true"></span></label></th></tr></thead>
            <tbody>${roleCheckboxes}</tbody></table>
          </div>
          <div class="notif-debug-field notif-debug-field--full">
            <label class="notif-broadcast-switch-field">
              <span class="notif-broadcast-toggle-label">${i18n.translate("gateway.notify.admin.broadcast_require_ack")}</span>
              <span class="switch switch--inline">
                <input name="broadcastRequireAck" type="checkbox" />
                <span class="slider"></span>
              </span>
            </label>
          </div>
          <div class="notif-debug-field notif-debug-field--full">
            <label class="notif-broadcast-switch-field">
              <span class="notif-broadcast-toggle-label">${i18n.translate("gateway.notify.admin.broadcast_enable_immediately")}</span>
              <span class="switch switch--inline">
                <input name="broadcastEnabled" type="checkbox" checked />
                <span class="slider"></span>
              </span>
            </label>
          </div>
        </div>
        <div class="notif-debug-actions">
          <button class="btn-animated notif-broadcast-create" type="button">${i18n.translate("gateway.notify.admin.broadcast_create")}</button>
        </div>
        <div class="notif-broadcast-table-wrap">
          <table class="notif-broadcast-table">
            <thead>
              <tr>
                <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_table_title"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_table_message"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_table_roles"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_table_schedule"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_table_mode"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_table_ack"))}</th>
                <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_table_status"))}</th>
                <th>${escapeHtml(i18n.translate("ui.reuse.actions"))}</th>
              </tr>
            </thead>
            <tbody class="notif-broadcast-table-body">
              ${renderBroadcastRows(broadcastRows)}
            </tbody>
          </table>
        </div>
      </div>
    `;
    }

    let userRows = [];
    let broadcastRows = [];
    const acknowledgementCache = new Map();

    const dataReady = Promise.all([
        stylesheetReady,
        loadUsers(),
        loadBroadcasts(),
    ]).then(([, loadedUserRows, loadedBroadcastRows]) => {
        userRows = loadedUserRows;
        broadcastRows = loadedBroadcastRows;
    });

    function findBroadcastById(broadcastId) {
        return broadcastRows.find(
            (broadcast) => String(broadcast.id) === String(broadcastId),
        );
    }

    function renderAcknowledgementStatusDetails(targetUsers, stateRows) {
        if (!targetUsers.length) {
            return `<p class="notif-broadcast-ack-empty">${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_ack_no_targets"))}</p>`;
        }

        const stateByAccountId = new Map(
            stateRows.map((stateRecord) => [
                String(stateRecord.accountId ?? ""),
                stateRecord,
            ]),
        );

        const targetUserRows = targetUsers
            .map((targetUser) => {
                const stateRow = stateByAccountId.get(targetUser.accountId);
                const acknowledgedAt =
                    stateRow?.acknowledgedAt == null
                        ? null
                        : Number(stateRow.acknowledgedAt);
                const dismissedAt =
                    stateRow?.dismissedAt == null
                        ? null
                        : Number(stateRow.dismissedAt);

                let stateLabel = i18n.translate(
                    "gateway.notify.admin.broadcast_ack_state_pending",
                );
                let stateClassName = "pill-available";
                let stateTimestamp = "—";

                if (acknowledgedAt) {
                    stateLabel = i18n.translate(
                        "gateway.notify.admin.broadcast_ack_state_acknowledged",
                    );
                    stateClassName = "pill-active";
                    stateTimestamp = formatDateTime(acknowledgedAt);
                } else if (dismissedAt) {
                    stateLabel = i18n.translate(
                        "gateway.notify.admin.broadcast_ack_state_dismissed",
                    );
                    stateClassName = "pill-disabled";
                    stateTimestamp = formatDateTime(dismissedAt);
                }

                return `
              <tr>
                <td>${escapeHtml(targetUser.username)}</td>
                <td><span class="state-pill ${stateClassName}">${escapeHtml(stateLabel)}</span></td>
                <td>${escapeHtml(stateTimestamp)}</td>
              </tr>
            `;
            })
            .join("");

        return `
        <table class="notif-broadcast-ack-table">
          <thead>
            <tr>
              <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_ack_user"))}</th>
              <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_ack_state"))}</th>
              <th>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_ack_timestamp"))}</th>
            </tr>
          </thead>
          <tbody>
            ${targetUserRows}
          </tbody>
        </table>
      `;
    }

    function removeAcknowledgementDetailRow(broadcastRow) {
        const nextRow = broadcastRow.nextElementSibling;
        if (
            nextRow instanceof HTMLTableRowElement &&
            nextRow.classList.contains("notif-broadcast-ack-row")
        ) {
            nextRow.remove();
        }
    }

    function detailRowLabel(isExpanded) {
        return isExpanded
            ? i18n.translate("gateway.notify.admin.broadcast_collapse_details")
            : i18n.translate("gateway.notify.admin.broadcast_expand_details");
    }

    function setBroadcastRowExpandedState(broadcastRow, isExpanded) {
        broadcastRow.classList.toggle(
            "notif-broadcast-row--expanded",
            isExpanded,
        );
        const button = broadcastRow.querySelector(".notif-broadcast-details");
        button.setAttribute("aria-expanded", String(isExpanded));
        button.setAttribute(
            "aria-label",
            detailRowLabel(isExpanded) +
                " · " +
                broadcastRow.cells[0].textContent,
        );
    }

    function collapseExpandedBroadcastRows(root, exceptBroadcastId = null) {
        root.querySelectorAll(".notif-broadcast-row--expanded").forEach(
            (row) => {
                if (!(row instanceof HTMLTableRowElement)) return;
                if (
                    exceptBroadcastId !== null &&
                    String(row.dataset.broadcastId ?? "") === exceptBroadcastId
                ) {
                    return;
                }
                removeAcknowledgementDetailRow(row);
                setBroadcastRowExpandedState(row, false);
            },
        );
    }

    function getBroadcastCreateValidationError({
        titleValue,
        messageValue,
        targetRoles,
        startAtInput,
        endAtInput,
        redirectUrlValue,
        trustedDomains,
    }) {
        if (!titleValue) {
            return i18n.translate(
                "gateway.notify.admin.broadcast_error_missing_title",
            );
        }
        if (!messageValue) {
            return i18n.translate(
                "gateway.notify.admin.broadcast_error_missing_message",
            );
        }
        if (!targetRoles.length) {
            return i18n.translate(
                "gateway.notify.admin.broadcast_error_missing_roles",
            );
        }
        if (startAtInput.isInvalid || endAtInput.isInvalid) {
            return i18n.translate(
                "gateway.notify.admin.broadcast_error_invalid_timestamp",
            );
        }
        const hasStartAt = startAtInput.value !== null;
        const hasEndAt = endAtInput.value !== null;
        if (hasStartAt !== hasEndAt) {
            return i18n.translate(
                "gateway.notify.admin.broadcast_error_partial_window",
            );
        }
        if (
            startAtInput.value !== null &&
            endAtInput.value !== null &&
            startAtInput.value >= endAtInput.value
        ) {
            return i18n.translate(
                "gateway.notify.admin.broadcast_error_invalid_range",
            );
        }
        if (
            redirectUrlValue &&
            !isTrustedHttpUrl(redirectUrlValue, {
                baseUrl: window.location.origin,
                trustedDomains,
            })
        ) {
            return i18n.translate(
                "gateway.notify.admin.broadcast_error_invalid_redirect",
            );
        }
        return null;
    }

    function resolveBroadcastCreateErrorMessage(errorCode) {
        const errorMessageByCode = {
            missing_broadcast_title:
                "gateway.notify.admin.broadcast_error_missing_title",
            missing_broadcast_message:
                "gateway.notify.admin.broadcast_error_missing_message",
            missing_broadcast_roles:
                "gateway.notify.admin.broadcast_error_missing_roles",
            invalid_broadcast_timestamp:
                "gateway.notify.admin.broadcast_error_invalid_timestamp",
            partial_broadcast_window:
                "gateway.notify.admin.broadcast_error_partial_window",
            invalid_broadcast_window_range:
                "gateway.notify.admin.broadcast_error_invalid_range",
            invalid_broadcast_redirect:
                "gateway.notify.admin.broadcast_error_invalid_redirect",
        };
        const messageKey = errorMessageByCode[errorCode];
        return messageKey
            ? i18n.translate(messageKey)
            : i18n.translate("gateway.notify.admin.broadcast_create_failed");
    }

    async function refreshBroadcastTable(root) {
        broadcastRows = await loadBroadcasts();
        renderTable(root);
    }

    function renderTable(root) {
        const tableBody = root.querySelector(".notif-broadcast-table-body");
        if (!(tableBody instanceof HTMLElement)) return;
        tableBody.innerHTML = renderBroadcastRows(broadcastRows);
        labelBroadcastCells(root);
    }

    async function ensureAcknowledgementStateRows(broadcastId) {
        if (!acknowledgementCache.has(broadcastId)) {
            const stateRows = await loadBroadcastStates(broadcastId);
            acknowledgementCache.set(broadcastId, stateRows);
        }
        return acknowledgementCache.get(broadcastId) ?? [];
    }

    async function toggleBroadcastDetailRow(root, broadcastRow) {
        const broadcastId = String(
            broadcastRow.dataset.broadcastId ?? "",
        ).trim();
        if (!broadcastId) return;
        const isExpanded = broadcastRow.classList.contains(
            "notif-broadcast-row--expanded",
        );
        if (isExpanded) {
            removeAcknowledgementDetailRow(broadcastRow);
            setBroadcastRowExpandedState(broadcastRow, false);
            return;
        }

        const broadcast = findBroadcastById(broadcastId);
        if (!broadcast) return;
        const targetUsers = getTargetedUsersForBroadcast(broadcast, userRows);

        collapseExpandedBroadcastRows(root, broadcastId);
        setBroadcastRowExpandedState(broadcastRow, true);

        try {
            const stateRows = await ensureAcknowledgementStateRows(broadcastId);
            if (
                signal?.aborted ||
                !broadcastRow.isConnected ||
                !broadcastRow.classList.contains(
                    "notif-broadcast-row--expanded",
                )
            )
                return;
            removeAcknowledgementDetailRow(broadcastRow);
            broadcastRow.insertAdjacentHTML(
                "afterend",
                `
              <tr class="notif-broadcast-ack-row" data-parent-id="${escapeHtml(
                  broadcastId,
              )}">
                <td colspan="8">
                  ${renderAcknowledgementStatusDetails(targetUsers, stateRows)}
                </td>
              </tr>
            `,
            );
        } catch {
            setBroadcastRowExpandedState(broadcastRow, false);
            showToast(
                i18n.translate("gateway.notify.admin.broadcast_details_failed"),
                {
                    variant: "error",
                },
            );
        }
    }

    function labelBroadcastCells(panel) {
        const headings = panel.querySelectorAll(
            ".notif-broadcast-table > thead th",
        );
        panel.querySelectorAll(".notif-broadcast-row").forEach((row) => {
            Array.from(row.cells).forEach((cell, index) => {
                cell.dataset.label = headings[index].textContent;
            });
        });
    }

    function bindBroadcastSection(root) {
        const panel = root.querySelector(".notif-broadcast-panel");
        if (!(panel instanceof HTMLElement)) return;

        labelBroadcastCells(panel);
        const allUsers = panel.querySelector('[name="broadcastAll"]');
        const roles = Array.from(
            panel.querySelectorAll('[name="broadcastRoles"]'),
        );
        const count = panel.querySelector(".notif-role-count");
        function syncSelection() {
            const selected = roles.filter((input) => input.checked).length;
            allUsers.disabled = !roles.length;
            allUsers.checked = selected > 0 && selected === roles.length;
            allUsers.indeterminate = selected > 0 && selected < roles.length;
            count.textContent = `${selected} / ${roles.length}`;
        }
        allUsers.addEventListener("change", () => {
            roles.forEach((input) => {
                input.checked = allUsers.checked;
            });
            syncSelection();
        });
        roles.forEach((input) =>
            input.addEventListener("change", syncSelection),
        );
        syncSelection();
        const createButton = panel.querySelector(".notif-broadcast-create");
        createButton?.addEventListener("click", async () => {
            const titleInput = panel.querySelector('[name="broadcastTitle"]');
            const messageInput = panel.querySelector(
                '[name="broadcastMessage"]',
            );
            const modeSelect = panel.querySelector('[name="broadcastMode"]');
            const startInput = panel.querySelector('[name="broadcastStartAt"]');
            const endInput = panel.querySelector('[name="broadcastEndAt"]');
            const redirectInput = panel.querySelector(
                '[name="broadcastRedirectUrl"]',
            );
            const requireAckInput = panel.querySelector(
                '[name="broadcastRequireAck"]',
            );
            const enabledInput = panel.querySelector(
                '[name="broadcastEnabled"]',
            );
            const selectedRoleInputs = Array.from(
                panel.querySelectorAll('[name="broadcastRoles"]:checked'),
            );

            const titleValue =
                titleInput instanceof HTMLInputElement
                    ? titleInput.value.trim()
                    : "";
            const messageValue =
                messageInput instanceof HTMLTextAreaElement
                    ? messageInput.value.trim()
                    : "";
            const modeValue =
                modeSelect instanceof HTMLSelectElement
                    ? modeSelect.value
                    : "bar";
            const startAtInput = parseDateTimeLocalInput(
                startInput instanceof HTMLInputElement ? startInput.value : "",
            );
            const endAtInput = parseDateTimeLocalInput(
                endInput instanceof HTMLInputElement ? endInput.value : "",
            );
            const redirectUrlValue =
                redirectInput instanceof HTMLInputElement
                    ? redirectInput.value.trim()
                    : "";
            const requireAcknowledgementValue =
                requireAckInput instanceof HTMLInputElement
                    ? requireAckInput.checked
                    : false;
            const enabledValue =
                enabledInput instanceof HTMLInputElement
                    ? enabledInput.checked
                    : true;
            const targetRoles = selectedRoleInputs
                .map((selectedRoleInput) =>
                    selectedRoleInput instanceof HTMLInputElement
                        ? selectedRoleInput.value
                        : "",
                )
                .filter(Boolean);
            const trustedDomains = await loadTrustedDomains(apiFetch);

            const validationMessage = getBroadcastCreateValidationError({
                titleValue,
                messageValue,
                targetRoles,
                startAtInput,
                endAtInput,
                redirectUrlValue,
                trustedDomains,
            });
            if (validationMessage) {
                showToast(validationMessage, {
                    variant: "warning",
                });
                return;
            }

            try {
                const response = await apiFetch("/api/v1/notify/broadcasts", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                        title: titleValue,
                        message: messageValue,
                        displayMode: modeValue,
                        targetRoles,
                        startAt: startAtInput.value,
                        endAt: endAtInput.value,
                        requireAcknowledgement: requireAcknowledgementValue,
                        redirectUrl: redirectUrlValue || null,
                        enabled: enabledValue,
                    }),
                });
                if (!response.ok) {
                    const payload = await response.json().catch(() => null);
                    const errorCode = String(payload?.error?.code ?? "").trim();
                    showToast(resolveBroadcastCreateErrorMessage(errorCode), {
                        variant: "error",
                    });
                    return;
                }
                acknowledgementCache.clear();
                collapseExpandedBroadcastRows(root);
                showToast(
                    i18n.translate("gateway.notify.admin.broadcast_created"),
                    {
                        variant: "success",
                    },
                );
                await refreshBroadcastTable(root);
            } catch {
                showToast(
                    i18n.translate(
                        "gateway.notify.admin.broadcast_create_failed",
                    ),
                    {
                        variant: "error",
                    },
                );
            }
        });

        panel.addEventListener("click", async (event) => {
            const targetNode = event.target;
            if (!(targetNode instanceof Element)) return;

            const row = targetNode.closest(".notif-broadcast-row");
            if (!row || signal?.aborted) return;
            const button = targetNode.closest("[data-broadcast-action]");
            if (button) {
                await changeBroadcast(
                    root,
                    row,
                    button.dataset.broadcastAction,
                );
                return;
            }
            if (
                !row.dataset.expandable ||
                targetNode.closest(
                    "a, input, label, select, textarea, button:not(.notif-broadcast-details)",
                )
            )
                return;
            await toggleBroadcastDetailRow(root, row);
        });
    }

    const pending = new Set();
    async function changeBroadcast(root, row, action) {
        const id = row.dataset.broadcastId;
        const broadcast = findBroadcastById(id);
        if (
            !broadcast ||
            pending.has(id) ||
            !["delete", "enable", "disable"].includes(action)
        )
            return;
        const deleting = action === "delete";
        pending.add(id);
        const buttons = row.querySelectorAll("[data-broadcast-action]");
        buttons.forEach((button) => {
            button.disabled = true;
        });
        try {
            if (deleting) {
                const result = await openPopup({
                    signal,
                    variant: "warning",
                    title: i18n.translate(
                        "gateway.notify.admin.broadcast_delete_title",
                    ),
                    body: `<p><strong>${escapeHtml(broadcast.title)}</strong></p><p>${escapeHtml(i18n.translate("gateway.notify.admin.broadcast_delete_body"))}</p>`,
                    actions: [
                        {
                            id: "cancel",
                            label: i18n.translate("ui.reuse.cancel"),
                            variant: "neutral",
                        },
                        {
                            id: "delete",
                            label: i18n.translate("ui.reuse.delete"),
                            variant: "cancel",
                        },
                    ],
                });
                if (result !== "delete" || signal?.aborted || !row.isConnected)
                    return;
            }
            const path = `/api/v1/notify/broadcasts/${encodeURIComponent(id)}`;
            const response = await apiFetch(
                deleting ? path : path + "/" + action,
                { method: deleting ? "DELETE" : "POST", signal },
            );
            if (signal?.aborted) return;
            if (!response.ok) throw new Error("broadcast_action_failed");
            acknowledgementCache.delete(id);
            if (deleting)
                broadcastRows = broadcastRows.filter(
                    (entry) => entry.id !== id,
                );
            else broadcast.enabled = action === "enable";
            collapseExpandedBroadcastRows(root);
            renderTable(root);
            showToast(
                i18n.translate(
                    deleting
                        ? "gateway.notify.admin.broadcast_deleted"
                        : action === "enable"
                          ? "gateway.notify.admin.broadcast_enabled"
                          : "gateway.notify.admin.broadcast_disabled",
                ),
                { variant: "success" },
            );
        } catch (error) {
            if (signal?.aborted || error?.name === "AbortError") return;
            void log("error", "broadcast_action_failed", {
                component: "notify-gateway",
                operation: "changeBroadcast",
                broadcastId: id,
                action,
                errorName: error?.name,
            });
            showToast(
                i18n.translate(
                    deleting
                        ? "gateway.notify.admin.broadcast_delete_failed"
                        : "gateway.notify.admin.broadcast_toggle_failed",
                ),
                { variant: "error" },
            );
        } finally {
            pending.delete(id);
            buttons.forEach((button) => {
                button.disabled = false;
            });
        }
    }

    return {
        id: "broadcasts",
        label: i18n.translate("gateway.notify.admin.broadcast_label"),
        dataReady,
        subComposerOptions: {
            allowCustomization: false,
            preferenceKey: "administration-broadcasts-layout",
            heading: i18n.translate("gateway.notify.admin.broadcast_label"),
            elements: [
                {
                    id: "notifications-broadcast",
                    label: i18n.translate(
                        "gateway.notify.admin.broadcast_label",
                    ),
                    pinned: true,
                    render: () => renderBroadcastContent(broadcastRows),
                },
            ],
            onRender: (rootElement) => {
                bindBroadcastSection(rootElement);
            },
        },
    };
}
