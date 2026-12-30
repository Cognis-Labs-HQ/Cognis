/**
 * Load Notify-owned markup without parsing or interpolating its data tokens.
 * @param {string[]} names Owned template filenames without extensions.
 * @returns {Promise<Record<string, string>>} Raw markup keyed by template name.
 */
export async function loadAdminTemplates(names) {
    const entries = await Promise.all(
        names.map(async (name) => {
            const response = await fetch(
                `/static/gateways/notify/templates/${name}.html`,
            );
            if (!response.ok)
                throw new Error("notify_admin_template_failed:" + name);
            const markup = await response.text();
            if (!markup.trim())
                throw new Error("notify_admin_template_missing:" + name);
            return [name, markup];
        }),
    );
    return Object.fromEntries(entries);
}

/** Label narrow table cells with the corresponding column heading. */
export function labelBroadcastCells(panel) {
    const headings = panel.querySelectorAll(
        ".notif-broadcast-table > thead th",
    );
    panel.querySelectorAll(".notif-broadcast-row").forEach((row) => {
        Array.from(row.cells).forEach((cell, index) => {
            cell.dataset.label = headings[index].textContent;
        });
    });
}
/** Bind the aggregate checkbox to the mounted role table. */
export function bindRoles(panel, binding) {
    const allUsers = panel.querySelector('[name="broadcastAll"]');
    const roles = Array.from(panel.querySelectorAll('[name="broadcastRoles"]'));
    const count = panel.querySelector(".notif-role-count");
    function syncSelection() {
        const selected = roles.filter((input) => input.checked).length;
        allUsers.disabled = !roles.length;
        allUsers.checked = selected > 0 && selected === roles.length;
        allUsers.indeterminate = selected > 0 && selected < roles.length;
        count.textContent = `${selected} / ${roles.length}`;
    }
    allUsers.addEventListener(
        "change",
        () => {
            roles.forEach((input) => {
                input.checked = allUsers.checked;
            });
            syncSelection();
        },
        { signal: binding.signal },
    );
    roles.forEach((input) =>
        input.addEventListener("change", syncSelection, {
            signal: binding.signal,
        }),
    );
    syncSelection();
    return syncSelection;
}

/** Remove only the disclosure row paired with a broadcast. */
export function removeAcknowledgementDetailRow(broadcastRow) {
    const nextRow = broadcastRow.nextElementSibling;
    if (
        nextRow instanceof HTMLTableRowElement &&
        nextRow.classList.contains("notif-broadcast-ack-row")
    ) {
        nextRow.remove();
    }
}

function resolveUserRole(userRecord) {
    const declaredRole = String(userRecord?.role ?? "").trim();
    if (declaredRole) return declaredRole;
    return "user";
}

export function getTargetedUsersForBroadcast(broadcast, userRows) {
    const targetRoles = Array.isArray(broadcast.targetRoles)
        ? new Set(broadcast.targetRoles.map((role) => String(role)))
        : new Set();
    if (!targetRoles.size) return [];
    return userRows
        .filter((userRecord) => targetRoles.has(resolveUserRole(userRecord)))
        .map((userRecord) => {
            const username = String(userRecord?.username ?? "").trim();
            return {
                accountId: username,
                username,
            };
        })
        .filter((targetUser) => targetUser.accountId.length > 0)
        .sort((leftUser, rightUser) =>
            leftUser.username.localeCompare(rightUser.username),
        );
}
