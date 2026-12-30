import { bindListDropzones } from "./dropzones.js";

export function createTransferTables(
    root,
    {
        availableId,
        activeId,
        onChange,
        signal,
        locked = () => false,
        canRemove = () => true,
        rowAttribute = "data-transfer-id",
    },
) {
    const selector = `#${availableId}, #${activeId}`;
    let selection = [];
    let items = [];
    const rowSelector = `tr[${rowAttribute}]`;
    const document = root.ownerDocument;
    const gestures = bindListDropzones({
        root,
        zoneSelector: selector,
        rowSelector,
        handleSelector: ".drag-handle",
        draggingClass: "language-row-dragging",
        signal,
        canDrag: (row) =>
            !locked() || selection.includes(row.getAttribute(rowAttribute)),
        canDrop: (row, zone) => !locked() || zone.id === activeId,
        onDrop: ({ source, zone, row, after }) =>
            move(source.getAttribute(rowAttribute), zone, row, after),
    });

    function move(id, table, targetRow, after = false) {
        if (
            gestures.signal.aborted ||
            !table ||
            !items.some((item) => item.id === id) ||
            (locked() && !selection.includes(id))
        )
            return;
        const before = targetRow?.getAttribute(rowAttribute);
        if (before === id) return;
        const next = selection.filter((value) => value !== id);
        if (table.id === activeId) {
            const index = next.indexOf(before);
            next.splice(index < 0 ? next.length : index + Number(after), 0, id);
        } else if (!canRemove(id) || locked()) return;
        onChange(next);
    }

    function makeRow({ id, label }) {
        const row = document.createElement("tr");
        const selected = selection.includes(id);
        row.setAttribute(rowAttribute, id);
        row.setAttribute("draggable", String(!locked() || selected));
        const cell = document.createElement("td");
        cell.textContent = label;
        const handle = document.createElement("td");
        handle.className = "drag-handle";
        handle.textContent = "⬍";
        row.append(cell, handle);
        if (!locked() && (!selected || canRemove(id))) {
            row.tabIndex = 0;
            row.setAttribute("aria-keyshortcuts", ["Enter", "Space"].join(" "));
            row.addEventListener("keydown", (event) => {
                if (
                    (event.key !== "Enter" && event.key !== " ") ||
                    event.defaultPrevented ||
                    gestures.signal.aborted ||
                    !root.contains(row) ||
                    locked()
                )
                    return;
                event.preventDefault();
                if (event.repeat) return;
                const destination = root.querySelector(
                    "#" + (selected ? availableId : activeId),
                );
                if (!destination) return;
                move(id, destination);
                if (!gestures.signal.aborted)
                    Array.from(destination.querySelectorAll(rowSelector))
                        .find(
                            (entry) => entry.getAttribute(rowAttribute) === id,
                        )
                        ?.focus();
            });
        }
        return row;
    }

    function fill(table, rows) {
        if (rows.length) {
            table.replaceChildren(...rows.map(makeRow));
            return;
        }
        const row = document.createElement("tr");
        row.setAttribute("data-drop-placeholder", "");
        const cell = document.createElement("td");
        cell.setAttribute("colspan", "2");
        cell.className = "language-table-empty-cell";
        cell.textContent = "\u00a0";
        row.append(cell);
        table.replaceChildren(row);
    }

    return function render(catalog, active) {
        gestures.cancel();
        if (gestures.signal.aborted) return;
        const available = root.querySelector("#" + availableId);
        const preferred = root.querySelector("#" + activeId);
        if (!preferred || !available) return;
        items = catalog;
        selection = active;
        available.setAttribute("aria-disabled", String(locked()));
        fill(
            preferred,
            active.map(
                (id) =>
                    items.find((item) => item.id === id) ?? { id, label: id },
            ),
        );
        fill(
            available,
            items.filter((item) => !active.includes(item.id)),
        );
    };
}
