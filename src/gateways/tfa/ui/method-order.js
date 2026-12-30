export function resolveTfaDropTarget(targetNode, clientY) {
    const targetTable = targetNode?.closest(
        "#available-tfa-methods, #preferred-tfa-methods",
    );
    const targetRow = targetNode?.closest("[data-tfa-method-row]");
    const targetIsAfter = Boolean(
        targetRow &&
        clientY >
            targetRow.getBoundingClientRect().top +
                targetRow.getBoundingClientRect().height / 2,
    );
    return { targetTable, targetRow, targetIsAfter };
}

export function insertPreferredMethodId({
    preferredMethodIds,
    methodId,
    targetRow,
    targetIsAfter,
}) {
    const nextPreferredMethodIds = preferredMethodIds.filter(
        (entry) => entry !== methodId,
    );
    if (!targetRow) {
        nextPreferredMethodIds.push(methodId);
        return nextPreferredMethodIds;
    }
    const targetMethodId = targetRow.getAttribute("data-tfa-method-row");
    const targetIndex = nextPreferredMethodIds.indexOf(targetMethodId);
    if (targetIndex < 0) {
        nextPreferredMethodIds.push(methodId);
        return nextPreferredMethodIds;
    }
    nextPreferredMethodIds.splice(
        targetIsAfter ? targetIndex + 1 : targetIndex,
        0,
        methodId,
    );
    return nextPreferredMethodIds;
}
