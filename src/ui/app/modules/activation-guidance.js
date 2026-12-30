import { apiFetch } from "../../reuse/api-client.js";
import { escapeHtml } from "../../reuse/escape-html.js";
import { extendI18n } from "../../reuse/i18n.js";
import { openPopup } from "../../reuse/popup.js";
import { uiCtx } from "../../reuse/ui-ctx.js";

const COMPONENT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

function normalizeAdapterTargets(targets) {
    if (!Array.isArray(targets)) return [];
    return targets.filter(
        (target) =>
            target?.kind === "adapter" &&
            COMPONENT_ID_PATTERN.test(String(target.gatewayId ?? "")) &&
            COMPONENT_ID_PATTERN.test(String(target.adapterId ?? "")),
    );
}

export function normalizeActivationGuidance(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return null;
    const titleKey = String(value.titleKey ?? "").trim();
    const steps = Array.isArray(value.steps)
        ? value.steps
              .map((step) => ({
                  id: String(step?.id ?? "").trim(),
                  labelKey: String(step?.labelKey ?? "").trim(),
                  descriptionKey: String(step?.descriptionKey ?? "").trim(),
                  targets: normalizeAdapterTargets(step?.targets),
              }))
              .filter((step) => step.id && step.labelKey)
        : [];
    if (!titleKey || steps.length === 0) return null;
    return {
        titleKey,
        descriptionKey: String(value.descriptionKey ?? "").trim(),
        steps,
    };
}

function logFailure(event, operation, identifiers, error, signal) {
    if (signal?.aborted || error?.name === "AbortError") return;
    const log = uiCtx.capabilities.get("ui:log");
    void log?.("error", event, {
        component: "module-marketplace",
        operation,
        ...identifiers,
        errorName:
            identifiers.status !== undefined
                ? "HttpError"
                : ["TypeError", "TimeoutError", "SyntaxError"].includes(
                        error?.name,
                    )
                  ? error.name
                  : "Error",
    });
}

async function needsConfiguration({ gatewayId, adapterId }, signal) {
    try {
        const client = uiCtx.capabilities.get(`${gatewayId}:adapterClient`);
        return (await client?.isConfigured({ adapterId, signal })) !== true;
    } catch (error) {
        logFailure(
            "module_adapter_status_unavailable",
            "checkAdapterReadiness",
            { gatewayId, adapterId },
            error,
            signal,
        );
        return true;
    }
}

function urlFor({ gatewayId, adapterId }) {
    return uiCtx.capabilities.get("ui:pageComposer:targetUrl")({
        path: "/administration",
        sectionId: "components",
        targetIds: [gatewayId + ":" + adapterId],
    });
}

export async function presentActivationGuidance(
    module,
    i18n,
    {
        signal,
        isCurrent = () => true,
        isVisible = () => true,
        onConfigure,
    } = {},
) {
    if (!isCurrent() || !isVisible()) return;
    const guidance = normalizeActivationGuidance(module.ui?.activationGuidance);
    if (!guidance) return;

    const targets = new Map();
    for (const step of guidance.steps) {
        for (const target of step.targets) targets.set(urlFor(target), target);
    }
    const checks = await Promise.all(
        [...targets].map(async ([url, target]) =>
            (await needsConfiguration(target, signal)) ? url : null,
        ),
    );
    const pending = new Set(checks.filter(Boolean));
    if (signal?.aborted || (targets.size && !pending.size)) return;
    const moduleI18n = await extendI18n(i18n, module.ui?.stringsBaseUrl);
    if (!isCurrent() || !isVisible()) return;
    const description = guidance.descriptionKey
        ? `<p>${escapeHtml(moduleI18n.translate(guidance.descriptionKey))}</p>`
        : "";
    const steps = guidance.steps
        .map((step) => {
            const remaining = step.targets.filter((target) =>
                pending.has(urlFor(target)),
            );
            if (step.targets.length && !remaining.length) return "";
            const links = remaining
                .map(
                    (target) =>
                        `<li><a href="${escapeHtml(urlFor(target))}" data-adapter-target>${escapeHtml(target.gatewayId)} / ${escapeHtml(target.adapterId)}</a></li>`,
                )
                .join("");

            const targetList = links ? `<ul>${links}</ul>` : "";
            return `<li><strong>${escapeHtml(moduleI18n.translate(step.labelKey))}</strong>${step.descriptionKey ? `<p>${escapeHtml(moduleI18n.translate(step.descriptionKey))}</p>` : ""}${targetList}</li>`;
        })
        .join("");
    let destination;
    const action = await openPopup({
        signal,
        onOpen(overlay, dismiss) {
            overlay.querySelectorAll("[data-adapter-target]").forEach((link) =>
                link.addEventListener("click", (event) => {
                    if (
                        event.ctrlKey ||
                        event.metaKey ||
                        event.shiftKey ||
                        event.altKey
                    )
                        return;
                    event.preventDefault();
                    event.stopPropagation();
                    destination = link.getAttribute("href");
                    void dismiss();
                }),
            );
        },
        title: moduleI18n.translate(guidance.titleKey),
        body: `${description}<ol class="module-activation-guidance">${steps}</ol>`,
        actions: [
            {
                id: "configure",
                prompt: pending.size > 0,
                label: i18n.translate("ui.app.modules.configure_adapters"),
                variant: "confirm",
            },
            {
                id: "later",
                label: i18n.translate("ui.app.modules.configure_later"),
                variant: "neutral",
            },
        ],
    });
    if (
        isCurrent() &&
        isVisible() &&
        !signal?.aborted &&
        (action === "configure" || destination)
    ) {
        onConfigure?.(
            destination ?? pending.values().next().value ?? "/administration",
        );
    }
}

// Keep setup destinations accessible even when activation guidance is already satisfied.
export async function mountConfigurationLinks(root, module, i18n, signal) {
    const container = root?.querySelector(".module-configuration-links");
    if (!container || !module.id || signal?.aborted) return;
    const destinations = new Set();
    function add(url, label) {
        if (
            !url ||
            destinations.has(url) ||
            signal?.aborted ||
            !container.isConnected
        )
            return;
        destinations.add(url);
        const link = document.createElement("a");
        link.href = url;
        link.className = "btn-neutral";
        link.textContent = label;
        container.append(link);
    }
    const guidance = normalizeActivationGuidance(module.ui?.activationGuidance);
    for (const step of guidance?.steps ?? []) {
        for (const target of step.targets) {
            add(
                urlFor(target),
                i18n.translate("ui.reuse.settings") +
                    " · " +
                    target.gatewayId +
                    " / " +
                    target.adapterId,
            );
        }
    }
    try {
        const response = await apiFetch("/api/v1/admin/sections", { signal });
        if (!response.ok) {
            logFailure(
                "module_configuration_links_unavailable",
                "loadConfigurationLinks",
                { moduleId: module.id, status: response.status },
                undefined,
                signal,
            );
            return;
        }
        const { data } = await response.json();
        for (const section of data) {
            if (section.ownerId !== module.id) continue;
            const url = uiCtx.capabilities.get("ui:pageComposer:targetUrl")({
                path: "/administration",
                sectionId: section.id,
            });
            if (!url || signal?.aborted || !container.isConnected) continue;
            try {
                const strings = await extendI18n(
                    i18n,
                    section.stringsBaseUrl ?? module.ui?.stringsBaseUrl,
                );
                add(
                    url,
                    i18n.translate("ui.reuse.administration") +
                        " · " +
                        strings.translate(section.label),
                );
            } catch (error) {
                logFailure(
                    "module_section_label_unavailable",
                    "localizeSectionLabel",
                    { moduleId: module.id, sectionId: section.id },
                    error,
                    signal,
                );
            }
        }
    } catch (error) {
        logFailure(
            "module_configuration_links_unavailable",
            "loadConfigurationLinks",
            { moduleId: module.id },
            error,
            signal,
        );
    }
}
