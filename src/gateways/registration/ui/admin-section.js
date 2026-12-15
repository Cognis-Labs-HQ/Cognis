import { createTransferTables } from "/static/reuse/transfer-tables.js";
import { createFormBuilder } from "/static/reuse/form-builder.js";
import { createFormDirtyTracker } from "/static/reuse/unsaved-changes.js";

export function createAdminSection({
    i18n,
    apiFetch,
    escapeHtml,
    onDirtyChange,
}) {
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
                label: i18n.t(invitationPolicy.publicRegistrationLabel),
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
    function isDirty() {
        const saved = savedSelection();
        return (
            policyTracker?.isAnyDirty() === true ||
            saved.length !== active.length ||
            saved.some((id) => !active.includes(id))
        );
    }
    let policyTracker = null;
    let policyForm = null;
    let policyFormBinding = null;
    let policyChangeHandler = null;
    const isOwner = localStorage.getItem("cognis_role") === "owner";

    const dataReady = apiFetch("/api/v1/registration/policy").then(
        async (response) => {
            if (response.ok) {
                invitationPolicy = (await response.json())?.data ?? null;
                active = savedSelection();
            }
        },
    );

    function createPolicyForm() {
        const booleanOptions = (enabled) => [
            {
                value: "true",
                label: i18n.t("ui.reuse.yes"),
                selected: enabled,
            },
            {
                value: "false",
                label: i18n.t("ui.reuse.no"),
                selected: !enabled,
            },
        ];
        return createFormBuilder(
            { i18n, escapeHtml },
            {
                formId: "registration-policy-form",
                includeSubmitButton: false,
                fields: [
                    {
                        name: "founderInvitesEnabled",
                        labelKey: "gateway.registration.allow_founder_invites",
                        type: "radio",
                        value: String(
                            invitationPolicy?.founderInvitesEnabled === true,
                        ),
                        options: booleanOptions(
                            invitationPolicy?.founderInvitesEnabled === true,
                        ),
                    },
                    {
                        name: "adminInvitesEnabled",
                        labelKey: "gateway.registration.allow_admin_invites",
                        type: "radio",
                        value: String(
                            invitationPolicy?.adminInvitesEnabled === true,
                        ),
                        options: booleanOptions(
                            invitationPolicy?.adminInvitesEnabled === true,
                        ),
                    },
                ],
            },
        );
    }

    function readPolicyForm() {
        const values = policyFormBinding?.getValues() ?? {};
        return {
            publicRegistrationEnabled: invitationPolicy.publicRegistrationLabel
                ? active.includes(publicId)
                : undefined,
            activeSsoProviders: active
                .filter((id) => id !== publicId)
                .map((id) => id.slice(5)),
            founderInvitesEnabled: values.founderInvitesEnabled === "true",
            adminInvitesEnabled: values.adminInvitesEnabled === "true",
        };
    }

    function setRadioValue(fieldName, enabled) {
        policyForm
            ?.querySelectorAll(`input[name="${fieldName}"]`)
            .forEach((radio) => {
                radio.checked = radio.value === String(enabled);
            });
    }

    function resetPolicyTracker() {
        policyTracker?.destroy();
        policyFormBinding?.detach?.();
        if (policyForm && policyChangeHandler) {
            policyForm.removeEventListener("change", policyChangeHandler);
        }
        if (!policyForm) return;
        const formBuilder = createPolicyForm();
        policyFormBinding = formBuilder.attach(policyForm);
        policyTracker = createFormDirtyTracker(policyForm, { quiet: true });
        policyChangeHandler = () => {
            policyTracker.sync();
            onDirtyChange?.("registration", isDirty());
        };
        policyForm.addEventListener("change", policyChangeHandler);
        onDirtyChange?.("registration", isDirty());
    }

    function renderContent() {
        const policyFormHtml =
            isOwner && invitationPolicy ? createPolicyForm().render() : "";
        return `
      ${
          policyFormHtml && catalog().length
              ? `<div class="settings-language-tables" data-registration-options>
        ${["available", "active"]
            .map((group) => {
                const label = escapeHtml(
                    i18n.t("gateway.registration." + group),
                );
                return `<div><div class="settings-language-heading-row components-section-heading"><h3>${label}</h3></div>
            <table class="language-table" aria-label="${label}" id="registration-${group}"></table></div>`;
            })
            .join("")}
      </div>`
              : ""
      }
      ${policyFormHtml}
      <div class="stack">
        <p>${escapeHtml(i18n.t("gateway.registration.invite.page_subtitle"))}</p>
        <div class="controls">
          <a class="btn-neutral btn-animated" href="/invite">${escapeHtml(i18n.t("ui.reuse.invite"))}</a>
        </div>
      </div>
    `;
    }

    return {
        id: "registration",
        label: i18n.t("ui.reuse.registration"),
        dataReady,
        isDirty,
        async save() {
            if (!policyForm || !isDirty()) return;
            const nextPolicy = readPolicyForm();
            const response = await apiFetch("/api/v1/registration/policy", {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                    publicRegistrationEnabled:
                        nextPolicy.publicRegistrationEnabled,
                    activeSsoProviders: nextPolicy.activeSsoProviders,
                    founderInvitesEnabled: nextPolicy.founderInvitesEnabled,
                    adminInvitesEnabled: nextPolicy.adminInvitesEnabled,
                }),
            });
            if (!response.ok)
                throw new Error("registration_policy_save_failed");
            invitationPolicy = { ...invitationPolicy, ...nextPolicy };
            resetPolicyTracker();
        },
        discard() {
            if (!policyForm || !invitationPolicy) return;
            active = savedSelection();
            renderTables?.(catalog(), active);
            setRadioValue(
                "founderInvitesEnabled",
                invitationPolicy.founderInvitesEnabled === true,
            );
            setRadioValue(
                "adminInvitesEnabled",
                invitationPolicy.adminInvitesEnabled === true,
            );
            resetPolicyTracker();
        },
        subComposerOptions: {
            allowCustomization: false,
            preferenceKey: "administration-registration-layout",
            heading: i18n.t("ui.reuse.registration"),
            elements: [
                {
                    id: "registration-settings",
                    label: i18n.t("ui.reuse.registration"),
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
                            renderTables(catalog(), active);
                            onDirtyChange?.("registration", isDirty());
                        },
                    });
                renderTables?.(catalog(), active);
                policyForm = root.querySelector("#registration-policy-form");
                resetPolicyTracker();
            },
        },
    };
}
