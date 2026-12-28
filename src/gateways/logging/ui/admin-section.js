import { loadTemplate } from "/static/reuse/template-loader.js";
import { formatTemplate } from "/static/reuse/format-template.js";
import { createLogCalendar } from "./calendar.js";
import { bindCapability } from "/static/reuse/capabilities.js";
import {
    formatDateTime,
    getEffectiveTimezone,
} from "/static/reuse/timestamp.js";

import {
    createPagination,
    bindPaginationControls,
    preservePaginationFocus,
    renderPaginationControls,
} from "/static/reuse/pagination.js";

const log = bindCapability("ui:log");

const RECONNECT_DELAY_MS = 2000;
const MAX_SILENT_RECONNECT_ATTEMPTS = 2;
function buildQuery(severity, keyword, timeRange) {
    const params = new URLSearchParams();
    if (severity && severity !== "all") {
        params.set("severity", severity);
    }
    if (keyword) {
        params.set("keyword", keyword);
    }
    if (timeRange && timeRange !== "all") {
        params.set("timeRange", timeRange);
    }
    const query = params.toString();
    return query ? `?${query}` : "";
}

function parseSseBlock(block) {
    const lines = block.split("\n");
    let eventName = "message";
    const dataLines = [];
    for (const line of lines) {
        if (line.startsWith("event:")) {
            eventName = line.slice("event:".length).trim();
            continue;
        }
        if (line.startsWith("data:")) {
            dataLines.push(line.slice("data:".length).trim());
        }
    }
    if (!dataLines.length) return null;
    return { eventName, data: dataLines.join("\n") };
}

function buildMetadataHtml(entry, escapeHtml) {
    const copy = { ...entry };
    delete copy.id;
    delete copy.ts;
    delete copy.level;
    delete copy.message;
    if (!Object.keys(copy).length) return "";
    return `<pre class="logs-stream-meta">${escapeHtml(JSON.stringify(copy, null, 2))}</pre>`;
}

function renderLogRow(entry, i18n, escapeHtml) {
    const level = String(entry.level ?? "info").toLowerCase();
    const timestamp = formatDateTime(
        entry.ts,
        i18n.t("ui.app.admin.logs.time_unknown"),
        { includeSeconds: true },
    );
    const message = escapeHtml(
        String(entry.message ?? i18n.t("ui.app.admin.logs.message_missing")),
    );
    return `
      <article class="logs-stream-row logs-stream-row--${escapeHtml(level)}">
        <header class="logs-stream-row-header">
          <time class="logs-stream-time">${escapeHtml(timestamp)}</time>
          <span class="logs-stream-level">${escapeHtml(level.toUpperCase())}</span>
        </header>
        <p class="logs-stream-message">${message}</p>
        ${buildMetadataHtml(entry, escapeHtml)}
      </article>
    `;
}

/**
 * Logging gateway admin section.
 *
 * Contributes a live logs stream to the Administration page with severity and
 * keyword filtering.
 *
 * @param {{ i18n: object, apiFetch: Function, escapeHtml: Function, showToast: Function }} deps
 * @returns {{ id: string, label: string, dataReady: Promise<void>, subComposerOptions: object }}
 */
export function createAdminSection({ i18n, apiFetch, escapeHtml, showToast }) {
    let template;
    const ready = loadTemplate(
        "administration",
        "/static/gateways/logging/templates",
    ).then((html) => {
        template = html;
    });
    const pagination = createPagination({ perPage: 10 });
    let controlsElement = null;
    let controlsMarkup = "";
    let streamController = null;
    let reconnectTimer = null;
    let panelElement = null;
    let resultsElement = null;
    let statusElement = null;
    let visibilityListenerAttached = false;
    let reconnectAttempts = 0;
    let activeSession = 0;
    let calendar;
    let activeFilters = {
        severity: "info",
        keyword: "",
        timeRange: "all",
    };

    function isPanelActive() {
        return !!panelElement?.isConnected;
    }

    function setStatus(message = "") {
        if (!(statusElement instanceof HTMLElement)) return;
        statusElement.textContent = message;
        statusElement.hidden = message === "";
    }

    function renderSnapshot() {
        if (!resultsElement || !controlsElement) return;
        const page = pagination.getPage();
        resultsElement.innerHTML = page.items.length
            ? page.items
                  .map((entry) => renderLogRow(entry, i18n, escapeHtml))
                  .join("")
            : `<p class="logs-stream-empty">${escapeHtml(i18n.t("ui.app.admin.logs.empty"))}</p>`;
        const markup = page.totalCount
            ? renderPaginationControls({
                  page,
                  ariaLabel: i18n.t("ui.app.admin.logs"),
                  escapeHtml,
                  labels: {
                      previous: i18n.t("ui.reuse.previous"),
                      next: i18n.t("ui.reuse.next"),
                      status: i18n.t("ui.reuse.pagination_page"),
                  },
              })
            : "";
        // Keep keyboard focus while the stream updates rows on the current page.
        if (markup === controlsMarkup) return;
        controlsMarkup = markup;
        preservePaginationFocus(controlsElement, () => {
            controlsElement.innerHTML = markup;
            bindPaginationControls(controlsElement, pagination, {
                onChange: () => void startStream(),
            });
        });
    }

    function resetLogs() {
        pagination.updateData([]);
        renderSnapshot();
    }

    function detachVisibilityListener() {
        if (!visibilityListenerAttached) return;
        document.removeEventListener(
            "visibilitychange",
            handleVisibilityChange,
        );
        visibilityListenerAttached = false;
    }

    function stopStream() {
        activeSession++;
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
        if (streamController) {
            streamController.abort();
            streamController = null;
        }
        reconnectAttempts = 0;
        setStatus("");
    }

    function scheduleReconnect(sessionId) {
        if (!isPanelActive() || sessionId !== activeSession) return;
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
        }
        reconnectTimer = setTimeout(() => {
            if (!isPanelActive() || sessionId !== activeSession) return;
            void startStream();
        }, RECONNECT_DELAY_MS);
    }

    async function consumeStream(stream, sessionId) {
        const reader = stream.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (sessionId === activeSession) {
            const { done, value } = await reader.read();
            if (done || sessionId !== activeSession) break;
            buffer += decoder.decode(value, { stream: true });
            let marker = buffer.indexOf("\n\n");
            while (marker !== -1) {
                const block = buffer.slice(0, marker);
                buffer = buffer.slice(marker + 2);
                if (block.startsWith(":")) {
                    marker = buffer.indexOf("\n\n");
                    continue;
                }
                const parsed = parseSseBlock(block);
                if (!parsed) {
                    marker = buffer.indexOf("\n\n");
                    continue;
                }
                if (parsed.eventName === "reset") {
                    resetLogs();
                    marker = buffer.indexOf("\n\n");
                    continue;
                }
                if (parsed.eventName === "snapshot_error") {
                    setStatus(i18n.t("ui.app.admin.logs.snapshot_failed"));
                    marker = buffer.indexOf("\n\n");
                    continue;
                }
                if (parsed.eventName === "page") {
                    try {
                        const snapshot = JSON.parse(parsed.data);
                        pagination.updatePage(snapshot);
                        calendar.update(snapshot.dates);
                        renderSnapshot();
                        setStatus("");
                    } catch (parseError) {
                        void log(
                            "warn",
                            "logging_invalid_page_event",
                            parseError,
                        );
                    }
                }
                marker = buffer.indexOf("\n\n");
            }
        }
    }

    async function startStream() {
        stopStream();
        if (!isPanelActive()) return;
        streamController = new AbortController();
        const sessionId = activeSession;
        try {
            const query = buildQuery(
                activeFilters.severity,
                activeFilters.keyword,
                activeFilters.timeRange,
            );
            const params = new URLSearchParams(query);
            const { pageNumber, perPage } = pagination.getPage();
            params.set("page", String(pageNumber));
            params.set("timezone", getEffectiveTimezone());
            if (activeFilters.from) {
                params.set("from", activeFilters.from);
                params.set("to", activeFilters.to);
            }
            const response = await apiFetch(
                `/api/v1/logging/stream?${params}`,
                {
                    limit: perPage,
                    signal: streamController.signal,
                    headers: {
                        accept: "text/event-stream",
                    },
                },
            );
            if (sessionId !== activeSession) return;
            if (!response.ok || !response.body) {
                throw new Error(`stream_http_${response.status}`);
            }
            reconnectAttempts = 0;
            setStatus("");
            await consumeStream(response.body, sessionId);
        } catch (streamError) {
            if (
                sessionId !== activeSession ||
                streamController?.signal.aborted ||
                !isPanelActive()
            ) {
                return;
            }
            void log("warn", "logging_stream_failed", streamError);
            reconnectAttempts += 1;
            setStatus(i18n.t("ui.app.admin.logs.stream_failed"));
            if (reconnectAttempts > MAX_SILENT_RECONNECT_ATTEMPTS) {
                showToast(i18n.t("ui.app.admin.logs.stream_failed"), {
                    variant: "warning",
                });
                reconnectAttempts = 0;
            }
            scheduleReconnect(sessionId);
            return;
        }
        if (sessionId === activeSession && isPanelActive()) {
            scheduleReconnect(sessionId);
        }
    }

    function handleVisibilityChange() {
        if (document.hidden) {
            stopStream();
            return;
        }
        if (isPanelActive()) {
            void startStream();
        }
    }

    function bindSection(root) {
        panelElement = root.querySelector(".logs-stream-panel");
        controlsMarkup = "";
        controlsElement = root.querySelector("[data-log-pagination]");
        resultsElement = root.querySelector(".logs-stream-results");
        statusElement = root.querySelector(".logs-stream-status");
        const severitySelect = root.querySelector('[name="logsSeverity"]');
        const keywordInput = root.querySelector('[name="logsKeyword"]');
        const timeRangeSelect = root.querySelector('[name="logsTimeRange"]');
        const applyButton = root.querySelector(".logs-stream-apply");

        if (
            !(panelElement instanceof HTMLElement) ||
            !(controlsElement instanceof HTMLElement) ||
            !(resultsElement instanceof HTMLElement) ||
            !(statusElement instanceof HTMLElement) ||
            !(severitySelect instanceof HTMLSelectElement) ||
            !(keywordInput instanceof HTMLInputElement) ||
            !(timeRangeSelect instanceof HTMLSelectElement) ||
            !(applyButton instanceof HTMLButtonElement)
        ) {
            return;
        }

        calendar = createLogCalendar(
            root.querySelector("[data-log-calendar]"),
            i18n,
            timeRangeSelect,
        );
        severitySelect.value = activeFilters.severity;
        keywordInput.value = activeFilters.keyword;
        timeRangeSelect.value = activeFilters.timeRange;
        renderSnapshot();

        const applyFilters = () => {
            activeFilters = {
                ...calendar.selection(),
                severity: severitySelect.value || "all",
                keyword: keywordInput.value.trim(),
                timeRange: timeRangeSelect.value || "all",
            };
            reconnectAttempts = 0;
            resetLogs();
            void startStream();
        };

        applyButton.addEventListener("click", applyFilters);
        keywordInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                applyFilters();
            }
        });

        if (!visibilityListenerAttached) {
            document.addEventListener(
                "visibilitychange",
                handleVisibilityChange,
            );
            visibilityListenerAttached = true;
        }

        void startStream();
    }

    function unbindSection() {
        detachVisibilityListener();
        stopStream();
        panelElement = null;
        controlsElement = null;
        resultsElement = null;
        statusElement = null;
    }

    return {
        id: "logs",
        label: i18n.t("ui.app.admin.logs"),
        dataReady: ready,
        subComposerOptions: {
            allowCustomization: false,
            preferenceKey: "administration-logs-layout",
            heading: i18n.t("ui.app.admin.logs"),
            elements: [
                {
                    id: "logs-stream",
                    label: i18n.t("ui.app.admin.logs.stream"),
                    pinned: true,
                    render: () =>
                        formatTemplate(template, {
                            filter_severity: escapeHtml(
                                i18n.t("ui.app.admin.logs.filter_severity"),
                            ),
                            all: escapeHtml(
                                i18n.t("ui.app.admin.logs.severity.all"),
                            ),
                            debug: escapeHtml(i18n.t("ui.reuse.debug")),
                            info: escapeHtml(
                                i18n.t("ui.app.admin.logs.severity.info"),
                            ),
                            warn: escapeHtml(
                                i18n.t("ui.app.admin.logs.severity.warn"),
                            ),
                            error: escapeHtml(
                                i18n.t("ui.app.admin.logs.severity.error"),
                            ),
                            filter_keyword: escapeHtml(
                                i18n.t("ui.app.admin.logs.filter_keyword"),
                            ),
                            filter_keyword_placeholder: escapeHtml(
                                i18n.t(
                                    "ui.app.admin.logs.filter_keyword_placeholder",
                                ),
                            ),
                            filter_time_range: escapeHtml(
                                i18n.t("ui.app.admin.logs.filter_time_range"),
                            ),
                            time_range_all: escapeHtml(
                                i18n.t("ui.app.admin.logs.time_range.all"),
                            ),
                            "5m": escapeHtml(
                                i18n.t("ui.app.admin.logs.time_range.5m"),
                            ),
                            "15m": escapeHtml(
                                i18n.t("ui.app.admin.logs.time_range.15m"),
                            ),
                            "1h": escapeHtml(
                                i18n.t("ui.app.admin.logs.time_range.1h"),
                            ),
                            "6h": escapeHtml(
                                i18n.t("ui.app.admin.logs.time_range.6h"),
                            ),
                            "24h": escapeHtml(
                                i18n.t("ui.app.admin.logs.time_range.24h"),
                            ),
                            calendar: escapeHtml(
                                i18n.t("gateway.logging.calendar"),
                            ),
                            month: escapeHtml(i18n.t("gateway.logging.month")),
                            clear: escapeHtml(i18n.t("gateway.logging.clear")),
                            refresh: escapeHtml(i18n.t("ui.reuse.refresh")),
                        }),
                },
            ],
            onRender: (root) => {
                bindSection(root);
            },
            onUnmount: () => {
                unbindSection();
            },
        },
    };
}
