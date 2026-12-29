import { ensurePageStylesheet } from "/static/reuse/page-styles.js";
import { loadTemplate } from "/static/reuse/template-loader.js";
import { formatTemplate } from "/static/reuse/format-template.js";
import { renderFileSize, readFileSize } from "/static/reuse/file-size.js";
/** Files gateway namespace quota administration contribution. */

import {
    loadNamespaceQuotaDefaults,
    updateGlobalQuotaDefault,
    updateNamespaceQuotaDefault,
} from "./client.js";

export function createAdminSection({ i18n, apiFetch, escapeHtml, showToast }) {
    let template;
    const stylesheetReady = ensurePageStylesheet(
        "/static/gateways/files/administration.css",
    );
    const ready = loadTemplate(
        "administration",
        "/static/gateways/files/templates",
    ).then((html) => {
        template = html;
    });
    let model = { namespaces: [], globalDefault: 0 };
    const dataReady = loadNamespaceQuotaDefaults(apiFetch).then((data) => {
        model = data;
    });

    const input = (name, value) =>
        renderFileSize(
            `name="${escapeHtml(name)}" required aria-label="${escapeHtml(name === "global" ? i18n.translate("gateway.files.admin.global_default") : name.slice("namespace:".length))}"`,
            value,
            escapeHtml(i18n.translate("ui.reuse.size_unit")),
        );

    function renderContent() {
        const namespaces = model.namespaces
            .map(
                (namespace) => `<tr>
                    <td><code>${escapeHtml(namespace.namespaceId)}</code></td>
                    <td>${escapeHtml(namespace.ownerComponent)}</td>
                    <td>${escapeHtml(namespace.visibility)}</td>
                    <td>${input(`namespace:${namespace.namespaceId}`, namespace.quotaBytes)}</td>
                    <td><button class="btn-confirm btn-animated" type="button" data-files-save-namespace="${escapeHtml(namespace.namespaceId)}">${escapeHtml(i18n.translate("ui.reuse.save"))}</button></td>
                </tr>`,
            )
            .join("");
        return formatTemplate(template, {
            description: escapeHtml(
                i18n.translate("gateway.files.admin.description"),
            ),
            global_default: escapeHtml(
                i18n.translate("gateway.files.admin.global_default"),
            ),
            save: escapeHtml(i18n.translate("ui.reuse.save")),
            namespace: escapeHtml(
                i18n.translate("gateway.files.admin.namespace"),
            ),
            owner: escapeHtml(i18n.translate("gateway.files.admin.owner")),
            visibility: escapeHtml(
                i18n.translate("gateway.files.admin.visibility"),
            ),
            quota_bytes: escapeHtml(
                i18n.translate("gateway.files.admin.quota_bytes"),
            ),
            actions: escapeHtml(i18n.translate("ui.reuse.actions")),
            namespaces,
            globalInput: input("global", model.globalDefault),
        });
    }

    function quotaValue(root, name) {
        const value = readFileSize(
            root.querySelector(`[name="${CSS.escape(name)}"]`),
        );
        if (!Number.isSafeInteger(value) || value <= 0)
            throw new Error("invalid_quota");
        return value;
    }

    function onRender(root) {
        const panel = root.querySelector("[data-files-quota-admin]");
        if (!panel) return;
        panel
            .querySelector("[data-files-save-global]")
            ?.addEventListener("click", async () => {
                try {
                    const nextDefault = quotaValue(panel, "global");
                    await updateGlobalQuotaDefault(apiFetch, nextDefault);
                    model.globalDefault = nextDefault;
                    showToast(i18n.translate("gateway.files.admin.saved"), {
                        variant: "success",
                    });
                } catch {
                    showToast(
                        i18n.translate("gateway.files.admin.save_failed"),
                        {
                            variant: "error",
                        },
                    );
                }
            });
        panel
            .querySelectorAll("[data-files-save-namespace]")
            .forEach((button) => {
                button.addEventListener("click", async () => {
                    const namespaceId = button.dataset.filesSaveNamespace;
                    try {
                        const quotaBytes = quotaValue(
                            panel,
                            `namespace:${namespaceId}`,
                        );
                        await updateNamespaceQuotaDefault(
                            apiFetch,
                            namespaceId,
                            quotaBytes,
                        );
                        const namespace = model.namespaces.find(
                            (item) => item.namespaceId === namespaceId,
                        );
                        if (namespace) namespace.quotaBytes = quotaBytes;
                        showToast(i18n.translate("gateway.files.admin.saved"), {
                            variant: "success",
                        });
                    } catch {
                        showToast(
                            i18n.translate("gateway.files.admin.save_failed"),
                            {
                                variant: "error",
                            },
                        );
                    }
                });
            });
    }

    return {
        id: "file-namespace-quotas",
        label: i18n.translate("gateway.files.admin.title"),
        dataReady: Promise.all([stylesheetReady, ready, dataReady]),
        subComposerOptions: {
            allowCustomization: false,
            preferenceKey: "administration-file-namespace-quotas-layout",
            heading: i18n.translate("gateway.files.admin.title"),
            elements: [
                {
                    id: "defaults",
                    label: i18n.translate("gateway.files.admin.title"),
                    pinned: true,
                    render: renderContent,
                },
            ],
            onRender,
        },
    };
}
