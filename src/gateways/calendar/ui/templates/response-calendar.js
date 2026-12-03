export function renderResponseCalendar({
    i18n,
    escapeHtml,
    calendars,
    selectedCalendarId,
}) {
    return `
                <div class="calendar-response-calendar-picker">
                    <p>${escapeHtml(i18n.t("gateway.calendar.accept_calendar_prompt"))}</p>
                    <select id="calendar-response-target-calendar" aria-label="${escapeHtml(i18n.t("gateway.calendar.event_calendar"))}">
                        ${calendars
                            .map(
                                (calendar) =>
                                    `<option value="${escapeHtml(calendar.id)}"${calendar.id === selectedCalendarId ? " selected" : ""}>${escapeHtml(calendar.name || calendar.id)}</option>`,
                            )
                            .join("")}
                    </select>
                </div>
            `;
}
