import { formatDateTime } from "../../reuse/timestamp.js";
import {
    createPagination,
    renderPaginationControls,
    bindPaginationControls,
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

export function createStoreView(root, i18n, signal) {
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
    function attach(scrollTop) {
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
                    const next =
                        history.querySelector("[data-pagination-next]") ===
                        document.activeElement;
                    history.innerHTML = renderHistory(page);
                    bind();
                    const focusNext =
                        page.hasNext && (next || !page.hasPrevious);
                    history
                        .querySelector(
                            focusNext
                                ? "[data-pagination-next]"
                                : "[data-pagination-previous]",
                        )
                        ?.focus({ preventScroll: true });
                },
            });
        }
        bind();
    }

    const title = i18n.t("ui.app.modules.recent");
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
            i18n.t(actionKey),
            task.scheduled
                ? i18n.t(
                      task.action === "refresh"
                          ? "ui.app.modules.automatic"
                          : "ui.app.modules.scheduled",
                  )
                : i18n.t("ui.app.modules.manual"),
            task.startedAt && formatDateTime(task.startedAt),
        ]
            .filter(Boolean)
            .join(" · ");
        return `<li><span>${escapeHtml(label)}</span><strong>${escapeHtml(i18n.t("ui.app.modules." + task.status))}</strong></li>`;
    }

    function renderHistory(page) {
        const controls =
            page.pageCount > 1
                ? renderPaginationControls({
                      page,
                      ariaLabel: title,
                      escapeHtml,
                      labels: {
                          previous: i18n.t("ui.reuse.previous"),
                          next: i18n.t("ui.reuse.next"),
                          status: i18n.t("ui.app.modules.history.page"),
                      },
                  })
                : "";
        return `<h3>${escapeHtml(title)}</h3><ul>${page.items.map(row).join("")}</ul>${controls}`;
    }
    function render(tasks, local, modules) {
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

        moduleNames = new Map(
            modules.map((module) => [
                module.uuid,
                module.localizedPresentation?.name,
            ]),
        );
        const page = pagination.updateData(history);
        return {
            active: active.length
                ? `<div class="module-activity" aria-live="polite"><ul>${active.map(row).join("")}</ul></div>`
                : "",
            history: history.length
                ? `<section class="module-activity" data-module-history>${renderHistory(page)}</section>`
                : "",
        };
    }
    return { render, attach };
}
