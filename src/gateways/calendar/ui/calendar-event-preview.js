import { createAnchoredPopup } from "/static/reuse/popup.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import {
    formatDate,
    formatTime,
    getBrowserDetectedTimezone,
} from "/static/reuse/timestamp.js";
import { addDays, listEventsInWindow } from "./calendar-ui-helpers.js";
import {
    compareEventsForDisplay,
    resolveAllDayRange,
} from "./calendar-event-dates.js";

const triggerSelector =
    "[data-day-dot-date], .calendar-slot-event[data-calendar-event]";

let nextPreviewId = 0;

export function mountCalendarEventPreviews(root, { getEvents, i18n, signal }) {
    if (signal?.aborted) return;
    const popup = createAnchoredPopup({ className: "calendar-event-preview" });
    const descriptionId = `calendar-event-preview-${++nextPreviewId}`;
    let anchor;
    let description;
    let closeTimer;

    function hide() {
        clearTimeout(closeTimer);
        if (anchor) {
            if (description)
                anchor.setAttribute("aria-describedby", description);
            else anchor.removeAttribute("aria-describedby");
        }
        anchor = null;
        popup.hide();
    }

    function show(event) {
        const trigger = event.target.closest?.(triggerSelector);
        if (!trigger || !root.contains(trigger)) return;
        clearTimeout(closeTimer);
        if (trigger === anchor) return;
        hide();

        const dateValue = trigger.dataset.dayDotDate;
        const date = dateValue ? new Date(dateValue) : null;
        const entries = date
            ? listEventsInWindow(getEvents(), date, addDays(date, 1))
            : getEvents().filter(
                  (entry) =>
                      String(entry.id) === trigger.dataset.calendarEvent &&
                      String(entry.calendarId) === trigger.dataset.calendarId,
              );
        if (!entries.length) return;
        const heading = date
            ? `<strong>${escapeHtml(formatDate(date, "", { timeZone: getBrowserDetectedTimezone() }))}</strong>`
            : "";
        const items = entries.sort(compareEventsForDisplay).map((entry) => {
            const time = resolveAllDayRange(entry.startAt, entry.endAt)
                ? i18n.translate("gateway.calendar.all_day")
                : `${formatTime(entry.startAt)} – ${formatTime(entry.endAt)}`;
            return `<li><span>${escapeHtml(entry.title)}</span><small>${escapeHtml(time)}</small></li>`;
        });
        popup.show(
            trigger,
            `<div id="${descriptionId}">${heading}<ul>${items.join("")}</ul></div>`,
        );
        anchor = trigger;
        description = anchor.getAttribute("aria-describedby");
        anchor.setAttribute(
            "aria-describedby",
            [description, descriptionId].filter(Boolean).join(" "),
        );
    }

    function scheduleClose() {
        if (!anchor) return;
        clearTimeout(closeTimer);
        closeTimer = setTimeout(() => {
            const panel = document.getElementById(descriptionId)?.parentElement;
            if (
                !anchor?.matches(":hover, :focus-within") &&
                !panel?.matches(":hover")
            )
                hide();
        }, 160);
    }

    root.addEventListener("pointerover", show, { signal });
    root.addEventListener("focusin", show, { signal });
    root.addEventListener("focusout", scheduleClose, { signal });
    root.addEventListener("click", hide, { signal });
    root.addEventListener("change", hide, { signal });
    root.addEventListener(
        "scroll",
        () => {
            if (anchor?.isConnected) popup.reposition();
            else hide();
        },
        { capture: true, signal },
    );
    document.addEventListener(
        "pointerout",
        (event) => {
            const panel = document.getElementById(descriptionId)?.parentElement;
            if (anchor?.contains(event.target) || panel?.contains(event.target))
                scheduleClose();
        },
        { signal },
    );
    document.addEventListener(
        "keydown",
        (event) => {
            if (event.key === "Escape") hide();
        },
        { signal },
    );
    window.addEventListener("resize", hide, { signal });
    signal?.addEventListener(
        "abort",
        () => {
            hide();
            popup.destroy();
        },
        { once: true },
    );
}
