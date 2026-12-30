import { ensurePageStylesheet } from "/static/reuse/page-styles.js";
import { loadTemplate } from "/static/reuse/template-loader.js";
import { formatTemplate } from "/static/reuse/format-template.js";
import { createTransferTables } from "/static/reuse/transfer-tables.js";

export function createAdminSection({
    i18n,
    apiFetch,
    escapeHtml,
    onDirtyChange,
}) {
    let template;
    const stylesheetReady = ensurePageStylesheet(
        "/static/gateways/registration/administration.css",
    );
    const ready = loadTemplate(
        "administration",
        "/static/gateways/registration/templates",
    ).then((html) => {
        template = html;
    });
    let invitationPolicy = null;
    let active = [];
    let renderTables;
    let tableScope;
    const publicId = "registration:public";
    function catalog() {
        const options = (invitationPolicy?.ssoProviders ?? []).map(
            (provider) => ({ id: "auth:" + provider.id, label: provider.name }),
        );
        if (invitationPolicy?.publicRegistrationLabel)
            options.unshift({
                id: publicId,
                label: i18n.translate(invitationPolicy.publicRegistrationLabel),
            });
        return options;
    }
    function savedSelection() {
        return catalog()
            .filter((item) =>
                item.id === publicId
                    ? invitationPolicy.publicRegistrationEnabled
                    : invitationPolicy.activeSsoProviders?.includes(
                          item.id.slice(5),
                      ),
            )
            .map((item) => item.id);
    }
    const invites = [
        {
            id: "founderInvitesEnabled",
            label: i18n.translate("gateway.registration.allow_founder_invites"),
        },
        {
            id: "adminInvitesEnabled",
            label: i18n.translate("gateway.registration.allow_admin_invites"),
        },
    ];
    let selectedInvites = [];
    let renderInvites;
    let invitePanel;
    function restore() {
        active = savedSelection();
        selectedInvites = invites
            .filter((item) => invitationPolicy?.[item.id])
            .map((item) => item.id);
    }
    function isDirty() {
        const saved = savedSelection();
        return (
            !!invitationPolicy &&
            (saved.length !== active.length ||
                saved.some((id) => !active.includes(id)) ||
                invites.some(
                    (item) =>
                        selectedInvites.includes(item.id) !==
                        Boolean(invitationPolicy[item.id]),
                ))
        );
    }
    function redraw() {
        renderTables?.(catalog(), active);
        if (invitePanel) {
            invitePanel.inert = !active.includes(publicId);
            invitePanel.setAttribute(
                "aria-disabled",
                String(invitePanel.inert),
            );
            renderInvites?.(invites, selectedInvites);
        }
        onDirtyChange?.("registration", isDirty());
    }
    const isOwner = localStorage.getItem("cognis_role") === "owner";

    const dataReady = apiFetch("/api/v1/registration/policy").then(
        async (response) => {
            if (response.ok) {
                invitationPolicy = (await response.json())?.data ?? null;
                restore();
            }
        },
    );

    function tables(prefix, label) {
        return formatTemplate(template, {
            prefix,
            label: escapeHtml(label),
            available: escapeHtml(
                i18n.translate("gateway.registration.available"),
            ),
            active: escapeHtml(i18n.translate("gateway.registration.active")),
        });
    }
    function renderContent() {
        const edit = isOwner && invitationPolicy;
        return `
        ${edit && catalog().length ? `<div data-registration-options>${tables("registration", i18n.translate("gateway.registration.methods"))}</div>` : ""}
        ${edit ? `<section id="registration-policy-form">${tables("invites", i18n.translate("gateway.registration.can_invite"))}</section>` : ""}
      <div class="stack">
        <p>${escapeHtml(i18n.translate("gateway.registration.invite.page_subtitle"))}</p>
        <div class="controls">
          <a class="btn-neutral btn-animated" href="/invite">${escapeHtml(i18n.translate("ui.reuse.invite"))}</a>
        </div>
      </div>
    `;
    }

    return {
        id: "registration",
        label: i18n.translate("ui.reuse.registration"),
        dataReady: Promise.all([stylesheetReady, ready, dataReady]),
        isDirty,
        async save() {
            if (!isOwner || !isDirty()) return;
            const nextPolicy = {
                publicRegistrationEnabled:
                    invitationPolicy.publicRegistrationLabel
                        ? active.includes(publicId)
                        : undefined,
                activeSsoProviders: active
                    .filter((id) => id !== publicId)
                    .map((id) => id.slice(5)),
                founderInvitesEnabled: selectedInvites.includes(
                    "founderInvitesEnabled",
                ),
                adminInvitesEnabled: selectedInvites.includes(
                    "adminInvitesEnabled",
                ),
            };
            const response = await apiFetch("/api/v1/registration/policy", {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(nextPolicy),
            });
            if (!response.ok)
                throw new Error("registration_policy_save_failed");
            invitationPolicy = { ...invitationPolicy, ...nextPolicy };
            redraw();
        },
        discard() {
            if (!invitationPolicy) return;
            restore();
            redraw();
        },
        subComposerOptions: {
            allowCustomization: false,
            preferenceKey: "administration-registration-layout",
            heading: i18n.translate("ui.reuse.registration"),
            elements: [
                {
                    id: "registration-settings",
                    label: i18n.translate("ui.reuse.registration"),
                    pinned: true,
                    render: () => renderContent(),
                },
            ],
            onRender: (root) => {
                tableScope?.abort();
                tableScope = new AbortController();
                const container = root.querySelector(
                    "[data-registration-options]",
                );
                renderTables =
                    container &&
                    createTransferTables(container, {
                        availableId: "registration-available",
                        activeId: "registration-active",
                        signal: tableScope.signal,
                        onChange(next) {
                            active = next;
                            redraw();
                        },
                    });
                invitePanel = root.querySelector("#registration-policy-form");
                renderInvites =
                    invitePanel &&
                    createTransferTables(invitePanel, {
                        availableId: "invites-available",
                        activeId: "invites-active",
                        signal: tableScope.signal,
                        locked: () => !active.includes(publicId),
                        onChange(next) {
                            if (!active.includes(publicId)) return;
                            selectedInvites = next;
                            redraw();
                        },
                    });
                redraw();
            },
            onUnmount: () => tableScope?.abort(),
        },
    };
}
