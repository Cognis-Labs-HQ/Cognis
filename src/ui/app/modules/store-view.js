import { formatTemplate } from "../../reuse/format-template.js";
import { formatDateTime } from "../../reuse/timestamp.js";
import {
    createPagination,
    renderPaginationControls,
    bindPaginationControls,
    preservePaginationFocus,
} from "../../reuse/pagination.js";
import { escapeHtml } from "../../reuse/escape-html.js";

// Use actual grid tracks so narrow screens and wrapped actions never clip row five.
function sizeGrid(grid) {
    let rows = 0;
    let top = -1;
    let bottom = 0;
    for (const card of grid.children) {
        if (card.offsetTop !== top) {
            top = card.offsetTop;
            if (++rows > 5) break;
        }
        bottom = Math.max(bottom, top + card.offsetHeight);
    }
    const limit = rows > 5 ? bottom + "px" : "";
    if (grid.style.maxHeight !== limit) grid.style.maxHeight = limit;
}

export function createStoreView(root, i18n, signal, activityTemplate) {
    const pagination = createPagination({ perPage: 10 });
    const observer =
        typeof ResizeObserver === "function"
            ? new ResizeObserver(() => {
                  const grid = root.querySelector(".module-store-grid");
                  if (grid) sizeGrid(grid);
              })
            : null;
    signal.addEventListener("abort", () => observer?.disconnect(), {
        once: true,
    });
    function refresh(redraw) {
        const scrollTop =
            root.querySelector(".module-store-grid")?.scrollTop ?? 0;
        preservePaginationFocus(root, redraw, "[data-module-history]");
        observer?.disconnect();
        const grid = root.querySelector(".module-store-grid");
        if (grid) {
            sizeGrid(grid);
            grid.scrollTop = scrollTop;
            observer?.observe(grid);
            for (const card of grid.children) observer?.observe(card);
        }
        const history = root.querySelector("[data-module-history]");
        if (!history) return;
        function bind() {
            bindPaginationControls(history, pagination, {
                onChange(page) {
                    preservePaginationFocus(history, () => {
                        history.innerHTML = renderHistory(page);
                        bind();
                    });
                },
            });
        }
        bind();
    }

    const title = i18n.translate("ui.app.modules.recent");
    let moduleNames;
    function row(task) {
        const name = moduleNames.get(task.moduleUuid) ?? task.moduleId;
        const actionKey =
            {
                "force-update": "ui.app.modules.force_update",
                "change-channel": "ui.app.modules.change_release_channel",
                upgrade: "ui.app.modules.upgrade",
                downgrade: "ui.app.modules.downgrade",
                refresh: "ui.app.modules.catalog.refresh",
                check: "ui.app.modules.check_updates",
            }[task.action] ?? "ui.reuse." + task.action;
        const label = [
            name,
            i18n.translate(actionKey),
            task.scheduled
                ? i18n.translate(
                      task.action === "refresh"
                          ? "ui.app.modules.automatic"
                          : "ui.app.modules.scheduled",
                  )
                : i18n.translate("ui.app.modules.manual"),
        ]
            .filter(Boolean)
            .join(" · ");
        const started = task.startedAt ? formatDateTime(task.startedAt) : "";
        return `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(started)}</td><td><strong>${escapeHtml(i18n.translate("ui.app.modules." + task.status))}</strong></td></tr>`;
    }

    function renderHistory(page) {
        const controls = renderPaginationControls({
            page,
            ariaLabel: title,
            escapeHtml,
            labels: {
                previous: i18n.translate("ui.reuse.previous"),
                next: i18n.translate("ui.reuse.next"),
                status: i18n.translate("ui.reuse.pagination_page"),
            },
        });
        return formatTemplate(activityTemplate, {
            title: escapeHtml(title),
            operation: escapeHtml(
                i18n.translate("ui.app.modules.history.operation"),
            ),
            started: escapeHtml(
                i18n.translate("ui.app.modules.history.started"),
            ),
            status: escapeHtml(i18n.translate("ui.reuse.status")),
            rows: page.items.map(row).join(""),
            controls,
        });
    }
    function render(tasks, local, modules) {
        const history = [...tasks];
        for (const task of local.values()) {
            if (
                !tasks.some(
                    (entry) =>
                        entry.moduleUuid === task.moduleUuid &&
                        ["running", "queued"].includes(entry.status),
                )
            )
                history.unshift(task);
        }
        moduleNames = new Map(
            modules.map((module) => [
                module.uuid,
                module.localizedPresentation?.name,
            ]),
        );
        const page = pagination.updateData(history);
        return history.length
            ? `<section class="module-activity" data-module-history aria-live="polite">${renderHistory(page)}</section>`
            : "";
    }
    return { render, refresh };
}

export function storeElements(i18n, renderStore) {
    return [
        {
            id: "module-store",
            label: i18n.translate("ui.reuse.modules"),
            pinned: true,
            gridSize: {
                default: [12, 8],
                min: [6, 5],
                max: "full",
            },
            render: renderStore,
        },
    ];
}

export function pendingModuleTask(uuid, serverTasks, pendingModuleActions) {
    return (
        serverTasks.find(
            (task) =>
                task.moduleUuid === uuid &&
                ["queued", "running"].includes(task.status),
        ) ?? pendingModuleActions.get(uuid)
    );
}
