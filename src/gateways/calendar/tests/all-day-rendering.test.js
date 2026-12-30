import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
    findChromium,
    launchChromium,
} from "../../../ui/tests/integration/chromium.js";
import { serveBrowserFixture } from "../../../ui/tests/integration/fixture-server.js";
import { resolveAllDayRange } from "../ui/calendar-event-dates.js";

const startAt = "2026-10-31T00:00:00.000Z";
const endAt = "2026-11-03T00:00:00.000Z";

test("all-day storage projects exclusive date boundaries across timezones and DST", () => {
    const previousTimezone = process.env.TZ;
    try {
        for (const timezone of ["UTC", "America/Los_Angeles", "Asia/Tokyo"]) {
            process.env.TZ = timezone;
            const { start, end } = resolveAllDayRange(startAt, endAt);
            assert.deepEqual(
                [start.getMonth(), start.getDate(), start.getHours()],
                [9, 31, 0],
                timezone,
            );
            assert.deepEqual(
                [end.getMonth(), end.getDate(), end.getHours()],
                [10, 3, 0],
                timezone,
            );
            assert.equal(
                resolveAllDayRange(
                    "2026-11-01T18:00:00Z",
                    "2026-11-02T00:00:00Z",
                ),
                null,
            );
        }
        process.env.TZ = "America/Los_Angeles";
        const legacyStart = new Date(2026, 10, 1);
        const legacyEnd = new Date(2026, 10, 2);
        assert.deepEqual(resolveAllDayRange(legacyStart, legacyEnd), {
            start: legacyStart,
            end: legacyEnd,
        });
        assert.equal((legacyEnd - legacyStart) / 3600000, 25);
    } finally {
        if (previousTimezone === undefined) delete process.env.TZ;
        else process.env.TZ = previousTimezone;
    }
});

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "all-day events render on their intended dates and remain reachable in every Calendar view",
    { skip: !chromium && "Requires COGNIS_BROWSER_TESTS=1 and Chromium" },
    async (context) => {
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("./fixtures/responsive/", import.meta.url)),
            {
                staticRoots: {
                    "/static/gateways/calendar/": fileURLToPath(
                        new URL("../", import.meta.url),
                    ),
                },
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(chromium);
        context.after(() => browser.close());
        await browser.command("Emulation.setTimezoneOverride", {
            timezoneId: "America/Los_Angeles",
        });
        await browser.resize(1400, 900);
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("window.fixtureReady === true");
        await browser.evaluate(`(async () => {
            const { renderCalendarView } = await import("/static/gateways/calendar/ui/calendar-ui-helpers.js");
            const singleDay = { startAt: "2026-11-01T00:00:00Z", endAt: "2026-11-02T00:00:00Z" };
            const events = [
                { id: "span", title: "Across the month boundary", startAt: "${startAt}", endAt: "${endAt}" },
                { id: "single", title: "All-day appointment", ...singleDay },
                { id: "overflow", title: "Open this title from overflow", ...singleDay },
                { id: "stack", title: "Stacked event", ...singleDay },
                { id: "timed", title: "Timed appointment", startAt: "2026-11-01T18:00:00Z", endAt: "2026-11-01T19:00:00Z" },
            ].map(event => ({ ...event, calendarId: "fixture", status: "busy" }));
            const { bindViewInteractions } = await import("/static/gateways/calendar/ui/app/bind-view-interactions.js");
            const { mountCalendarEventPreviews } = await import("/static/gateways/calendar/ui/calendar-event-preview.js");
            localStorage.setItem("cognis_timezone", "Pacific/Honolulu");
            window.fixture.lifetime.abort();
            const host = document.createElement("main");
            host.className = "calendar-view-canvas";
            document.body.replaceChildren(host);
            window.previewLifetime = new AbortController();
            mountCalendarEventPreviews(host, {
                getEvents: () => events,
                i18n: window.fixture.i18n,
                signal: window.previewLifetime.signal,
            });
            bindViewInteractions({
                root: host,
                handlePendingResponseClick: () => false,
                setSelectedCalendarId: () => {},
                openEventPopup: (_calendarId, eventId) => { window.openedCalendarEvent = eventId; },
            });
            window.renderAllDayTest = (view, day, compact = false) => {
                const parts = day.split("-").map(Number);
                host.innerHTML = renderCalendarView(events, view, new Date(parts[0],parts[1]-1,parts[2]), window.fixture.i18n, null, { compact });
            };
        })()`);

        assert.deepEqual(
            await browser.evaluate(`(async () => {
                const { renderReadOnlyEventPopupBody } = await import("/static/gateways/calendar/ui/app/popup-manager-read-only-render.js");
                const calendarUi = await import("/static/gateways/calendar/ui/calendar-ui-helpers.js");
                const { escapeHtml } = await import("/static/reuse/escape-html.js");
                const body = document.createElement("template");
                body.innerHTML = renderReadOnlyEventPopupBody({
                    eventData: {
                        event: { startAt: "${startAt}", endAt: "${endAt}", status: "busy" },
                        calendar: { name: "Test Calendar" },
                    },
                    i18n: window.fixture.i18n,
                    escapeHtml,
                    calendarUi,
                });
                const dates = [...body.content.querySelectorAll("dd")].slice(1, 3);
                const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });
                return dates.map((date, index) => date.textContent === formatter.format(
                    index === 0 ? new Date(2026, 9, 31) : new Date(2026, 10, 2)
                ));
            })()`),
            [true, true],
        );

        const render = (view, day, compact = false) =>
            browser.evaluate(
                `window.renderAllDayTest(${JSON.stringify(view)}, ${JSON.stringify(day)}, ${compact})`,
            );
        const count = (selector) =>
            browser.evaluate(
                `document.querySelectorAll(${JSON.stringify(selector)}).length`,
            );
        const spanButton = '[data-calendar-event="span"]';
        const singleButton = '[data-calendar-event="single"]';
        const timedButton = '[data-calendar-event="timed"]';

        await render("week", "2026-10-31");
        assert.equal(
            await count(`.calendar-week-all-day-cell ${spanButton}`),
            1,
        );
        assert.equal(await count(singleButton), 0);
        await render("week", "2026-11-01");
        assert.equal(
            await count(`.calendar-week-all-day-cell ${spanButton}`),
            2,
        );
        assert.equal(
            await count(`.calendar-week-timed-grid ${timedButton}`),
            1,
        );
        assert.equal(
            await count(
                ".calendar-week-timed-grid .calendar-slot-event--all-day",
            ),
            0,
        );
        assert.equal(
            await count(
                ".calendar-week-all-day-grid .calendar-slot-event-time",
            ),
            0,
        );

        const layout = await browser.evaluate(`(() => {
            const headers = [...document.querySelectorAll(".calendar-week-day-header")];
            const cells = [...document.querySelectorAll(".calendar-week-all-day-cell")];
            const aligned = cells.every((cell, index) => Math.abs(cell.getBoundingClientRect().left - headers[index].getBoundingClientRect().left) < 1);
            const first = document.querySelector('[data-calendar-event="span"]');
            const title = first.querySelector("strong");
            const aboveGrid = first.closest(".calendar-week-all-day-grid").getBoundingClientRect().bottom <= document.querySelector(".calendar-week-timed-grid").getBoundingClientRect().top;
            return { aligned, aboveGrid, readable: title.clientWidth > 0 && title.clientHeight > 0 };
        })()`);
        assert.deepEqual(layout, {
            aligned: true,
            aboveGrid: true,
            readable: true,
        });
        assert.equal(
            await browser.evaluate(
                `Boolean(document.querySelector(${JSON.stringify(singleButton)}).checkVisibility())`,
            ),
            false,
        );
        await browser.evaluate(
            'document.querySelector(".calendar-week-all-day-cell summary").click()',
        );
        assert.equal(
            await browser.evaluate(
                `document.querySelector(${JSON.stringify(singleButton)}).checkVisibility()`,
            ),
            true,
        );
        await browser.evaluate(
            `document.querySelector(${JSON.stringify(singleButton)}).focus()`,
        );
        assert.equal(
            await browser.evaluate(
                "document.activeElement.dataset.calendarEvent",
            ),
            "single",
        );

        await browser.evaluate("document.activeElement.click()");
        assert.equal(
            await browser.evaluate("window.openedCalendarEvent"),
            "single",
        );

        await render("day", "2026-11-01");
        assert.equal(
            await count(`.calendar-day-all-day-row ${singleButton}`),
            1,
        );
        assert.equal(await count(`.calendar-day-timed-grid ${timedButton}`), 1);
        assert.equal(
            await count(".calendar-day-all-day-row .calendar-slot-event-time"),
            0,
        );
        await render("day", "2026-11-03");
        assert.equal(await count(spanButton), 0);

        await render("month", "2026-10-31");
        assert.equal(
            await count(
                `.calendar-month-day:not(.calendar-month-day--outside) ${spanButton}`,
            ),
            1,
        );
        await render("month", "2026-11-01");
        assert.equal(
            await count(
                `.calendar-month-day:not(.calendar-month-day--outside) ${spanButton}`,
            ),
            2,
        );
        assert.equal(
            await count(
                `.calendar-month-day ${singleButton} .calendar-slot-event-time`,
            ),
            1,
        );
        assert.equal(await count(".calendar-month-day details"), 1);
        await render("year", "2026-11-01");
        assert.equal(
            await browser.evaluate(
                `new Set([...document.querySelectorAll(".calendar-year-day-dot--all-day")].map(day => day.dataset.dayDotDate)).size`,
            ),
            3,
        );

        const yearWeekNumbersFit = () =>
            browser.evaluate(`(() => {
                const december = document.querySelectorAll(".calendar-year-month")[11];
                const labels = [...december.querySelectorAll(".calendar-year-mini-week-jump")];
                return labels.length >= 4 && labels.every(button => {
                    const range = document.createRange();
                    range.selectNodeContents(button);
                    return range.getClientRects().length === 1 &&
                        button.scrollWidth <= button.clientWidth + 1;
                });
            })()`);
        assert.equal(await yearWeekNumbersFit(), true);

        const datePosition = await browser.evaluate(`(() => {
            const date = new Date(2026, 10, 1).toISOString();
            const trigger = [...document.querySelectorAll("[data-day-dot-date]")].find(button => button.dataset.dayDotDate === date);
            trigger.scrollIntoView({ block: "center" });
            const bounds = trigger.getBoundingClientRect();
            return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
        })()`);
        await browser.command("Input.dispatchMouseEvent", {
            type: "mouseMoved",
            ...datePosition,
        });
        await browser.waitFor(
            'Boolean(document.querySelector(".calendar-event-preview:not([hidden])"))',
        );
        assert.equal(await count(".calendar-event-preview li"), 5);
        assert.equal(
            await browser.evaluate(`document.querySelector(".calendar-event-preview strong").textContent ===
                new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(2026, 10, 1))`),
            true,
        );
        assert.equal(
            await browser.evaluate(
                `document.querySelector(".calendar-event-preview").innerText.includes("Open this title from overflow")`,
            ),
            true,
        );
        assert.equal(await count(".calendar-year-day-dot--all-day[title]"), 0);
        await browser.evaluate(
            `document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`,
        );
        assert.equal(await count(".calendar-event-preview:not([hidden])"), 0);

        await browser.resize(390, 844);
        await render("year", "2026-11-01");
        assert.equal(await yearWeekNumbersFit(), true);
        await browser.evaluate(`(() => {
            const date = new Date(2026, 10, 1).toISOString();
            const trigger = [...document.querySelectorAll("[data-day-dot-date]")].find(button => button.dataset.dayDotDate === date);
            trigger.focus();
        })()`);
        assert.equal(
            await count(".calendar-event-preview:not([hidden]) li"),
            5,
        );
        assert.equal(
            await browser.evaluate(`(() => {
            const bounds = document.querySelector(".calendar-event-preview").getBoundingClientRect();
            return bounds.left >= 0 && bounds.right <= innerWidth;
        })()`),
            true,
        );
        await browser.evaluate("window.previewLifetime.abort()");
        assert.equal(await count(".calendar-event-preview"), 0);
        for (const view of ["day", "week", "month"]) {
            await render(view, "2026-11-01", true);
            assert.equal(
                await count(`.calendar-agenda ${singleButton}`),
                1,
                view,
            );
            assert.equal(
                await count(`.calendar-agenda ${timedButton}`),
                1,
                view,
            );
            assert.equal(await count(".calendar-agenda details"), 0, view);
            assert.equal(
                await browser.evaluate(
                    `document.querySelector(${JSON.stringify(singleButton)}).innerText.includes(window.fixture.i18n.translate("gateway.calendar.all_day"))`,
                ),
                true,
                view,
            );
            assert.equal(
                await browser.evaluate(
                    "document.documentElement.scrollWidth <= innerWidth",
                ),
                true,
                view,
            );
        }

        await browser.command("Page.navigate", {
            url: `${server.url}/?shared`,
        });
        await browser.waitFor("window.fixtureReady === true");
        await browser.evaluate(`(() => {
            const dateInput = document.querySelector("[data-calendar-date]");
            dateInput.value = "2026-06-15";
            dateInput.dispatchEvent(new Event("change", { bubbles: true }));
        })()`);
        await browser.waitFor(
            `Boolean(document.querySelector('[data-calendar-event="fixture-all-day"]'))`,
        );
        await browser.evaluate(
            `document.querySelector('[data-calendar-event="fixture-all-day"]').click()`,
        );
        await browser.waitFor(
            `Boolean(document.querySelector("#shared-calendar-event-form [name=startAt]"))`,
        );
        assert.deepEqual(
            await browser.evaluate(
                `Array.from(document.querySelectorAll("#shared-calendar-event-form input[type=date]"), input => [input.name, input.value, input.disabled])`,
            ),
            [
                ["startAt", "2026-06-14", true],
                ["endAt", "2026-06-16", true],
            ],
        );
    },
);
