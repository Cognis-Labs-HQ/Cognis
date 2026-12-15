export function createTransferTables(
    root,
    {
        availableId,
        activeId,
        onChange,
        signal,
        locked = () => false,
        canRemove = () => true,
    },
) {
    const selector = `#${availableId}, #${activeId}`;
    let selection = [];
    let items = [];
    let dragging = null;
    let marker = null;

    function clearMarker() {
        marker?.classList.remove("drop-target-before", "drop-target-after");
        marker = null;
    }

    function targetAt(event, pointer = false) {
        const element = pointer
            ? document.elementFromPoint(event.clientX, event.clientY)
            : event.target;
        const table = element?.closest(selector);
        if (
            !table ||
            ![
                root.querySelector("#" + availableId),
                root.querySelector("#" + activeId),
            ].includes(table) ||
            (locked() && table.id !== activeId)
        )
            return null;
        const row = element.closest("tr[data-transfer-id]");
        const rectangle = row?.getBoundingClientRect();
        return {
            table,
            row,
            after:
                rectangle &&
                event.clientY > rectangle.top + rectangle.height / 2,
        };
    }

    function highlight(target) {
        clearMarker();
        if (!target) return;
        marker = target.row ?? target.table.querySelector("tr");
        marker?.classList.add(
            target.after ? "drop-target-after" : "drop-target-before",
        );
    }

    function move(id, target) {
        clearMarker();
        if (
            !target ||
            !items.some((item) => item.id === id) ||
            (locked() && !selection.includes(id))
        )
            return;
        const before = target.row?.getAttribute("data-transfer-id");
        if (before === id) return;
        const next = selection.filter((value) => value !== id);
        if (target.table.id === activeId) {
            const index = next.indexOf(before);
            next.splice(
                index < 0 ? next.length : index + Number(target.after),
                0,
                id,
            );
        } else if (!canRemove(id) || locked()) return;
        onChange(next);
    }

    function makeRow({ id, label }) {
        const row = document.createElement("tr");
        const selected = selection.includes(id);
        row.setAttribute("data-transfer-id", id);
        row.setAttribute("draggable", String(!locked() || selected));
        const cell = document.createElement("td");
        cell.textContent = label;
        const handle = document.createElement("td");
        handle.className = "drag-handle";
        handle.textContent = "⬍";
        row.append(cell, handle);
        if (!locked() && (!selected || canRemove(id))) {
            row.tabIndex = 0;
            row.addEventListener("keydown", (event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                move(id, {
                    table: root.querySelector(
                        "#" + (selected ? availableId : activeId),
                    ),
                });
                Array.from(root.querySelectorAll("tr[data-transfer-id]"))
                    .find(
                        (entry) =>
                            entry.getAttribute("data-transfer-id") === id,
                    )
                    ?.focus();
            });
        }
        handle.addEventListener("pointerdown", (event) => {
            if (event.pointerType === "mouse" || (locked() && !selected))
                return;
            event.preventDefault();
            handle.setPointerCapture(event.pointerId);
            row.classList.add("language-row-dragging");
            function onMove(entry) {
                highlight(targetAt(entry, true));
            }
            function finish(entry) {
                handle.removeEventListener("pointermove", onMove);
                handle.removeEventListener("pointerup", finish);
                handle.removeEventListener("pointercancel", finish);
                row.classList.remove("language-row-dragging");
                clearMarker();
                if (entry.type === "pointerup") move(id, targetAt(entry, true));
            }
            handle.addEventListener("pointermove", onMove);
            handle.addEventListener("pointerup", finish);
            handle.addEventListener("pointercancel", finish);
        });
        return row;
    }

    function fill(table, rows) {
        if (rows.length) {
            table.replaceChildren(...rows.map(makeRow));
            return;
        }
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.setAttribute("colspan", "2");
        cell.className = "language-table-empty-cell";
        cell.textContent = "\u00a0";
        row.append(cell);
        table.replaceChildren(row);
    }

    root.addEventListener(
        "dragstart",
        (event) => {
            const row = event.target.closest("tr[data-transfer-id]");
            if (!row || !targetAt(event)) return;
            dragging = row.getAttribute("data-transfer-id");
            event.dataTransfer?.setData("text/plain", dragging);
        },
        { signal },
    );
    root.addEventListener(
        "dragend",
        () => {
            clearMarker();
            dragging = null;
        },
        { signal },
    );
    root.addEventListener(
        "dragover",
        (event) => {
            if (!dragging) return;
            const target = targetAt(event);
            if (target) event.preventDefault();
            highlight(target);
        },
        { signal },
    );
    root.addEventListener(
        "drop",
        (event) => {
            const target = targetAt(event);
            if (!target || !dragging) return;
            event.preventDefault();
            move(dragging, target);
            dragging = null;
        },
        { signal },
    );

    return function render(catalog, active) {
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
