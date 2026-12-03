import { randomInt } from "node:crypto";

export const DEFAULT_VERIFICATION_CODE_LENGTH = 6;
export const MIN_VERIFICATION_CODE_LENGTH = 4;
export const MAX_VERIFICATION_CODE_LENGTH = 10;

export function clampVerificationCodeLength(input: unknown): number {
    if (typeof input !== "number" && typeof input !== "string") {
        return DEFAULT_VERIFICATION_CODE_LENGTH;
    }
    const parsed = Number.parseInt(String(input), 10);
    if (!Number.isFinite(parsed)) {
        return DEFAULT_VERIFICATION_CODE_LENGTH;
    }
    return Math.max(
        MIN_VERIFICATION_CODE_LENGTH,
        Math.min(MAX_VERIFICATION_CODE_LENGTH, parsed),
    );
}

/** Generate a uniform numeric code, optionally excluding the current live code. */
export function generateNumericVerificationCode(
    codeLength: number,
    previousCode?: string,
): string {
    const length = clampVerificationCodeLength(codeLength);
    const upperBound = 10 ** length;
    const excluded =
        previousCode?.length === length && /^\d+$/.test(previousCode)
            ? Number(previousCode)
            : upperBound;
    const sample = randomInt(upperBound - Number(excluded !== upperBound));
    return String(sample < excluded ? sample : sample + 1).padStart(
        length,
        "0",
    );
}
