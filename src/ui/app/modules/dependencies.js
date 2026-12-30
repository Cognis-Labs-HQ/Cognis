import { escapeHtml } from "../../reuse/escape-html.js";
import { beginButtonLoading } from "../../reuse/button-loading.js";
import { openPopup } from "../../reuse/popup.js";
import { showToast } from "../../reuse/toast.js";

function references(module, kind) {
    const values =
        kind === "hard"
            ? (module.hardDependencies ?? [])
            : (module.softDependencies ?? []);
    return [...new Set(values.filter((value) => typeof value === "string"))];
}

function findDependency(modules, reference) {
    return modules.find(
        (candidate) =>
            candidate.uuid === reference || candidate.id === reference,
    );
}

function dependencyEntries(module, modules, kind) {
    return references(module, kind).map((reference) => ({
        kind,
        reference,
        module: findDependency(modules, reference),
    }));
}

function isSatisfied({ module }) {
    return module?.installed && module.status === "enabled";
}

export function moduleActionNeedsDependencies(module, action) {
    if (action === "configure") return module.status !== "enabled";
    if (["update", "force-update", "change-channel"].includes(action))
        return module.status === "enabled";
    return ["install", "enable"].includes(action);
}

export function dependencyLifecycleAction(module) {
    return module.installed ? "enable" : "install";
}

export function areModuleDependenciesSatisfied(module, modules) {
    return [
        ...dependencyEntries(module, modules, "hard"),
        ...dependencyEntries(module, modules, "soft"),
    ].every(isSatisfied);
}

const lifecycleErrorKeys = new Map([
    ["module_dependency_disabled", "ui.app.modules.hard_dependency_blocked"],
    ["module_dependency_unavailable", "ui.app.modules.hard_dependency_blocked"],
    ["github_connection_timeout", "ui.app.modules.github_timeout_warning"],
    ["module_install_timeout", "ui.app.modules.install_timeout"],
    ["module_validation_failed", "ui.app.modules.validation_failed"],
    ["module_busy", "ui.app.modules.task.busy"],
    ["module_action_failed", "ui.app.modules.task.activation.failed"],
    ["module_enabled", "ui.app.modules.task.uninstall.failed"],
    ["module_uninstall_failed", "ui.app.modules.task.uninstall.failed"],
]);

export function resolveModuleLifecycleErrorMessage(error, i18n) {
    const key = lifecycleErrorKeys.get(error?.code);
    return key ? i18n.translate(key) : null;
}

function actionState(hard, soft) {
    const requiredMissing = hard.some((entry) => !isSatisfied(entry));
    const optionalMissing = soft.some((entry) => !isSatisfied(entry));
    return {
        disabled: requiredMissing,
        variant: requiredMissing || optionalMissing ? "neutral" : "confirm",
    };
}

export function moduleDependencyActionState(module, modules) {
    return actionState(
        dependencyEntries(module, modules, "hard"),
        dependencyEntries(module, modules, "soft"),
    );
}

export function dependencyMessage(module, modules, i18n) {
    const missing = (kind) =>
        dependencyEntries(module, modules, kind).some(
            (entry) => !isSatisfied(entry),
        );
    const required = missing("hard");
    const optional = missing("soft");
    if (!required && !optional) return "";
    const key = required
        ? optional
            ? "dependencies_message"
            : "dependencies_required"
        : "dependencies_optional";
    return i18n
        .translate("ui.app.modules." + key)
        .replace("{{module}}", () =>
            String(module.localizedPresentation?.name ?? module.name),
        );
}

function renderDependencyCard(entry, i18n) {
    const dependency = entry.module;
    const name =
        dependency?.localizedPresentation?.name ??
        dependency?.name ??
        entry.reference;
    const kindKey =
        entry.kind === "hard"
            ? "ui.app.modules.required"
            : "ui.app.modules.optional";
    const hint = escapeHtml(
        i18n.translate(
            entry.kind === "hard"
                ? "ui.app.modules.required_hint"
                : "ui.app.modules.optional_hint",
        ),
    );
    const details = dependency
        ? `<a class="btn-neutral module-dependency-details" title="${escapeHtml(i18n.translate("ui.reuse.details"))}" href="/administration/modules/${encodeURIComponent(dependency.uuid)}" aria-label="${escapeHtml(`${i18n.translate("ui.reuse.details")}: ${name}`)}"><span class="module-icon module-icon-forward" aria-hidden="true"></span></a>`
        : "";
    const download =
        dependency && !isSatisfied(entry)
            ? `<button class="btn-confirm module-dependency-download" title="${escapeHtml(i18n.translate(`ui.reuse.${dependencyLifecycleAction(dependency)}`))} • ${hint}" type="button" data-install-dependency="${escapeHtml(entry.reference)}" aria-label="${escapeHtml(`${i18n.translate(`ui.reuse.${dependencyLifecycleAction(dependency)}`)}: ${name}`)}"><span class="module-dependency-action-icon ${dependency.installed ? "module-dependency-action-icon--play" : "module-dependency-action-icon--download"}" aria-hidden="true"></span></button>`
            : "";
    return `<article class="module-dependency-card${isSatisfied(entry) ? " is-satisfied" : ""}">
      <div class="module-dependency-card-copy">
        <h3>${escapeHtml(name)}</h3>
        <div class="module-dependency-pills">
          <span title="${hint}" class="state-pill ${entry.kind === "hard" ? "pill-disabled" : "pill-available"}">${escapeHtml(i18n.translate(kindKey))}</span>
          ${dependency?.recommended ? `<span class="state-pill pill-active">${escapeHtml(i18n.translate("ui.app.modules.recommended"))}</span>` : ""}
        </div>
      </div>
      ${download}
      ${details}
    </article>`;
}

export async function confirmModuleDependencies(
    module,
    modules,
    i18n,
    installDependency,
    reviewedDependencies = new Map(),
) {
    const action = dependencyLifecycleAction(module);
    const hard = dependencyEntries(module, modules, "hard");
    const soft = dependencyEntries(module, modules, "soft");
    const initialActionState = actionState(hard, soft);
    // A catalogue refresh replaces module objects between Install and Enable.
    const reviewed = reviewedDependencies.get(module.uuid);
    reviewedDependencies.delete(module.uuid);
    if (
        !initialActionState.disabled &&
        (action === "install" ||
            soft.every(
                (entry) => isSatisfied(entry) || reviewed?.has(entry.reference),
            ))
    )
        return { soft: [] };

    const message = dependencyMessage(module, modules, i18n);
    const result = await openPopup({
        title: i18n.translate("ui.app.modules.dependencies_title"),
        body: `<div class="module-dependency-list">
          <p data-dependency-message>${escapeHtml(message)}</p>
          ${[...hard, ...soft].map((entry) => renderDependencyCard(entry, i18n)).join("")}
          <p class="module-dependency-warning" data-dependency-warning${initialActionState.disabled ? "" : " hidden"}>${escapeHtml(i18n.translate("ui.app.modules.hard_dependency_blocked"))}</p>
        </div>`,
        actions: [
            {
                id: action,
                label: i18n.translate(`ui.reuse.${action}`),
                variant: initialActionState.variant,
                disabled: initialActionState.disabled,
            },
            {
                id: "cancel",
                label: i18n.translate("ui.reuse.cancel"),
                variant: "neutral",
            },
        ],
        onOpen(overlay, dismiss) {
            overlay
                .querySelectorAll(".module-dependency-details")
                .forEach((link) =>
                    link.addEventListener("click", () => void dismiss()),
                );
            overlay
                .querySelectorAll("[data-install-dependency]")
                .forEach((button) =>
                    button.addEventListener("click", async () => {
                        const entry = [...hard, ...soft].find(
                            (candidate) =>
                                candidate.reference ===
                                button.dataset.installDependency,
                        );
                        if (!entry?.module) return;
                        const finishLoading = beginButtonLoading(button);
                        try {
                            const completed = await installDependency(
                                entry.module,
                            );
                            if (!completed) return;
                            entry.module.installed = true;
                            entry.module.status = "enabled";
                            const card = button.closest(
                                ".module-dependency-card",
                            );
                            button.remove();
                            card?.classList.add("is-satisfied");
                            updateDependencyAction(overlay, action, hard, soft);
                            const summary = overlay.querySelector(
                                "[data-dependency-message]",
                            );
                            summary.textContent =
                                dependencyMessage(module, modules, i18n) ||
                                i18n.translate(
                                    "ui.app.modules.dependencies_ready",
                                );
                        } catch (error) {
                            if (error?.code === "missing_translation")
                                throw error;
                            showToast(
                                resolveModuleLifecycleErrorMessage(
                                    error,
                                    i18n,
                                ) ??
                                    (error instanceof Error
                                        ? error.message
                                        : String(error)),
                                { variant: "error" },
                            );
                        } finally {
                            finishLoading();
                        }
                    }),
                );
        },
    });
    if (result !== action) return null;
    if (action === "install") {
        const skipped = soft
            .filter((entry) => !isSatisfied(entry))
            .map((entry) => entry.reference);
        if (skipped.length)
            reviewedDependencies.set(module.uuid, new Set(skipped));
    }
    return { soft: [] };
}

function updateDependencyAction(overlay, action, hard, soft) {
    const actionButton = overlay.querySelector(
        `[data-popup-action="${action}"]`,
    );
    if (!(actionButton instanceof HTMLButtonElement)) return;
    const state = actionState(hard, soft);
    actionButton.disabled = state.disabled;
    actionButton.classList.toggle("btn-confirm", state.variant === "confirm");
    actionButton.classList.toggle(
        "popup-action-btn--neutral",
        state.variant === "neutral",
    );
    const warning = overlay.querySelector("[data-dependency-warning]");
    if (warning) warning.hidden = !state.disabled;
}

export function resolveInstallDependencies(module, modules, selectedSoft) {
    return [...references(module, "hard"), ...selectedSoft].map((reference) => {
        const dependency = findDependency(modules, reference);
        if (!dependency)
            throw Object.assign(new Error("module_dependency_unavailable"), {
                code: "module_dependency_unavailable",
            });
        return dependency;
    });
}
