function isLocalMidnight(date) {
    return (
        date.getHours() === 0 &&
        date.getMinutes() === 0 &&
        date.getSeconds() === 0 &&
        date.getMilliseconds() === 0
    );
}

function isUtcMidnight(date) {
    return (
        date.getUTCHours() === 0 &&
        date.getUTCMinutes() === 0 &&
        date.getUTCSeconds() === 0 &&
        date.getUTCMilliseconds() === 0
    );
}

function localDateFromUtc(date) {
    const localDate = new Date(0);
    localDate.setFullYear(
        date.getUTCFullYear(),
        date.getUTCMonth(),
        date.getUTCDate(),
    );
    localDate.setHours(0, 0, 0, 0);
    return localDate;
}

export function resolveAllDayRange(startAt, endAt) {
    if (startAt == null || endAt == null) return null;
    const start = new Date(startAt);
    const end = new Date(endAt);
    if (!(start < end)) return null;
    if (isUtcMidnight(start) && isUtcMidnight(end)) {
        return { start: localDateFromUtc(start), end: localDateFromUtc(end) };
    }
    return isLocalMidnight(start) && isLocalMidnight(end)
        ? { start, end }
        : null;
}

export function compareEventsForDisplay(left, right) {
    return (
        Number(Boolean(resolveAllDayRange(right.startAt, right.endAt))) -
            Number(Boolean(resolveAllDayRange(left.startAt, left.endAt))) ||
        new Date(left.startAt) - new Date(right.startAt) ||
        String(left.id).localeCompare(String(right.id))
    );
}
