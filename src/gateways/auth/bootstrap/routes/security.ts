import {
    readJson,
    requireAuth,
    type CapabilityStore,
} from "../../../shared.js";
import type { GatewayBootstrapContext } from "../../../shared.js";
import type { Ctx } from "@cognis/core";
import type { UserPreferenceStore } from "../../../../api/reuse/preference-store.js";
import {
    AUTH_PASSWORD_POLICY_KEY,
    defaultPasswordPolicy,
    parsePasswordPolicy,
} from "../../password-policy.js";
import type {
    AuthGatewayRouteHandler,
    AuthRouteLogMetadata,
} from "./shared.js";
import {
    LOGIN_SESSION_TIMEOUT_PREFERENCE_KEY,
    resolveLoginSessionTimeoutPreference,
} from "../../session-timeout.js";

export interface SecuritySubsection {
    id: string;
    scriptUrl: string;
    stringsBaseUrl?: string | string[];
}

interface SecuritySettings {
    userValidationMode: string;
    loginSessionTimeoutMinutes: number;
}

interface SecurityRouteDependencies {
    capabilities: CapabilityStore;
    securitySubsections: SecuritySubsection[];
    registrationsEnabled: () => Promise<boolean>;
    readSecuritySettings: () => Promise<SecuritySettings>;
    log?: GatewayBootstrapContext["log"];
}

export function createSecurityRoutes({
    capabilities,
    securitySubsections,
    registrationsEnabled,
    readSecuritySettings,
    log,
}: SecurityRouteDependencies): AuthGatewayRouteHandler {
    function revokeUserSessions(accountId: string): number {
        return (
            capabilities.get<
                (subject: string, reason: "session_timeout_changed") => number
            >("auth:revokeAccessTokensForSubject")?.(
                accountId,
                "session_timeout_changed",
            ) ?? 0
        );
    }

    async function readCurrentTimeoutMinutes(
        preferenceStore: UserPreferenceStore,
        accountId: string,
        maximumMinutes: number,
    ): Promise<number> {
        const stored = await preferenceStore
            .get(accountId, LOGIN_SESSION_TIMEOUT_PREFERENCE_KEY)
            .catch(() => null);
        return resolveLoginSessionTimeoutPreference(stored, maximumMinutes)
            .timeoutMinutes;
    }

    function applyTimeoutToSessions(
        accountId: string,
        currentTimeoutMinutes: number,
        nextTimeoutMinutes: number,
    ): { appliesOnNextLogin: boolean; revokedSessionCount: number } {
        const appliesOnNextLogin = nextTimeoutMinutes > currentTimeoutMinutes;
        return {
            appliesOnNextLogin,
            revokedSessionCount: appliesOnNextLogin
                ? 0
                : revokeUserSessions(accountId),
        };
    }

    return async (
        req,
        res,
        url,
        logMetadata: AuthRouteLogMetadata,
    ): Promise<boolean> => {
        if (
            url.pathname === "/api/v1/auth/security-sections" &&
            req.method === "GET"
        ) {
            if (!requireAuth(req, res, "user")) return true;
            log?.("debug", "Listed auth security sections.", {
                ...logMetadata,
                count: securitySubsections.length,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: securitySubsections }));
            return true;
        }

        if (
            url.pathname === "/api/v1/auth/registration-config" &&
            req.method === "GET"
        ) {
            const enabled = await registrationsEnabled();
            const { userValidationMode } = await readSecuritySettings();
            const validationModes = capabilities.get<{
                list(): Promise<
                    Array<{
                        id: string;
                        requiredFields?: string[];
                        available?: boolean;
                    }>
                >;
            }>("auth:userValidationModes");
            let requiredFields: string[] = [];
            const registrationCtx = capabilities.get<Ctx>("system:ctx");
            let integrations: unknown[] = [];
            try {
                if (validationModes) {
                    const selectedMode = (await validationModes.list()).find(
                        (mode) => mode.id === userValidationMode,
                    );
                    if (!selectedMode || selectedMode.available === false)
                        throw new Error("user_validation_unavailable");
                    requiredFields = selectedMode.requiredFields ?? [];
                }
                const flowResult = registrationCtx?.flow.exists(
                    "constructRegistrationUi",
                )
                    ? await registrationCtx.flow.run(
                          "constructRegistrationUi",
                          { validationMode: userValidationMode },
                      )
                    : null;
                integrations = (
                    flowResult?.stageResults["compose-form"] ?? []
                ).flatMap((result) => {
                    if (!result || typeof result !== "object") return [];
                    const value = result as { integrations?: unknown };
                    return Array.isArray(value.integrations)
                        ? value.integrations
                        : [];
                });
            } catch (error) {
                log?.("error", "registration_ui_composition_failed", {
                    ...logMetadata,
                    operation: "constructRegistrationUi",
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                });
                res.writeHead(503, {
                    "content-type": "application/json",
                    "cache-control": "no-store",
                });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "registration_configuration_unavailable",
                        },
                    }),
                );
                return true;
            }
            log?.("debug", "Read registration config.", {
                ...logMetadata,
                registrationsEnabled: enabled,
                userValidationMode,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: {
                        registrationsEnabled: enabled,
                        userValidationMode,
                        requiredFields,
                        integrations,
                    },
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/auth/password-policy" &&
            req.method === "GET"
        ) {
            const preferenceStore =
                capabilities.get<UserPreferenceStore>("preferences:store");
            let policy = defaultPasswordPolicy();
            if (preferenceStore) {
                const raw = await preferenceStore
                    .get("__system__", AUTH_PASSWORD_POLICY_KEY)
                    .catch(() => null);
                if (raw) {
                    try {
                        policy = parsePasswordPolicy(JSON.parse(raw));
                    } catch {
                        policy = defaultPasswordPolicy();
                    }
                }
            }
            log?.("debug", "Served password policy.", logMetadata);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: policy }));
            return true;
        }

        if (
            url.pathname === "/api/v1/auth/login-session-timeout" &&
            req.method === "GET"
        ) {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const { loginSessionTimeoutMinutes: maximumMinutes } =
                await readSecuritySettings();
            const preferenceStore =
                capabilities.get<UserPreferenceStore>("preferences:store");
            const stored = await preferenceStore
                ?.get(claims.sub, LOGIN_SESSION_TIMEOUT_PREFERENCE_KEY)
                .catch(() => null);
            const { timeoutMinutes, shouldPersist } =
                resolveLoginSessionTimeoutPreference(stored, maximumMinutes);
            if (shouldPersist && typeof preferenceStore?.set === "function") {
                await preferenceStore
                    .set(
                        claims.sub,
                        LOGIN_SESSION_TIMEOUT_PREFERENCE_KEY,
                        String(timeoutMinutes),
                    )
                    .catch(() => undefined);
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: {
                        timeoutMinutes,
                        maximumMinutes,
                        usesDefault: false,
                    },
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/auth/login-session-timeout" &&
            req.method === "PUT"
        ) {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const { loginSessionTimeoutMinutes: maximumMinutes } =
                await readSecuritySettings();
            const body = await readJson(req);
            const preferenceStore =
                capabilities.get<UserPreferenceStore>("preferences:store");
            if (!preferenceStore) {
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "preferences_unavailable",
                            message: "Preference storage is unavailable.",
                        },
                    }),
                );
                return true;
            }
            if (body.useDefault === true) {
                const currentTimeoutMinutes = await readCurrentTimeoutMinutes(
                    preferenceStore,
                    claims.sub,
                    maximumMinutes,
                );
                await preferenceStore.set(
                    claims.sub,
                    LOGIN_SESSION_TIMEOUT_PREFERENCE_KEY,
                    String(maximumMinutes),
                );
                const { appliesOnNextLogin, revokedSessionCount } =
                    applyTimeoutToSessions(
                        claims.sub,
                        currentTimeoutMinutes,
                        maximumMinutes,
                    );
                log?.("info", "Reset login session timeout preference.", {
                    ...logMetadata,
                    accountId: claims.sub,
                    revokedSessionCount,
                });
                res.writeHead(200, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        data: {
                            timeoutMinutes: maximumMinutes,
                            usesDefault: true,
                            appliesOnNextLogin,
                        },
                    }),
                );
                return true;
            }
            const timeoutMinutes = body.timeoutMinutes;
            if (
                maximumMinutes === 0 ||
                typeof timeoutMinutes !== "number" ||
                !Number.isInteger(timeoutMinutes) ||
                Number(timeoutMinutes) < 1 ||
                Number(timeoutMinutes) > maximumMinutes
            ) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "invalid_session_timeout",
                            message: `timeoutMinutes must be an integer from 1 to ${maximumMinutes}.`,
                        },
                    }),
                );
                return true;
            }
            const currentTimeoutMinutes = await readCurrentTimeoutMinutes(
                preferenceStore,
                claims.sub,
                maximumMinutes,
            );
            await preferenceStore.set(
                claims.sub,
                LOGIN_SESSION_TIMEOUT_PREFERENCE_KEY,
                String(timeoutMinutes),
            );
            const { appliesOnNextLogin, revokedSessionCount } =
                applyTimeoutToSessions(
                    claims.sub,
                    currentTimeoutMinutes,
                    timeoutMinutes,
                );
            log?.("info", "Updated login session timeout preference.", {
                ...logMetadata,
                accountId: claims.sub,
                timeoutMinutes,
                revokedSessionCount,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: { timeoutMinutes, appliesOnNextLogin },
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/auth/password-policy" &&
            req.method === "PUT"
        ) {
            const claims = requireAuth(req, res, "admin");
            if (!claims) return true;
            const body = await readJson(req);
            const policy = parsePasswordPolicy(body);
            const preferenceStore =
                capabilities.get<UserPreferenceStore>("preferences:store");
            if (preferenceStore) {
                await preferenceStore.set(
                    "__system__",
                    AUTH_PASSWORD_POLICY_KEY,
                    JSON.stringify(policy),
                );
            }
            log?.("info", "Updated password policy.", {
                ...logMetadata,
                accountId: claims.sub,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { saved: true } }));
            return true;
        }

        return false;
    };
}
