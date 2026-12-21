/**
 * Returns the first value for a flow stage result array or null when absent.
 *
 * @template [Result=unknown]
 * @param {Record<string, unknown[] | undefined> | undefined} stageResults
 * @param {string} stageId
 * @returns {Result | null}
 */
export function getFirstStageResult(stageResults, stageId) {
    const results = stageResults?.[stageId];
    if (!Array.isArray(results)) return null;
    return /** @type {Result | null} */ (results[0] ?? null);
}

/**
 * Returns the first value for a flow stage result array matching a predicate.
 *
 * @param {Record<string, unknown[] | undefined> | undefined} stageResults
 * @param {string} stageId
 * @param {(result: unknown) => boolean} predicate
 * @returns {unknown | null}
 */
export function getFirstMatchingStageResult(stageResults, stageId, predicate) {
    const results = stageResults?.[stageId];
    if (!Array.isArray(results)) return null;
    return results.find((result) => predicate(result)) ?? null;
}
