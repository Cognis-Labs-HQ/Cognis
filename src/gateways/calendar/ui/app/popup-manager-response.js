import { bindCapability } from "/static/reuse/capabilities.js";

const log = bindCapability("ui:log");

async function loadResponseMarkup(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("calendar_response_template_unavailable");
    return response.text();
}

export function createCalendarResponseHandler({
    i18n,
    calendarUi,
    showToast,
    openPopup,
    signal,
    getCalendars,
    getSelectedCalendarId,
    setSelectedCalendarId,
    reloadState,
    syncRouteSelection,
    refreshComposer,
    openEventPopup,
}) {
    async function promptResponseScope(eventData) {
        if (eventData.event.recurrence === "none") {
            return false;
        }
        const body = await loadResponseMarkup(
            "/static/gateways/calendar/ui/templates/response-scope.html",
            signal,
        );
        if (signal?.aborted) return null;
        const scopeAction = await openPopup({
            title: i18n.translate("gateway.calendar.response_scope_title"),
            body,
            signal,
            onOpen(overlay) {
                overlay.querySelector(
                    "[data-calendar-response-prompt]",
                ).textContent = i18n.translate(
                    "gateway.calendar.response_scope_prompt",
                );
            },
            actions: [
                {
                    id: "single",
                    label: i18n.translate(
                        "gateway.calendar.respond_this_event",
                    ),
                    variant: "neutral",
                },
                {
                    id: "series",
                    label: i18n.translate(
                        "gateway.calendar.respond_all_events",
                    ),
                    variant: "confirm",
                },
                {
                    id: "cancel",
                    label: i18n.translate("ui.reuse.cancel"),
                    variant: "cancel",
                },
            ],
        });
        if (!scopeAction || scopeAction === "cancel") {
            return null;
        }
        return scopeAction === "series";
    }

    function resolveTargetCalendarId(eventData) {
        const availableCalendars = getCalendars();
        const selectedCalendarId = String(getSelectedCalendarId() ?? "").trim();
        if (
            selectedCalendarId &&
            availableCalendars.some(
                (calendar) => calendar.id === selectedCalendarId,
            )
        ) {
            return selectedCalendarId;
        }
        const sourceCalendarId = String(eventData.calendar?.id ?? "").trim();
        if (
            sourceCalendarId &&
            availableCalendars.some(
                (calendar) => calendar.id === sourceCalendarId,
            )
        ) {
            return sourceCalendarId;
        }
        const fallbackCalendarId = availableCalendars[0]?.id;
        return typeof fallbackCalendarId === "string" &&
            fallbackCalendarId.trim()
            ? fallbackCalendarId
            : null;
    }

    async function promptTargetCalendar(eventData) {
        const availableCalendars = getCalendars()
            .map((calendar) => ({
                id: String(calendar?.id ?? "").trim(),
                name: String(calendar?.name ?? "").trim(),
            }))
            .filter((calendar) => calendar.id);
        if (availableCalendars.length === 0) {
            return null;
        }
        let selectedCalendarId = resolveTargetCalendarId(eventData);
        if (!selectedCalendarId) {
            selectedCalendarId = availableCalendars[0].id;
        }
        const body = await loadResponseMarkup(
            "/static/gateways/calendar/ui/templates/response-calendar.html",
            signal,
        );
        if (signal?.aborted) return null;
        const action = await openPopup({
            title: i18n.translate("gateway.calendar.accept_calendar_title"),
            body,
            signal,
            onOpen(overlay) {
                overlay.querySelector(
                    "[data-calendar-response-prompt]",
                ).textContent = i18n.translate(
                    "gateway.calendar.accept_calendar_prompt",
                );
                const select = overlay.querySelector(
                    "#calendar-response-target-calendar",
                );
                select.setAttribute(
                    "aria-label",
                    i18n.translate("gateway.calendar.event_calendar"),
                );
                for (const calendar of availableCalendars) {
                    const option = select.ownerDocument.createElement("option");
                    option.value = calendar.id;
                    option.textContent = calendar.name || calendar.id;
                    select.append(option);
                }
                select.value = selectedCalendarId;
            },
            actions: [
                {
                    id: "save",
                    label: i18n.translate("ui.reuse.save"),
                    variant: "confirm",
                },
                {
                    id: "cancel",
                    label: i18n.translate("ui.reuse.cancel"),
                    variant: "cancel",
                },
            ],
            onAction: (actionId, overlay) => {
                if (actionId !== "save") return true;
                const chosenCalendarId = String(
                    overlay.querySelector("#calendar-response-target-calendar")
                        ?.value ?? "",
                ).trim();
                if (!chosenCalendarId) return false;
                selectedCalendarId = chosenCalendarId;
                return true;
            },
        });
        if (action !== "save") {
            return null;
        }
        return selectedCalendarId;
    }

    async function handleEventResponse(eventData, responseOption) {
        if (!calendarUi.EVENT_RESPONSE_OPTIONS.includes(responseOption)) {
            return false;
        }
        const respondAll = await promptResponseScope(eventData);
        if (respondAll === null) {
            return false;
        }
        let targetCalendarId = null;
        const isSharedCalendarEvent =
            eventData.calendar?.visibility === "shared";
        if (
            !isSharedCalendarEvent &&
            eventData.meta?.responseUpdatesExistingEvent !== true &&
            (responseOption === "accepted" || responseOption === "tentative")
        ) {
            targetCalendarId = await promptTargetCalendar(eventData);
            if (!targetCalendarId) {
                return false;
            }
        }
        const response = await calendarUi.respondToEvent(
            eventData.calendar.id,
            eventData.event.id,
            responseOption,
            {
                respondAll,
                targetCalendarId,
            },
        );
        if (!response.ok) {
            showToast(
                i18n.translate("gateway.calendar.response_update_failed"),
                "error",
            );
            return false;
        }
        let movedTo = null;
        try {
            const payload = await response.json();
            movedTo = payload?.data?.movedTo ?? null;
        } catch (error) {
            // response body may be absent in some test stubs
            void log(
                "warn",
                "Failed to parse response body for movedTo:",
                error,
            );
        }
        if (targetCalendarId) {
            setSelectedCalendarId(movedTo?.calendarId ?? targetCalendarId);
            syncRouteSelection();
        }
        await reloadState();
        refreshComposer();
        showToast(
            i18n.translate("gateway.calendar.response_update_success"),
            "success",
        );
        if (movedTo?.calendarId && movedTo?.eventId && openEventPopup) {
            await openEventPopup(movedTo.calendarId, movedTo.eventId);
        }
        return true;
    }

    async function respondToEventSelection(
        calendarId,
        eventId,
        responseOption,
    ) {
        try {
            const eventData = await calendarUi.fetchEvent(calendarId, eventId);
            if (!eventData?.event) {
                showToast(
                    i18n.translate("gateway.calendar.load_event_failed"),
                    "error",
                );
                return false;
            }
            return await handleEventResponse(eventData, responseOption);
        } catch (error) {
            void log(
                "warn",
                "Failed to load event for response handler:",
                error,
            );
            showToast(
                i18n.translate("gateway.calendar.load_event_failed"),
                "error",
            );
            return false;
        }
    }

    return {
        handleEventResponse,
        respondToEventSelection,
    };
}
