import type { CtxState } from "./state.js";

export function listFlows(state: CtxState): string[] {
    return [...state.flows]
        .filter(([, registration]) => registration.active)
        .map(([id]) => id)
        .sort((leftEntry, rightEntry) => leftEntry.localeCompare(rightEntry));
}
