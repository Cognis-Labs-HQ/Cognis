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

async function needsConfiguration({ gatewayId, adapterId }, signal) {
    try {
        const response = await apiFetch(
            `/api/v1/gateways/${encodeURIComponent(gatewayId)}/adapters/${encodeURIComponent(adapterId)}/config`,
            { signal },
        );
        return !response.ok || (await response.json()).configured !== true;
    } catch (error) {
        if (!signal?.aborted)
            void uiCtx.capabilities.get("ui:log")?.(
                "warn",
                "module_adapter_status_unavailable",
                { gatewayId, adapterId, errorName: error?.name },
            );
        return true;
    }
}

export async function presentActivationGuidance(module, i18n, signal) {
    const guidance = normalizeActivationGuidance(module.ui?.activationGuidance);
    if (!guidance) return;
    const urlFor = uiCtx.capabilities.get("ui:pageComposer:adapterUrl");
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
    const description = guidance.descriptionKey
        ? `<p>${escapeHtml(moduleI18n.t(guidance.descriptionKey))}</p>`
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
            return `<li><strong>${escapeHtml(moduleI18n.t(step.labelKey))}</strong>${step.descriptionKey ? `<p>${escapeHtml(moduleI18n.t(step.descriptionKey))}</p>` : ""}${targetList}</li>`;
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
        title: moduleI18n.t(guidance.titleKey),
        body: `${description}<ol class="module-activation-guidance">${steps}</ol>`,
        actions: [
            {
                id: "configure",
                prompt: pending.size > 0,
                label: i18n.t("ui.app.modules.configure_adapters"),
                variant: "confirm",
            },
            {
                id: "later",
                label: i18n.t("ui.app.modules.configure_later"),
                variant: "neutral",
            },
        ],
    });
    if (!signal?.aborted && (action === "configure" || destination)) {
        await uiCtx.capabilities.get("ui:navigate")?.(
            destination ?? pending.values().next().value ?? "/administration",
        );
    }
}
