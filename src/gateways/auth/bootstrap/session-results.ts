interface PreparationResult {
    data: Record<string, unknown>;
    stageResults: Record<string, unknown[]>;
}
function record(value: unknown): Record<string, unknown> | undefined {
    return value && typeof value === "object"
        ? (value as Record<string, unknown>)
        : undefined;
}
/** A returned or data-mutating denial must never be erased by a successful gate. */
export function sessionGateResult(
    prepared: PreparationResult,
    key: string,
    allowed: string,
    pending: readonly string[] = [],
): Record<string, unknown> | undefined {
    const isPending = ({ outcome }: Record<string, unknown>) =>
        typeof outcome === "string" && pending.includes(outcome);
    const denies = (value: Record<string, unknown>) =>
        value.outcome !== allowed && !isPending(value);
    const current = record(prepared.data[key]);
    const returned = Object.values(prepared.stageResults)
        .flat()
        .flatMap((entry) => {
            const value = record(record(entry)?.[key]);
            return value ? [value] : [];
        });
    if (current && denies(current)) return current;
    const denial = returned.findLast(denies);
    if (denial) return denial;
    if (current && isPending(current)) return current;
    return returned.findLast(isPending) ?? current ?? returned.at(-1);
}
