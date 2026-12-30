/**
 * Provides reusable pagination for structured data sets and navigation controls.
 *
 * Public exports:
 *   createPagination(options) — creates a stateful paginator for array records.
 *   renderPaginationControls(options) — renders Previous, status, and Next controls.
 *   bindPaginationControls(root, pagination, options) — binds rendered controls.
 *   preservePaginationFocus(root, render) — keeps focus inside an active pager during a redraw.
 *
 * Usage:
 *   const pagination = createPagination({ data: records, perPage: 10 });
 *   const page = pagination.getPage();
 *   root.innerHTML = renderPaginationControls({ page, labels, escapeHtml });
 *   bindPaginationControls(root, pagination, { onChange: render });
 *
 * @param {{ data?: Array<unknown>, perPage: number, initialPage?: number }} options
 * @returns {{ getPage: () => object, next: () => object, previous: () => object, setPage: (pageIndex: number) => object, updateData: (data: Array<unknown>) => object }}
 */

import { uiCtx } from "./ui-ctx.js";

export function createPagination({ data = [], perPage, initialPage = 0 } = {}) {
    if (!Number.isInteger(perPage) || perPage < 1) {
        throw new Error("Pagination perPage must be a positive integer.");
    }
    let records = Array.isArray(data) ? data : [];
    let remoteTotal;
    let pageIndex = Number.isInteger(initialPage)
        ? Math.max(0, initialPage)
        : 0;

    function getPage() {
        const pageCount = Math.max(
            1,
            Math.ceil((remoteTotal ?? records.length) / perPage),
        );
        pageIndex = Math.min(pageIndex, pageCount - 1);
        return Object.freeze({
            items:
                remoteTotal !== undefined
                    ? records
                    : records.slice(
                          pageIndex * perPage,
                          (pageIndex + 1) * perPage,
                      ),
            pageIndex,
            pageNumber: pageIndex + 1,
            pageCount,
            perPage,
            totalCount: remoteTotal ?? records.length,
            hasPrevious: pageIndex > 0,
            hasNext: pageIndex + 1 < pageCount,
        });
    }

    function setPage(nextPageIndex) {
        if (!Number.isInteger(nextPageIndex)) {
            throw new Error("Pagination page index must be an integer.");
        }
        if (remoteTotal !== undefined && pageIndex !== nextPageIndex)
            records = [];
        pageIndex = Math.max(0, nextPageIndex);
        return getPage();
    }

    function updateData(nextData) {
        if (!Array.isArray(nextData)) {
            throw new Error("Pagination data must be an array.");
        }
        remoteTotal = undefined;
        records = nextData;
        return getPage();
    }

    return {
        /** Bind a server page without allocating placeholder rows for the other pages. */
        updatePage({ items, total, page }) {
            if (
                !Array.isArray(items) ||
                items.length > perPage ||
                !Number.isSafeInteger(total) ||
                total < items.length ||
                !Number.isSafeInteger(page) ||
                page < 1
            )
                throw new Error("invalid_pagination_page");
            remoteTotal = total;
            records = items;
            pageIndex = page - 1;
            return getPage();
        },
        getPage,
        next: () => setPage(pageIndex + 1),
        previous: () => setPage(pageIndex - 1),
        setPage,
        updateData,
    };
}

/**
 * Renders standard pagination controls for a structured page result.
 *
 * @param {{ page: object, labels: { previous: string, next: string, status: string }, escapeHtml?: (value: unknown) => string, ariaLabel?: string }} options
 * @returns {string}
 */
export function renderPaginationControls({
    page,
    labels,
    escapeHtml = (value) => String(value),
    ariaLabel = "",
}) {
    const status = String(labels.status ?? "")
        .replace("{{current}}", String(page.pageNumber))
        .replace("{{total}}", String(page.pageCount));
    return `<nav class="pagination-controls" aria-label="${escapeHtml(ariaLabel)}">
        <button class="btn-neutral" type="button" data-pagination-previous${page.hasPrevious ? "" : " disabled"}>${escapeHtml(labels.previous)}</button>
        <span>${escapeHtml(status)}</span>
        <button class="btn-neutral" type="button" data-pagination-next${page.hasNext ? "" : " disabled"}>${escapeHtml(labels.next)}</button>
    </nav>`;
}

/**
 * Binds the standard pagination buttons to a paginator.
 *
 * @param {HTMLElement} root
 * @param {{ next: () => object, previous: () => object }} pagination
 * @param {{ onChange?: (page: object) => void }} options
 * @returns {void}
 */
export function bindPaginationControls(root, pagination, { onChange } = {}) {
    root?.querySelector("[data-pagination-previous]")?.addEventListener(
        "click",
        () => onChange?.(pagination.previous()),
    );
    root?.querySelector("[data-pagination-next]")?.addEventListener(
        "click",
        () => onChange?.(pagination.next()),
    );
}

/** Restore only the active pager, switching direction at a page boundary. */
export function preservePaginationFocus(root, render, sectionSelector) {
    // A redraw may replace the section itself along with its controls.
    const section = () =>
        sectionSelector ? root.querySelector(sectionSelector) : root;
    const next = "[data-pagination-next]";
    const previous = "[data-pagination-previous]";
    const focused = section()?.querySelector(
        next + ":focus, " + previous + ":focus",
    );
    const direction = focused?.matches(next) ? next : previous;
    render();
    if (!focused) return;
    const current = section();
    const preferred = current?.querySelector(direction + ":enabled");
    const target =
        preferred ??
        current?.querySelector(next + ":enabled, " + previous + ":enabled");
    target?.focus({ preventScroll: true });
}

uiCtx.capabilities.contribute("ui:pagination", {
    preservePaginationFocus,
    createPagination,
    renderPaginationControls,
    bindPaginationControls,
});
