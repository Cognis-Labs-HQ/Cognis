/** Pick an inclusive range. Only dates reported by the server can be endpoints. */
export function createLogCalendar(root, i18n, timeRange) {
    const month = root.querySelector("[data-log-month]");
    const table = root.querySelector("[data-log-days]");
    const summary = root.querySelector("summary");
    const initial = summary.textContent;
    const locale = i18n.locale;
    const label = (date, options) =>
        new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
            date,
        );
    let days = new Set();
    let from = "",
        endDate = "";
    function render() {
        table.replaceChildren();
        if (!month.value) return;
        const first = new Date(month.value + "-01T00:00:00Z");
        const heading = table.insertRow();
        for (let index = 0; index < 7; index++) {
            const cell = document.createElement("th");
            cell.scope = "col";
            cell.textContent = label(Date.UTC(2023, 0, 1 + index), {
                weekday: "short",
            });
            heading.append(cell);
        }
        let row = table.insertRow();
        for (let index = 0; index < first.getUTCDay(); index++)
            row.insertCell();
        for (
            const day = new Date(first);
            day.getUTCMonth() === first.getUTCMonth();
            day.setUTCDate(day.getUTCDate() + 1)
        ) {
            if (row.cells.length === 7) row = table.insertRow();
            const date = day.toISOString().slice(0, 10);
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.date = date;
            button.disabled = !days.has(date);
            button.textContent = String(day.getUTCDate());
            button.setAttribute(
                "aria-label",
                label(day, { dateStyle: "full" }),
            );
            const included =
                !!from && date >= from && date <= (endDate || from);
            button.className = included ? "btn-confirm" : "btn-neutral";
            button.setAttribute("aria-pressed", String(included));
            row.insertCell().append(button);
        }
    }
    function display() {
        summary.textContent = from
            ? [from, endDate]
                  .filter(Boolean)
                  .map((value) =>
                      label(new Date(value), { dateStyle: "medium" }),
                  )
                  .join(" – ")
            : initial;
        render();
    }
    function clear() {
        from = endDate = "";
        display();
    }
    month.addEventListener("change", render);
    timeRange.addEventListener("change", clear);
    root.querySelector("[data-log-clear]").addEventListener("click", clear);
    table.addEventListener("click", (event) => {
        const date = event.target.dataset.date;
        if (!days.has(date)) return;
        if (!from || endDate) {
            from = date;
            endDate = "";
        } else [from, endDate] = [from, date].sort();
        timeRange.value = "all";
        display();
        table
            .querySelector('[data-date="' + date + '"]')
            ?.focus({ preventScroll: true });
    });
    return {
        selection: () => ({ from, to: endDate || from }),
        update(dates) {
            if (
                !dates ||
                (dates.length === days.size &&
                    dates.every((date) => days.has(date)))
            )
                return;
            days = new Set(dates);
            const current = month.value;
            const months = [
                ...new Set(dates.map((date) => date.slice(0, 7))),
            ].reverse();
            month.replaceChildren(
                ...months.map(
                    (value) =>
                        new Option(
                            label(new Date(value + "-01"), {
                                month: "long",
                                year: "numeric",
                            }),
                            value,
                        ),
                ),
            );
            if (months.includes(current)) month.value = current;
            if (!days.has(from) || (endDate && !days.has(endDate))) clear();
            else render();
        },
    };
}
