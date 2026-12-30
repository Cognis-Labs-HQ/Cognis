import { EVENTS_CATEGORY } from "./search-categories.js";
import { createI18n } from "/static/reuse/i18n.js";
import { registerSearchIndex } from "/static/reuse/search-util/popup.js";
import { formatDateTime } from "/static/reuse/timestamp.js";
import { fetchCalendarState, fetchEvents } from "./calendar-api.js";

async function collectCalendarSearchGroups({ i18n }) {
    const calendarState = await fetchCalendarState();
    const eventResults = await Promise.allSettled(
        calendarState.calendars.map(async (calendar) => ({
            calendar,
            events: await fetchEvents(calendar.id),
        })),
    );
    const items = eventResults
        .filter((result) => result.status === "fulfilled")
        .flatMap((result) => {
            const { calendar, events } = result.value;
            return events.map((event) => {
                const timeLabel = `${formatDateTime(event.startAt)} - ${formatDateTime(event.endAt)}`;
                return {
                    id: `calendar-event:${calendar.id}:${event.id}`,
                    label: event.title,
                    description: [timeLabel, calendar.name]
                        .filter(Boolean)
                        .join(" · "),
                    url: `/calendar?calendarId=${encodeURIComponent(calendar.id)}&eventId=${encodeURIComponent(event.id)}`,
                    resultClass: "event",
                    searchText: [
                        event.title,
                        timeLabel,
                        calendar.name,
                        event.location,
                        event.description,
                        event.startAt,
                        event.endAt,
                    ]
                        .filter(Boolean)
                        .join(" "),
                };
            });
        });
    return items.length
        ? [
              {
                  category: EVENTS_CATEGORY,
                  categoryLabel: i18n.translate("ui.layout.search.events"),
                  items,
              },
          ]
        : [];
}

export async function mountProvider(ctx) {
    const i18n = await createI18n({
        componentStringBaseUrls: ["/static/gateways/calendar/ui/languages"],
    });
    ctx.signal.throwIfAborted();
    const navbar = ctx.capabilities.get("ui:navbarLinks");
    if (!navbar) throw new Error("navbar_links_unavailable");
    const releaseLink = navbar.contribute("calendar", {
        href: "/calendar",
        label: i18n.translate("ui.reuse.calendar"),
        labelKey: "ui.reuse.calendar",
    });
    try {
        const releaseSearch = registerSearchIndex(
            "calendar-events",
            collectCalendarSearchGroups,
        );
        return () => {
            releaseSearch();
            releaseLink();
        };
    } catch (error) {
        releaseLink();
        throw error;
    }
}
