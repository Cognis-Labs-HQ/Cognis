import { createLoginContinuation } from "../login-continuation.js";
import { randomBytes, randomInt } from "node:crypto";
import type { IncomingMessage } from "node:http";
import {
    buildAccessTokenCookie,
    shouldSetSecureCookie,
} from "../../../api/reuse/access-token-http.js";
import type {
    AuthRouteBootstrapRuntime,
    PendingAccountCreationAttempt,
    PendingTfaLoginAttempt,
} from "./index.js";

// 18 random bytes provide ample entropy for short-lived login-attempt IDs.
export const TFA_LOGIN_ATTEMPT_ID_BYTES = 18;
// Pending TFA login attempts expire after 5 minutes to limit replay windows.
const TFA_LOGIN_ATTEMPT_TTL_MS = 5 * 60 * 1000;
export { TFA_LOGIN_ATTEMPT_TTL_MS };
const ACCOUNT_CREATION_ATTEMPT_TTL_MS = 10 * 60 * 1000;
export { ACCOUNT_CREATION_ATTEMPT_TTL_MS };
const ACCOUNT_CREATION_COOKIE = "cognis_account_creation";
export const PASSWORD_RESET_TOKEN_TTL_SECONDS = 15 * 60;
const PASSWORD_RESET_RATE_LIMIT_MS = 60_000;
export { PASSWORD_RESET_RATE_LIMIT_MS };
const PASSWORD_RESET_MIN_RESPONSE_MS = 350;
export { PASSWORD_RESET_MIN_RESPONSE_MS };
const PASSWORD_RESET_RESPONSE_JITTER_MS = 120;
export { PASSWORD_RESET_RESPONSE_JITTER_MS };
const PASSWORD_RESET_LOOKUP_JITTER_MS = 40;
export { PASSWORD_RESET_LOOKUP_JITTER_MS };

export function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitForPasswordResetResponseFloor(
    startedAt: number,
): Promise<void> {
    const jitterMs = randomInt(0, PASSWORD_RESET_RESPONSE_JITTER_MS);
    const targetMs = PASSWORD_RESET_MIN_RESPONSE_MS + jitterMs;
    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs >= targetMs) return;
    await sleep(targetMs - elapsedMs);
}

export function createAuthRouteBootstrapRuntime(): AuthRouteBootstrapRuntime {
    const pendingTfaLoginAttempts = new Map<string, PendingTfaLoginAttempt>();
    const deliveryWaits = new WeakMap<
        PendingTfaLoginAttempt,
        { through: number; remaining: number }
    >();
    const pendingAccountCreationAttempts = new Map<
        string,
        PendingAccountCreationAttempt
    >();

    function pruneExpiredTfaLoginAttempts(now = Date.now()): void {
        for (const [
            loginAttemptId,
            entry,
        ] of pendingTfaLoginAttempts.entries()) {
            if (entry.expiresAt <= now) {
                pendingTfaLoginAttempts.delete(loginAttemptId);
            }
        }
    }

    function pruneExpiredAccountCreationAttempts(now = Date.now()): void {
        for (const [attemptId, entry] of pendingAccountCreationAttempts) {
            if (entry.expiresAt <= now) {
                pendingAccountCreationAttempts.delete(attemptId);
            }
        }
    }

    const loginContinuation = createLoginContinuation(
        (id) => {
            const attempt = pendingTfaLoginAttempts.get(id);
            if (!attempt) return null;
            if (attempt.expiresAt <= Date.now()) {
                pendingTfaLoginAttempts.delete(id);
                return null;
            }
            return attempt;
        },
        (id) => {
            pendingTfaLoginAttempts.delete(id);
        },
    );
    return {
        loginContinuation,
        buildPendingAccountCreationCookie(
            req: IncomingMessage,
            attemptId: string,
        ): string {
            const securePart = shouldSetSecureCookie(req) ? "; Secure" : "";
            return `${ACCOUNT_CREATION_COOKIE}=${encodeURIComponent(attemptId)}; Path=/api/v1/auth; HttpOnly; SameSite=Lax; Max-Age=${ACCOUNT_CREATION_ATTEMPT_TTL_MS / 1000}${securePart}`;
        },
        clearPendingAccountCreationCookie(req: IncomingMessage): string {
            const securePart = shouldSetSecureCookie(req) ? "; Secure" : "";
            return `${ACCOUNT_CREATION_COOKIE}=; Path=/api/v1/auth; HttpOnly; SameSite=Lax; Max-Age=0${securePart}`;
        },
        extractPendingAccountCreationAttemptId(
            req: IncomingMessage,
        ): string | null {
            for (const cookie of String(req.headers.cookie ?? "").split(";")) {
                const [name, ...valueParts] = cookie.trim().split("=");
                if (name !== ACCOUNT_CREATION_COOKIE) continue;
                const attemptId = valueParts.join("=");
                return /^account_creation_[A-Za-z0-9_-]+$/.test(attemptId)
                    ? attemptId
                    : null;
            }
            return null;
        },
        buildAccessTokenCookie(
            req: IncomingMessage,
            rawToken: string,
            ttlSeconds: number | null,
        ): string {
            return buildAccessTokenCookie(
                rawToken,
                ttlSeconds,
                shouldSetSecureCookie(req),
            );
        },
        clearPendingTfaLoginAttempts(): void {
            pendingTfaLoginAttempts.clear();
            loginContinuation.dispose();
        },
        consumePendingTfaLoginAttempt(loginAttemptId: string): boolean {
            pruneExpiredTfaLoginAttempts();
            return pendingTfaLoginAttempts.delete(loginAttemptId);
        },
        clearPendingTfaLoginAttempt(loginAttemptId: string): void {
            pendingTfaLoginAttempts.delete(loginAttemptId);
        },
        clearPendingAccountCreationAttempt(attemptId: string): void {
            pendingAccountCreationAttempts.delete(attemptId);
        },
        createPendingAccountCreationAttempt(
            input: Omit<PendingAccountCreationAttempt, "id" | "expiresAt">,
        ): PendingAccountCreationAttempt {
            pruneExpiredAccountCreationAttempts();
            const pendingAttempt: PendingAccountCreationAttempt = {
                ...input,
                id: `account_creation_${randomBytes(TFA_LOGIN_ATTEMPT_ID_BYTES).toString("base64url")}`,
                expiresAt: Date.now() + ACCOUNT_CREATION_ATTEMPT_TTL_MS,
            };
            pendingAccountCreationAttempts.set(
                pendingAttempt.id,
                pendingAttempt,
            );
            return pendingAttempt;
        },
        createPendingTfaLoginAttempt(
            input: Omit<PendingTfaLoginAttempt, "id" | "expiresAt">,
        ): PendingTfaLoginAttempt {
            pruneExpiredTfaLoginAttempts();
            const pendingAttempt: PendingTfaLoginAttempt = {
                ...input,
                id: `tfa_login_${randomBytes(TFA_LOGIN_ATTEMPT_ID_BYTES).toString("base64url")}`,
                expiresAt: Date.now() + TFA_LOGIN_ATTEMPT_TTL_MS,
            };
            pendingTfaLoginAttempts.set(pendingAttempt.id, pendingAttempt);
            return pendingAttempt;
        },
        // Credit only time actually spent in pending server polls, once per
        // interval. Two default greylisting retries can take ten minutes.
        creditLoginDeliveryWait(id, startedAt, req) {
            const now = Date.now();
            const attempt = pendingTfaLoginAttempts.get(id);
            if (
                !attempt ||
                attempt.expiresAt <= now ||
                !Number.isFinite(startedAt)
            )
                return;
            const wait = deliveryWaits.get(attempt) ?? {
                through: 0,
                remaining: 10 * 60 * 1000,
            };
            const elapsed = Math.max(
                0,
                now - Math.max(startedAt, wait.through),
            );
            const credit = Math.min(elapsed, wait.remaining);
            attempt.expiresAt += credit;
            deliveryWaits.set(attempt, {
                through: now,
                remaining: wait.remaining - credit,
            });
            if (credit > 0 && req)
                return loginContinuation.refreshCookie(req, id);
        },
        getAccessTokenTtlSeconds(): number {
            return 43_200;
        },
        getPendingTfaLoginAttempt(
            loginAttemptId: string,
        ): PendingTfaLoginAttempt | null {
            pruneExpiredTfaLoginAttempts();
            return pendingTfaLoginAttempts.get(loginAttemptId) ?? null;
        },
        getPendingAccountCreationAttempt(
            attemptId: string,
        ): PendingAccountCreationAttempt | null {
            pruneExpiredAccountCreationAttempts();
            return pendingAccountCreationAttempts.get(attemptId) ?? null;
        },
    };
}
