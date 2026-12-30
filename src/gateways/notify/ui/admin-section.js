import { requestDelivery } from "/static/reuse/delivery-request.js";
import { bindCapability } from "/static/reuse/capabilities.js";
const log = bindCapability("ui:log");
import { createButtonCooldowns } from "/static/reuse/button-countdown.js";
/**
 * Notification gateway admin debug section.
 *
 * Contributes debug send controls to the Administration page.
 * Exported as a browser ES module; the admin page dynamically imports it
 * via the UIRegistry mechanism.
 *
 * Public exports:
 *   createAdminSection({ i18n, apiFetch, escapeHtml, showToast, signal }) — returns a
 *     page-composer-compatible element definition with a dataReady promise.
 *
 * Usage:
 *   const mod = await import('/static/gateways/notify/admin-section.js');
 *   const def = mod.createAdminSection({ i18n, apiFetch, escapeHtml, showToast, signal });
 *   await def.dataReady;
 *
 * @param {{ i18n: object, apiFetch: Function, escapeHtml: Function, showToast: Function, signal?: AbortSignal }} deps
 * @returns {{ id: string, label: string, dataReady: Promise<void>, subComposerOptions: object }}
 */
export function createAdminSection({
    i18n,
    apiFetch,
    escapeHtml,
    showToast,
    signal: pageSignal,
}) {
    const sends = createButtonCooldowns();
    async function loadCategories() {
        const response = await apiFetch(
            `/api/v1/notify/categories?lang=${encodeURIComponent(i18n.locale)}`,
            {
                signal: pageSignal,
            },
        );
        if (!response.ok) return [];
        const payload = await response.json();
        return payload.data ?? [];
    }

    async function loadUsers() {
        const response = await apiFetch("/api/v1/users", {
            signal: pageSignal,
        });
        if (!response.ok) return [];
        const payload = await response.json();
        return payload.data ?? [];
    }

    let users = [];
    let categories = [];

    const dataReady = Promise.all([loadUsers(), loadCategories()]).then(
        ([userRows, categoryRows]) => {
            users = userRows;
            categories = categoryRows;
        },
    );

    function renderNotificationsDebugContent() {
        const userOptions = users
            .map((userRow) => {
                const escapedUsername = escapeHtml(userRow.username);
                return `<option value="${escapedUsername}">${escapedUsername}</option>`;
            })
            .join("");

        const categoryOptions = categories
            .map(
                (categoryRow) =>
                    `<option value="${escapeHtml(categoryRow.id)}">${escapeHtml(categoryRow.label)}</option>`,
            )
            .join("");

        const noUsers = !users.length
            ? `<p class="notif-debug-empty">${i18n.translate("gateway.notify.admin.debug_no_users")}</p>`
            : "";
        const noCategories = !categories.length
            ? `<p class="notif-debug-empty">${i18n.translate("gateway.notify.admin.debug_no_categories")}</p>`
            : "";

        return `
    <div class="notif-debug-panel">
      ${noUsers}
      ${noCategories}
      <div class="notif-debug-fields">
        <label class="notif-debug-field">
          ${i18n.translate("gateway.notify.admin.debug_target_user")}
          <select name="debugUser" class="theme-select"><option value=""></option>${userOptions}</select>
        </label>
        <label class="notif-debug-field">
          ${i18n.translate("gateway.notify.admin.debug_category")}
          <select name="debugCategory" class="theme-select"><option value=""></option>${categoryOptions}</select>
        </label>
        <label class="notif-debug-field notif-debug-field--full">
          ${i18n.translate("ui.reuse.subject")}
          <input name="debugSubject" type="text" placeholder="${i18n.translate("gateway.notify.admin.debug_subject_placeholder")}" />
        </label>
        <label class="notif-debug-field notif-debug-field--full">
          ${i18n.translate("ui.reuse.message")}
          <textarea name="debugBody" rows="4" placeholder="${i18n.translate("gateway.notify.admin.debug_body_placeholder")}"></textarea>
        </label>
      </div>
      <div class="notif-debug-actions">
        <button class="btn-animated notif-debug-send" type="button">${i18n.translate("gateway.notify.admin.debug_send")}</button>
      </div>
    </div>
  `;
    }

    let view;
    function bindNotificationsDebug(root) {
        const panel = root.querySelector(".notif-debug-panel");
        if (view?.panel === panel && !view.controller.signal.aborted) return;
        view?.controller.abort();
        if (!panel || pageSignal?.aborted) return;
        const controller = new AbortController();
        view = { panel, controller };
        const signal = pageSignal
            ? AbortSignal.any([pageSignal, controller.signal])
            : controller.signal;
        const assertCurrent = () => {
            if (!panel.isConnected) controller.abort();
            signal.throwIfAborted();
        };

        const sendButton = panel.querySelector(".notif-debug-send");
        if (!(sendButton instanceof HTMLButtonElement)) return;

        const recipient = panel.querySelector('[name="debugUser"]');
        const categoryField = panel.querySelector('[name="debugCategory"]');
        const key = () =>
            JSON.stringify([recipient.value, categoryField?.value]);
        const sync = () => sends.bind(sendButton, key(), signal);
        categoryField?.addEventListener("change", sync, { signal });
        recipient?.addEventListener("change", sync, { signal });
        if (recipient) sync();
        sendButton.addEventListener("click", sendDebug, { signal });
        async function sendDebug() {
            const subjectInput = panel.querySelector('[name="debugSubject"]');
            const bodyInput = panel.querySelector('[name="debugBody"]');

            const recipientUsername =
                recipient instanceof HTMLSelectElement ? recipient.value : "";
            const category =
                categoryField instanceof HTMLSelectElement
                    ? categoryField.value
                    : "";
            const subject =
                subjectInput instanceof HTMLInputElement
                    ? subjectInput.value.trim()
                    : "";
            const body =
                bodyInput instanceof HTMLTextAreaElement
                    ? bodyInput.value.trim()
                    : "";

            if (!recipientUsername || !category || !subject || !body) {
                showToast(
                    i18n.translate("gateway.notify.admin.debug_missing_fields"),
                    {
                        variant: "warning",
                    },
                );
                return;
            }

            const fields = [recipient, categoryField, subjectInput, bodyInput];
            const draft = fields.map((field) => field.value);
            const response = await sends
                .run(
                    sendButton,
                    key(),
                    () =>
                        requestDelivery(
                            apiFetch,
                            "/api/v1/notify/send",
                            {
                                signal,
                                method: "POST",
                                headers: {
                                    "content-type": "application/json",
                                },
                                body: JSON.stringify({
                                    recipientUsername,
                                    category,
                                    subject,
                                    body,
                                }),
                            },
                            assertCurrent,
                        ),
                    signal,
                )
                .catch((error) => {
                    if (
                        signal.aborted ||
                        !panel.isConnected ||
                        error?.name === "AbortError"
                    )
                        return;
                    void log("error", "notify_debug_request_failed", {
                        component: "notify-gateway",
                        operation: "debugSend",
                        errorName: error?.name,
                    });
                    showToast(
                        i18n.translate(
                            "gateway.notify.admin.debug_send_failed",
                        ),
                        { variant: "error" },
                    );
                });
            if (!response || signal.aborted || !panel.isConnected) return;
            if (
                response.ok &&
                fields.every((field, index) => field.value === draft[index])
            ) {
                recipient.selectedIndex = 0;
                categoryField.selectedIndex = 0;
                subjectInput.value = "";
                bodyInput.value = "";
                sync();
            }
            showToast(
                response.status === 429
                    ? i18n.translate("ui.reuse.delivery_wait")
                    : response.ok
                      ? i18n.translate("gateway.notify.admin.debug_sent")
                      : i18n.translate(
                            "gateway.notify.admin.debug_send_failed",
                        ),
                { variant: response.ok ? "success" : "error" },
            );
        }
    }

    return {
        id: "notifications",
        label: i18n.translate("ui.reuse.notifications"),
        dataReady,
        subComposerOptions: {
            allowCustomization: false,
            preferenceKey: "administration-notifications-layout",
            heading: i18n.translate("ui.reuse.notifications"),
            elements: [
                {
                    id: "notifications-debug",
                    label: i18n.translate("ui.reuse.debug"),
                    pinned: true,
                    render: () => renderNotificationsDebugContent(),
                },
            ],
            onUnmount: () => {
                view?.controller.abort();
                view = undefined;
            },
            onRender: (rootElement) => {
                bindNotificationsDebug(rootElement);
            },
        },
    };
}
