import { createButtonCooldowns } from "../../reuse/button-countdown.js";
import { bindCapability } from "../../reuse/capabilities.js";

import { guides } from "./guides.js";
import { ensurePageStylesheet } from "../../reuse/page-styles.js";
import { createCollapsibleSectionComposer } from "../../reuse/collapsible-section-composer.js";
import { createUserDetailsReader } from "./details.js";
import { apiFetch } from "../../reuse/api-client.js";
import { applyDocumentTitle, createI18n } from "../../reuse/i18n.js";
import { createPageComposer } from "../../reuse/page-composer/index.js";
import { mountWhenDirect } from "../../reuse/page-entry.js";
import { openPopup } from "../../reuse/popup.js";
import { escapeHtml } from "../../reuse/escape-html.js";
import { showToast } from "../../reuse/toast.js";
import { createRepromptGuard } from "/static/gateways/auth/reuse/password-confirmation.js";
import { loadLoginMethods } from "/static/gateways/auth/login-client.js";
import { openHamburgerMenu } from "../../reuse/hamburger-menu.js";
import { uiCtx } from "../../reuse/ui-ctx.js";
import {
    ACCESS_ROLES,
    getRoleLabel,
    hasMinAccessRole,
} from "../../reuse/access-role.js";

const log = bindCapability("ui:log");

let root = null;
let i18n = null;
let reprompt = null;
let users = [];
let emailDeliveryAvailable = false;
let resendCooldowns;
let composer = null;
let elements = [];
let leadingControlsHtml = "";
let providerIcons = new Map();
let readUserDetails;
let pageSignal;

const QUOTA_UNITS = [
    { id: "B", multiplier: 1 },
    { id: "KiB", multiplier: 1024 },
    { id: "MiB", multiplier: 1024 ** 2 },
    { id: "GiB", multiplier: 1024 ** 3 },
    { id: "TiB", multiplier: 1024 ** 4 },
];

function getCurrentRole() {
    return (localStorage.getItem("cognis_role") ?? "user").trim();
}

function buildElements() {
    const estimatedHeight = Math.max(6, Math.ceil(users.length * 0.65 + 2));
    elements = [
        {
            id: "users-table",
            label: i18n.t("ui.reuse.users"),
            pinned: true,
            gridSize: {
                default: [12, estimatedHeight],
                min: [6, 5],
                max: "full",
            },
            render: () => renderUsersList(),
        },
    ];
}

async function loadUsers() {
    const response = await apiFetch("/api/v1/users", { signal: pageSignal });
    if (!response.ok)
        throw Object.assign(new Error("users_list_unavailable"), {
            status: response.status,
        });
    const payload = await response.json();
    return payload.data ?? [];
}

async function promptInput({ title, label, type = "text", placeholder = "" }) {
    let inputElement = null;
    const result = await openPopup({
        title,
        body: () => `
      <label class="stack">
        <span>${escapeHtml(label)}</span>
        <input
          id="users-input"
          type="${escapeHtml(type)}"
          ${placeholder ? `placeholder="${escapeHtml(placeholder)}"` : ""}
        />
      </label>
    `,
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
        closeProtection: true,
        onOpen: (overlay) => {
            inputElement = overlay.querySelector("#users-input");
        },
    });
    if (result !== "confirm" || !(inputElement instanceof HTMLInputElement)) {
        return null;
    }
    return inputElement.value.trim();
}

async function fetchUserQuotas(username) {
    const response = await apiFetch(
        `/api/v1/files/admin/users/${encodeURIComponent(username)}/quotas`,
    );
    if (!response.ok) return { namespaces: [], globalQuota: undefined };
    const payload = await response.json().catch(() => ({ data: {} }));
    return payload?.data ?? { namespaces: [], globalQuota: undefined };
}

function splitQuotaBytes(quotaBytes) {
    const safeBytes =
        Number.isFinite(quotaBytes) && quotaBytes > 0 ? quotaBytes : 0;
    const unit =
        [...QUOTA_UNITS]
            .reverse()
            .find(
                (entry) =>
                    safeBytes >= entry.multiplier &&
                    safeBytes % entry.multiplier === 0,
            ) ?? QUOTA_UNITS[0];
    return {
        value: safeBytes ? safeBytes / unit.multiplier : "",
        unit: unit.id,
    };
}

function quotaUnitOptions(selectedUnit) {
    return QUOTA_UNITS.map(
        (unit) =>
            `<option value="${unit.id}"${unit.id === selectedUnit ? " selected" : ""}>${unit.id}</option>`,
    ).join("");
}

function renderQuotaControl(namespaceId, quotaBytes) {
    const quota = splitQuotaBytes(quotaBytes);
    return `
        <div class="users-quota-control">
          <span>${escapeHtml(namespaceId === "global" ? i18n.t("ui.app.users.storage_quota_global") : namespaceId)}</span>
          <input
            class="users-quota-input"
            type="number"
            min="1"
            step="0.01"
            data-namespace-id="${escapeHtml(namespaceId)}"
            value="${escapeHtml(String(quota.value))}"
          />
          <select
            class="users-quota-unit-select theme-select"
            data-namespace-id="${escapeHtml(namespaceId)}"
          >${quotaUnitOptions(quota.unit)}</select>
        </div>`;
}

function parseQuotaBytes(input, select) {
    const unit = QUOTA_UNITS.find((entry) => entry.id === select.value);
    const value = Number(input.value);
    const quotaBytes = unit ? value * unit.multiplier : NaN;
    return Number.isInteger(quotaBytes) && quotaBytes > 0 ? quotaBytes : null;
}

async function saveStorageQuota(username, namespaceId, quotaBytes) {
    return apiFetch(
        `/api/v1/files/admin/users/${encodeURIComponent(username)}/quotas/${encodeURIComponent(namespaceId)}`,
        {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ quotaBytes }),
        },
    );
}

async function promptStorageQuotas(username) {
    const { namespaces, globalQuota } = await fetchUserQuotas(username);
    let controls = [];
    const result = await openPopup({
        title: i18n.t("ui.app.users.storage_quotas"),
        body: () => `
          <div class="users-quota-list">
            ${namespaces
                .map((entry) =>
                    renderQuotaControl(entry.namespaceId, entry.quotaBytes),
                )
                .join("")}
            ${renderQuotaControl("global", globalQuota)}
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
        closeProtection: true,
        onOpen: (overlay) => {
            controls = Array.from(
                overlay.querySelectorAll(".users-quota-control"),
            );
        },
    });
    if (result !== "confirm") return;

    const quotas = controls.map((control) => {
        const input = control.querySelector(".users-quota-input");
        const select = control.querySelector(".users-quota-unit-select");
        return {
            namespaceId: input?.dataset.namespaceId,
            quotaBytes:
                input instanceof HTMLInputElement &&
                select instanceof HTMLSelectElement
                    ? parseQuotaBytes(input, select)
                    : null,
        };
    });
    if (
        quotas.some(
            ({ namespaceId, quotaBytes }) =>
                !namespaceId || quotaBytes === null,
        )
    ) {
        showToast(i18n.t("ui.app.users.storage_quota_invalid"), {
            variant: "error",
        });
        return;
    }

    const responses = await Promise.all(
        quotas.map(({ namespaceId, quotaBytes }) =>
            saveStorageQuota(username, namespaceId, quotaBytes),
        ),
    );
    const saved = responses.every((response) => response.ok);
    showToast(
        saved
            ? i18n.t("ui.app.users.storage_quotas_saved")
            : i18n.t("ui.reuse.save_failed"),
        { variant: saved ? "success" : "error" },
    );
}

async function refreshData() {
    const requestSignal = pageSignal;
    const [loadedUsers, isEmailAvailable, loginMethods] = await Promise.all([
        loadUsers(),
        uiCtx.capabilities.get("notify:emailClient")?.emailAvailable() ?? false,
        loadLoginMethods(),
    ]);
    if (requestSignal !== pageSignal || requestSignal?.aborted) return;
    const providerNames = new Map(
        loginMethods.map((method) => [method.id, method.name]),
    );
    users = loadedUsers.map((user) => ({
        ...user,
        providerLabel: providerNames.get(user.provider),
    }));
    emailDeliveryAvailable = isEmailAvailable;
    providerIcons = new Map(
        loginMethods
            .filter((method) => method.loginButton?.iconUrl)
            .map((method) => [method.id, method.loginButton.iconUrl]),
    );
    buildElements();
}

async function refreshUsersAfterMutation() {
    const signal = pageSignal;
    try {
        await refreshData();
        if (signal !== pageSignal || signal?.aborted) return;
        composer.refresh(elements);
    } catch (error) {
        if (signal !== pageSignal || signal?.aborted) return;
        void log("error", "users_refresh_after_save_failed", {
            component: "ui",
            operation: "refreshUsersAfterMutation",
            errorName: error?.name,
        });
        showToast(i18n.t("ui.app.users.refresh_failed"), {
            variant: "warning",
        });
    }
}

function renderUsersList() {
    const currentAccountId = localStorage.getItem("cognis_account");
    const currentUser = users.find(
        (user) => user.accountId === currentAccountId,
    );
    const currentRole = currentUser?.role ?? getCurrentRole();
    const viewerCanManagePrivileged = currentRole === "owner";
    const sectionComposer = createCollapsibleSectionComposer({
        escapeHtml,
        detailsLabel: i18n.t("ui.reuse.details"),
    });
    const rows = users.map((user) => {
        const isSelf = user.accountId === currentAccountId;
        const userRole = user.role ?? "user";
        const isOwner = userRole === "owner";
        const protectPrivilegedFromViewer =
            !viewerCanManagePrivileged &&
            hasMinAccessRole(userRole, "admin") &&
            !isSelf;
        const roleDisabled = isOwner || isSelf || protectPrivilegedFromViewer;
        const roleOptions = isOwner
            ? ["owner"]
            : ACCESS_ROLES.filter((role) => role !== "owner");
        const roleOptionsHtml = roleOptions
            .map(
                (role) =>
                    `<option value="${escapeHtml(role)}"${userRole === role ? " selected" : ""}>${escapeHtml(getRoleLabel(i18n, role))}</option>`,
            )
            .join("");
        const roleControlHtml = `<select class="users-role-select theme-select" aria-label="${escapeHtml(i18n.t("ui.app.users.role"))}" data-username="${escapeHtml(user.accountId)}"${roleDisabled ? " disabled" : ""}>${roleOptionsHtml}</select>`;
        const lifecycleState = user.lifecycleState ?? "active";
        const statusLabel =
            lifecycleState === "archived"
                ? i18n.t("ui.app.users.archived")
                : lifecycleState === "deactivated"
                  ? i18n.t("ui.app.users.deactivated")
                  : user.enabled
                    ? i18n.t("ui.app.users.enabled")
                    : i18n.t("ui.app.users.disabled");
        const deleteUserLabel = i18n.t("ui.app.users.delete_user");
        const actionsHtml =
            isOwner || protectPrivilegedFromViewer
                ? ""
                : `
                              <button class="users-toggle-btn btn-animated" data-username="${escapeHtml(user.accountId)}" data-enabled="${user.enabled}" data-lifecycle-state="${escapeHtml(lifecycleState)}"${isSelf ? " disabled" : ""}>${lifecycleState === "archived" || lifecycleState === "deactivated" || !user.enabled ? escapeHtml(i18n.t("ui.reuse.enable")) : escapeHtml(i18n.t("ui.reuse.disable"))}</button>
                              <button class="users-delete-btn btn-animated" data-i18n-aria-label="ui.app.users.delete_user" aria-label="${escapeHtml(deleteUserLabel)}" title="${escapeHtml(deleteUserLabel)}" data-username="${escapeHtml(user.accountId)}"${isSelf ? " disabled" : ""}>🗑</button>
                              <button class="users-menu-btn btn-animated" data-i18n-aria-label="ui.app.users.action_menu_help" aria-label="${escapeHtml(i18n.t("ui.app.users.action_menu_help"))}" data-username="${escapeHtml(user.accountId)}"${isSelf ? " disabled" : ""}>☰</button>
                          `;
        return {
            id: user.accountId,
            className: "users-row",
            summaryClassName: "users-row-summary",
            controlsClassName: "users-row-controls",
            contentClassName: "users-row-meta",
            attributesHtml: `data-user-details="${escapeHtml(user.accountId)}" data-username="${escapeHtml(user.accountId)}"`,
            titleHtml: `<span class="users-identity">${providerIcons.has(user.provider) ? `<img class="users-provider-icon" src="${escapeHtml(providerIcons.get(user.provider))}" alt="" />` : ""}<strong class="users-name">${escapeHtml(user.username)}</strong></span>`,
            controlsHtml: `${roleControlHtml}<span class="state-pill ${user.enabled && lifecycleState === "active" ? "pill-active" : "pill-disabled"}" aria-label="${escapeHtml(i18n.t("ui.app.users.status"))}">${escapeHtml(statusLabel)}</span><div class="users-actions" role="group" aria-label="${escapeHtml(i18n.t("ui.reuse.actions"))}">${actionsHtml}</div>`,
            contentHtml: `<div data-user-details-content></div>`,
        };
    });
    return `${leadingControlsHtml}<div class="users-list">${sectionComposer.render(rows)}</div>`;
}

async function runUserMenuAction(action, username) {
    if (action === "password") {
        const password = await promptInput({
            title: i18n.t("ui.app.users.reset_password"),
            label: i18n.t("ui.app.users.new_password"),
            type: "password",
        });
        if (!password) return;
        const res = await apiFetch(
            `/api/v1/users/${encodeURIComponent(username)}/password`,
            {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ password }),
            },
        );
        showToast(
            res.ok
                ? i18n.t("ui.app.users.password_reset_done")
                : i18n.t("ui.reuse.save_failed"),
            { variant: res.ok ? "success" : "error" },
        );
        return;
    }

    if (action === "resend") {
        if (!emailDeliveryAvailable) return;
        const signal = pageSignal;
        const emailClient = uiCtx.capabilities.get("notify:emailClient");
        if (!emailClient) return;
        const emails = await emailClient
            .listUserEmails({
                accountId: username,
                signal,
            })
            .catch((error) => {
                if (!signal?.aborted) throw error;
            });
        if (signal?.aborted) return;
        const unverifiedEmail =
            emails.find(
                (emailEntry) => emailEntry.primary && !emailEntry.verified,
            ) ?? emails.find((emailEntry) => !emailEntry.verified);
        if (!unverifiedEmail) {
            showToast(i18n.t("ui.app.users.no_unverified_email"), {
                variant: "error",
            });
            return;
        }
        const res = await resendCooldowns
            .run(
                null,
                username,
                () =>
                    emailClient.resendUserEmail({
                        accountId: username,
                        email: unverifiedEmail.email,
                        signal,
                    }),
                signal,
            )
            .catch((error) => {
                if (signal?.aborted || error?.name === "AbortError") return;
                void log("error", "users_verification_resend_failed", {
                    component: "users",
                    operation: "resendUserEmail",
                    errorName: error?.name,
                });
                showToast(i18n.t("ui.reuse.save_failed"), { variant: "error" });
            });
        if (!res || signal?.aborted) return;
        showToast(
            res.status === 429
                ? i18n.t("ui.reuse.delivery_wait")
                : res.ok
                  ? i18n.t("ui.app.users.verification_resent")
                  : i18n.t("ui.reuse.save_failed"),
            { variant: res?.ok ? "success" : "error" },
        );
        return;
    }

    if (action === "tfa-reset") {
        const resetResponse = await apiFetch(
            `/api/v1/tfa/admin/users/${encodeURIComponent(username)}/reset`,
            { method: "POST" },
        );
        showToast(
            resetResponse.ok
                ? i18n.t("ui.app.users.tfa_reset_done")
                : i18n.t("ui.reuse.save_failed"),
            { variant: resetResponse.ok ? "success" : "error" },
        );
        return;
    }

    if (action === "storage-quotas") {
        await promptStorageQuotas(username);
        return;
    }

    if (action === "delete") {
        const confirmAction = await openPopup({
            title: i18n.t("ui.app.users.delete_user"),
            body: `<p>${escapeHtml(username)}</p><p>${escapeHtml(i18n.t("ui.app.users.delete_permanent_warning"))}</p>`,
            variant: "danger",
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
        });
        if (confirmAction !== "confirm") return;
        const response = await apiFetch(
            `/api/v1/users/${encodeURIComponent(username)}`,
            {
                method: "DELETE",
            },
        );
        if (!response.ok) {
            showToast(i18n.t("ui.reuse.save_failed"), {
                variant: "error",
            });
            return;
        }

        // Update from the confirmed mutation instead of immediately reloading.
        // The users endpoint can briefly return its pre-delete state, which would
        // put the deleted row straight back into the table.
        users = users.filter((user) => user.accountId !== username);
        const deletedUserRow = Array.from(
            root.querySelectorAll(".users-row"),
        ).find((userRow) => userRow.dataset.username === username);
        deletedUserRow?.remove();
        buildElements();
        return;
    }

    if (action === "set-founder" || action === "unset-founder") {
        const isFounder = action === "set-founder";
        const res = await apiFetch(
            `/api/v1/users/${encodeURIComponent(username)}/isfounder`,
            {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ isFounder }),
            },
        );
        showToast(
            res.ok
                ? i18n.t(
                      isFounder
                          ? "ui.app.users.founder_enabled"
                          : "ui.app.users.founder_disabled",
                  )
                : i18n.t("ui.reuse.save_failed"),
            { variant: res.ok ? "success" : "error" },
        );
        if (!res.ok) return;
        await refreshUsersAfterMutation();
        return;
    }
}

function bindUsersInteractions() {
    root.querySelectorAll("[data-user-details]").forEach((details) => {
        if (details.dataset.userDetailsBound === "true") return;
        details.dataset.userDetailsBound = "true";
        const toggle = details.querySelector("[data-details-toggle]");
        toggle.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            details.open = !details.open;
        });
        details.addEventListener("toggle", async () => {
            if (!details.open) return;
            const user = users.find(
                (user) => user.accountId === details.dataset.userDetails,
            );
            if (!user) return;
            try {
                const html = await readUserDetails(user);
                if (details.isConnected && details.open)
                    details.querySelector(
                        "[data-user-details-content]",
                    ).innerHTML = html;
            } catch (error) {
                if (error?.name === "AbortError") return;
                void log("error", "users_account_details_failed", {
                    component: "ui",
                    operation: "readUserDetails",
                    errorName: error?.name,
                });
                showToast(i18n.t("ui.app.users.details_failed"), {
                    variant: "error",
                });
            }
        });
    });

    root.querySelectorAll(".users-toggle-btn").forEach((button) => {
        button.addEventListener("click", async () => {
            const username = button.dataset.username;
            const enabled = button.dataset.enabled === "true";
            const lifecycleState = button.dataset.lifecycleState ?? "active";
            if (!username) return;
            const isInactiveLifecycle =
                lifecycleState === "archived" ||
                lifecycleState === "deactivated";
            const action = isInactiveLifecycle
                ? "dearchive"
                : enabled
                  ? "disable"
                  : "enable";
            const res = await apiFetch(
                `/api/v1/users/${encodeURIComponent(username)}/${action}`,
                {
                    method: "POST",
                },
            );
            if (!res.ok) {
                showToast(i18n.t("ui.reuse.save_failed"), {
                    variant: "error",
                });
                return;
            }
            await refreshUsersAfterMutation();
        });
    });

    root.querySelectorAll(".users-menu-btn").forEach((button) => {
        button.addEventListener("click", async () => {
            const username = button.dataset.username;
            if (!username || !(button instanceof HTMLButtonElement)) return;
            const isSelf = username === localStorage.getItem("cognis_account");
            const user = users.find((entry) => entry.accountId === username);
            if (!user) return;
            const emails =
                (await uiCtx.capabilities
                    .get("notify:emailClient")
                    ?.listUserEmails({ accountId: username })) ?? [];
            const hasUnverifiedEmails = emails.some(
                (emailEntry) => !emailEntry.verified,
            );
            const menuItems = [
                {
                    id: user?.isFounder ? "unset-founder" : "set-founder",
                    disabled: isSelf,
                    label: i18n.t(
                        user?.isFounder
                            ? "ui.app.users.unmark_founder"
                            : "ui.app.users.mark_founder",
                    ),
                },
                {
                    id: "password",
                    label: i18n.t("ui.app.users.reset_password"),
                    disabled:
                        isSelf ||
                        (Boolean(user?.provider) && user.provider !== "local"),
                    title:
                        user?.provider && user.provider !== "local"
                            ? i18n.t("ui.app.users.external_password_managed")
                            : undefined,
                },
                {
                    id: "storage-quotas",
                    label: i18n.t("ui.app.users.storage_quotas"),
                },
                ...(user?.hasTfaConfigured === true
                    ? [
                          {
                              id: "tfa-reset",
                              label: i18n.t("ui.app.users.reset_tfa"),
                          },
                      ]
                    : []),
                ...(hasUnverifiedEmails
                    ? [
                          {
                              id: "resend",
                              onMount: (item) =>
                                  resendCooldowns.bind(
                                      item,
                                      username,
                                      pageSignal,
                                  ),
                              label: i18n.t("ui.app.users.resend_verification"),
                          },
                      ]
                    : []),
            ];
            const action = await openHamburgerMenu(button, {
                items: menuItems,
            });
            if (!action) return;
            await runUserMenuAction(action, username);
        });
    });

    root.querySelectorAll(".users-delete-btn").forEach((button) => {
        button.addEventListener("click", async () => {
            const username = button.dataset.username;
            if (!username) return;
            await runUserMenuAction("delete", username);
        });
    });

    root.querySelectorAll(".users-role-select").forEach((select) => {
        select.addEventListener("change", async () => {
            const username = select.dataset.username;
            const role = select.value;
            if (!username || !role) return;
            const res = await apiFetch(
                `/api/v1/users/${encodeURIComponent(username)}/role`,
                {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ role }),
                },
            );
            if (res.ok) {
                showToast(i18n.t("ui.app.users.role_updated"), {
                    variant: "success",
                });
                await refreshUsersAfterMutation();
            } else {
                const responseBody = await res.json().catch(() => null);
                const responseMessage =
                    responseBody?.error?.message ??
                    i18n.t("ui.reuse.save_failed");
                showToast(responseMessage, {
                    variant: "error",
                });
                await refreshUsersAfterMutation();
            }
        });
    });
}

export async function mount(rootElement, { signal } = {}) {
    pageSignal = signal;
    root = rootElement;
    await ensurePageStylesheet("/static/styles/users.css", { signal });
    i18n = await createI18n();
    readUserDetails = createUserDetailsReader({ i18n, signal });
    applyDocumentTitle(i18n, "ui.page.title.users");

    reprompt = createRepromptGuard({ i18n });
    users = [];
    emailDeliveryAvailable = false;
    resendCooldowns = createButtonCooldowns();
    leadingControlsHtml = "";

    await refreshData();

    const getLeadingControls = uiCtx.capabilities.get(
        "users:getLeadingControls",
    );
    leadingControlsHtml = getLeadingControls
        ? await getLeadingControls({
              i18n,
              role: getCurrentRole(),
              isFounder: localStorage.getItem("cognis_is_founder") === "true",
          }).catch(() => "")
        : "";

    composer = createPageComposer(root, {
        tutorials: guides,
        signal,
        allowCustomization: false,
        i18n,
        preferenceKey: "users-layout",
        pageContext: {
            title: i18n.t("ui.reuse.users"),
            subtitle: i18n.t("ui.app.users.page_subtitle"),
        },
        toolbar: [],
        elements,
        onRender: () => {
            bindUsersInteractions();
        },
    });

    await composer.init();
}

await mountWhenDirect(mount);
