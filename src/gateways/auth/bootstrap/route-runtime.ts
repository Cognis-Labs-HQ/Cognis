import { PendingLoginLifetimes } from "../pending-login-lifetimes.js";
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
    const loginLifetimes = new PendingLoginLifetimes();
    function clearLoginAttempt(id: string): boolean {
        loginLifetimes.cancel(id);
        return pendingTfaLoginAttempts.delete(id);
    }
    const deliveryWaits = new WeakMap<
        PendingTfaLoginAttempt,
        { active: number; through: number; remaining: number; credited: number }
    >();
    const pendingAccountCreationAttempts = new Map<
        string,
        PendingAccountCreationAttempt
    >();

    // Apply elapsed time before every expiry check, including pruning triggered
    // by another request. Overlapping polls spend the same ten-minute budget.
    function isExpired(attempt: PendingTfaLoginAttempt, now: number) {
        const wait = deliveryWaits.get(attempt);
        if (wait?.active && now > wait.through) {
            const credit = Math.min(now - wait.through, wait.remaining);
            wait.credited += credit;
            wait.remaining -= credit;
            wait.through = now;
        }
        return attempt.expiresAt <= now;
    }

    function pruneExpiredTfaLoginAttempts(now = Date.now()): void {
        for (const [
            loginAttemptId,
            entry,
        ] of pendingTfaLoginAttempts.entries()) {
            if (isExpired(entry, now)) {
                clearLoginAttempt(loginAttemptId);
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
            if (isExpired(attempt, Date.now())) {
                clearLoginAttempt(id);
                return null;
            }
            return attempt;
        },
        (id) => {
            clearLoginAttempt(id);
        },
    );
    return {
        loginContinuation,
        getPendingLoginLifetime(id) {
            pruneExpiredTfaLoginAttempts();
            return loginLifetimes.get(id);
        },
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
            for (const id of pendingTfaLoginAttempts.keys())
                clearLoginAttempt(id);
            loginContinuation.dispose();
        },
        consumePendingTfaLoginAttempt(loginAttemptId: string): boolean {
            pruneExpiredTfaLoginAttempts();
            return clearLoginAttempt(loginAttemptId);
        },
        clearPendingTfaLoginAttempt(loginAttemptId: string): void {
            clearLoginAttempt(loginAttemptId);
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
            const initialExpiry = Date.now() + TFA_LOGIN_ATTEMPT_TTL_MS;
            const pendingAttempt: PendingTfaLoginAttempt = {
                ...input,
                id: `tfa_login_${randomBytes(TFA_LOGIN_ATTEMPT_ID_BYTES).toString("base64url")}`,
                get expiresAt() {
                    return (
                        initialExpiry +
                        (deliveryWaits.get(pendingAttempt)?.credited ?? 0)
                    );
                },
            };
            Object.freeze(pendingAttempt);
            pendingTfaLoginAttempts.set(pendingAttempt.id, pendingAttempt);
            loginLifetimes.create(
                pendingAttempt.id,
                pendingAttempt.accountId,
                () => {
                    isExpired(pendingAttempt, Date.now());
                    return pendingAttempt.expiresAt;
                },
                () => clearLoginAttempt(pendingAttempt.id),
            );
            return pendingAttempt;
        },
        creditLoginDeliveryWait(id, req) {
            const now = Date.now();
            const attempt = pendingTfaLoginAttempts.get(id);
            if (!attempt || isExpired(attempt, now)) return;
            const wait = deliveryWaits.get(attempt) ?? {
                active: 0,
                through: now,
                remaining: 10 * 60 * 1000,
                credited: 0,
            };
            if (!wait.remaining) return;
            if (!wait.active) wait.through = now;
            wait.active++;
            deliveryWaits.set(attempt, wait);
            const originalExpiry = attempt.expiresAt;
            let finished = false;
            return () => {
                if (finished) return;
                finished = true;
                const expired = isExpired(attempt, Date.now());
                wait.active--;
                if (
                    expired ||
                    pendingTfaLoginAttempts.get(id) !== attempt ||
                    attempt.expiresAt === originalExpiry
                )
                    return;
                return loginContinuation.refreshCookie(req, id);
            };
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
