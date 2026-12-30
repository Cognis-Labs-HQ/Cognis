import type { ServerResponse } from "node:http";
import { jsonError } from "./json-responses.js";

/** Missing means all matching records. Null means a bad request was sent. */
export function readResultLimit(
    url: URL,
    res: ServerResponse,
): number | undefined | null {
    const values = url.searchParams.getAll("limit");
    if (!values.length) return undefined;
    const value = Number(values[0]);
    if (
        values.length === 1 &&
        /^\d+$/.test(values[0]) &&
        Number.isSafeInteger(value) &&
        value > 0
    )
        return value;
    jsonError(
        res,
        400,
        "bad_request",
        "The limit parameter must be a positive integer.",
    );
    return null;
}
