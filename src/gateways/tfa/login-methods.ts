import {
    assertLiveChallenge,
    type ChallengeLifetimes,
} from "./challenge-lifetimes.js";
import type { TfaChallengeLifetime } from "./contracts/method.js";
import type { BootstrapLog } from "../shared.js";
import type { TfaMethodAdapter } from "./contracts/method.js";
import type { TfaLoginMethod } from "./gateway.js";

export function buildLoginMethodChallengeMetadata(
    challenge: NonNullable<TfaLoginMethod["challenge"]>,
): TfaLoginMethod["challenge"] {
    const metadata: NonNullable<TfaLoginMethod["challenge"]> = {};
    if (challenge.deliveryStatus)
        metadata.deliveryStatus = challenge.deliveryStatus;
    if (challenge.message) {
        metadata.message = challenge.message;
    }
    if (challenge.retryAfterSeconds != null) {
        metadata.retryAfterSeconds = challenge.retryAfterSeconds;
    }
    if (challenge.resendAvailableAt) {
        metadata.resendAvailableAt = challenge.resendAvailableAt;
    }
    if (Number.isInteger(challenge.maxLength) && challenge.maxLength! > 0) {
        metadata.maxLength = challenge.maxLength;
    }
    return Object.keys(metadata).length > 0 ? metadata : undefined;
}

export async function readLoginOnlyMethods(
    adapters: Iterable<TfaMethodAdapter>,
    isEnabled: (id: string) => boolean,
    accountId: string,
    log?: BootstrapLog,
    strict = false,
): Promise<TfaMethodAdapter[]> {
    const methods: TfaMethodAdapter[] = [];
    for (const adapter of adapters) {
        if (!adapter.getLoginState || !isEnabled(adapter.id)) continue;
        try {
            const state = await adapter.getLoginState(accountId);
            if (state && isEnabled(adapter.id)) methods.push(adapter);
        } catch (error) {
            log?.("error", "tfa_login_only_availability_failed", {
                component: "tfa-gateway",
                operation: "readLoginOnlyMethods",
                accountId,
                methodId: adapter.id,
                errorName: error instanceof Error ? error.name : "UnknownError",
            });
            if (strict) throw error;
        }
    }
    return methods;
}

export async function canProceedAfterDeliveryFailure(input: {
    accountId: string;
    methodId: string;
    lifetime: TfaChallengeLifetime;
    lifetimes: ChallengeLifetimes;
    configured: () => Promise<Array<{ methodId: string }>>;
    hasRecovery: () => Promise<boolean>;
    adapters: Iterable<TfaMethodAdapter>;
    isEnabled: (id: string) => boolean;
    log?: BootstrapLog;
}): Promise<boolean> {
    const {
        accountId,
        methodId,
        lifetime,
        lifetimes,
        configured,
        hasRecovery,
        adapters,
        isEnabled,
        log,
    } = input;
    if (!isEnabled(methodId)) return false;
    const guard = lifetimes.guard(accountId, lifetime);
    try {
        const methods = await configured();
        if (
            methods.length !== 1 ||
            methods[0].methodId !== methodId ||
            (await hasRecovery())
        )
            return false;
        if (
            (
                await readLoginOnlyMethods(
                    adapters,
                    isEnabled,
                    accountId,
                    log,
                    true,
                )
            ).length
        )
            return false;
        assertLiveChallenge(guard.lifetime);
        return isEnabled(methodId);
    } catch (error) {
        log?.("error", "tfa_delivery_fallback_availability_failed", {
            component: "tfa-gateway",
            operation: "assessDeliveryFallback",
            accountId,
            methodId,
            errorName: error instanceof Error ? error.name : "UnknownError",
        });
        return false;
    } finally {
        guard.release();
    }
}
