import { formatDateTime } from "../../reuse/timestamp.js";
export function renderRepositoryLink({ module, resolveUrl, escapeHtml }) {
    const repositoryUrl = resolveUrl(module);
    if (!repositoryUrl) return "";
    const escapedUrl = escapeHtml(repositoryUrl);
    return `<div class="module-repository-link"><img src="/static/assets/reuse/hyperlink.svg" alt="" aria-hidden="true"><a href="${escapedUrl}" target="_blank" rel="noopener noreferrer">${escapedUrl}</a></div>`;
}

export function renderRestartWarning({ module, i18n, escapeHtml }) {
    if (!module.restartRequired) return "";
    const message = escapeHtml(i18n.t("ui.app.modules.restart_required"));
    return `<span class="module-restart-warning" role="img" aria-label="${message}" title="${message}">!</span>`;
}

export function renderAvailableVersion({
    module,
    selectedBranch,
    releaseChannels,
    compareVersions,
    formatVersion,
    escapeHtml,
}) {
    if (!module.installed) return "";
    const currentVersion = module.installedVersion ?? module.version;
    const channel = releaseChannels(module).find(
        (entry) => entry.name === selectedBranch(module),
    );
    if (!channel?.version || channel.version === currentVersion) return "";
    const isDowngrade = compareVersions(channel.version, currentVersion) < 0;
    const icon = isDowngrade ? "arrow-down" : "arrow-up";
    const version = formatVersion(channel.version);
    return `<span class="module-available-version${isDowngrade ? " is-downgrade" : ""}"><img src="/static/assets/reuse/${icon}.svg" alt="" aria-hidden="true"><span>${escapeHtml(version)}</span></span>`;
}

export const createSelectedBranchResolver =
    (selectedBranches, resolveBranch) => (module) =>
        resolveBranch(
            module,
            selectedBranches.get(module.uuid) ??
                module.selectedBranch ??
                module.installedBranch ??
                module.defaultBranch,
        );

export function renderActivity(tasks, local, modules, i18n, escapeHtml) {
    const active = tasks.filter((task) =>
        ["running", "queued"].includes(task.status),
    );
    const history = tasks.filter((task) =>
        ["completed", "failed"].includes(task.status),
    );
    for (const task of local.values()) {
        if (!active.some((entry) => entry.moduleUuid === task.moduleUuid))
            active.push(task);
    }
    if (!active.length && !history.length) return "";
    const row = (task) => {
        const module = modules.find((entry) => entry.uuid === task.moduleUuid);
        const name = module?.localizedPresentation?.name ?? task.moduleId;
        const actionKey =
            {
                "force-update": "ui.app.modules.force_update",
                "change-channel": "ui.app.modules.change_release_channel",
                upgrade: "ui.app.modules.upgrade",
                downgrade: "ui.app.modules.downgrade",
                check: "ui.app.modules.check_updates",
            }[task.action] ?? "ui.reuse." + task.action;
        const label = [
            name,
            i18n.t(actionKey),
            task.scheduled && i18n.t("ui.app.modules.scheduled"),
            task.startedAt && formatDateTime(task.startedAt),
        ]
            .filter(Boolean)
            .join(" · ");
        return `<li><span>${escapeHtml(label)}</span><strong>${escapeHtml(i18n.t("ui.app.modules." + task.status))}</strong></li>`;
    };
    return `<div class="module-activity" aria-live="polite"><ul>${active.map(row).join("")}</ul>${history.length ? `<details><summary>${escapeHtml(i18n.t("ui.app.modules.recent"))} · ${escapeHtml(i18n.t("ui.app.modules." + history[0].status))}</summary><ul>${history.map(row).join("")}</ul></details>` : ""}</div>`;
}

export function renderActions(
    module,
    {
        pendingAction,
        i18n,
        escapeHtml,
        selectedBranch,
        hasModuleUpdate,
        moduleChangeDirection,
        dependencyHint,
    },
) {
    if (module.restartRequired) {
        return `<button type="button" class="btn-neutral" disabled>${escapeHtml(i18n.t("ui.app.modules.restart_required"))}</button>`;
    }
    if (!module.installed && !module.status) {
        return renderLifecycleButton(module, "install", "confirm");
    }
    const installedLabel =
        pendingAction === "change-channel"
            ? i18n.t("ui.app.modules.changing_release_channel")
            : pendingAction === "force-update"
              ? i18n.t("ui.app.modules.installing")
              : i18n.t("ui.reuse.installed");
    const installedPending = ["change-channel", "force-update"].includes(
        pendingAction,
    );
    const installedState = `<button type="button" class="btn-neutral${installedPending ? " button-loading" : ""}" disabled${installedPending ? ' aria-busy="true"' : ""}>${escapeHtml(installedLabel)}</button>`;
    if (module.status === "enabled") {
        return `${installedState}${hasModuleUpdate(module, selectedBranch(module)) ? renderLifecycleButton(module, "update", "confirm") : ""}${renderLifecycleButton(module, "disable", "cancel")}`;
    }
    return `${installedState}${hasModuleUpdate(module, selectedBranch(module)) ? renderLifecycleButton(module, "update", "confirm") : ""}${renderLifecycleButton(module, "enable", "confirm")}${renderLifecycleButton(module, "uninstall", "cancel")}`;

    function renderLifecycleButton(module, action, consequence) {
        const isPending =
            pendingAction === action ||
            (action === "update" &&
                ["upgrade", "downgrade"].includes(pendingAction));
        const isBlocked = Boolean(pendingAction);
        const updateDirection =
            action === "update"
                ? isPending
                    ? pendingAction
                    : moduleChangeDirection(module, selectedBranch(module))
                : action;
        const pendingLabelKey =
            {
                update: "ui.app.modules.updating",
                enable: "ui.app.modules.enabling",
                disable: "ui.app.modules.disabling",
                uninstall: "ui.app.modules.uninstalling",
                upgrade: "ui.app.modules.upgrading",
                downgrade: "ui.app.modules.downgrading",
            }[updateDirection] ?? "ui.app.modules.installing";
        const labelKey = isPending
            ? pendingLabelKey
            : `ui.${["upgrade", "downgrade"].includes(updateDirection) ? "app.modules" : "reuse"}.${updateDirection}`;
        const hint = ["enable", "install"].includes(action)
            ? dependencyHint()
            : "";
        return `<button type="button"${hint ? ` title="${escapeHtml(hint)}"` : ""} class="btn-${consequence}${isPending ? " button-loading" : ""}" data-module-${action}="${escapeHtml(module.uuid)}"${isBlocked ? " disabled" : ""}${isPending ? ' aria-busy="true"' : ""}>${escapeHtml(i18n.t(labelKey))}</button>`;
    }
}

export function renderState(
    module,
    i18n,
    selectedBranch,
    hasModuleUpdate,
    moduleChangeDirection,
    escapeHtml,
) {
    const state =
        module.status === "enabled"
            ? "ui.reuse.enabled"
            : module.installed
              ? "ui.reuse.disabled"
              : "ui.app.modules.available";
    const direction =
        module.installed && hasModuleUpdate(module, selectedBranch(module))
            ? moduleChangeDirection(module, selectedBranch(module))
            : null;
    const label =
        direction && direction !== "none"
            ? i18n.t(
                  direction === "update"
                      ? "ui.reuse.update"
                      : "ui.app.modules." + direction,
              )
            : "";
    return `<span class="module-state">${escapeHtml(i18n.t(state))}${label ? " · " + escapeHtml(label) : ""}</span>`;
}
