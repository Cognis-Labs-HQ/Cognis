import { createTutorialCompletionRoutes } from "../../tutorials/routes.js";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { BootstrapLog, HealthService } from "@cognis/core";
import { readJson } from "../../reuse/read-json.js";
import type { UserPreferenceStore } from "../../reuse/preference-store.js";
import { resolveLanguages } from "../../reuse/preferred-languages.js";
import {
    resolveRouteContext,
    type RouteContext,
} from "../../reuse/route-context.js";
import {
    defaultSecuritySettings,
    normalizeLoginSessionTimeoutMinutes,
    normalizeTrustedDomains,
    parseSecuritySettings,
    SECURITY_SETTINGS_KEY,
} from "../../reuse/security-settings.js";
import {
    loadReleaseChangelogEntries,
    readReleaseVersion,
} from "../../reuse/release-changelog-feed.js";

async function listLanguages(log?: BootstrapLog) {
    const root = join(process.cwd(), "src", "ui", "languages");
    const entries = await readdir(root, { withFileTypes: true });
    const languages = [];
    for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const manifestPath = join(root, entry.name, "manifest.yml");
        try {
            const raw = await readFile(manifestPath, "utf8");
            const data = Object.fromEntries(
                raw
                    .split(/\r?\n/)
                    .filter(Boolean)
                    .map((line) => {
                        const [key, ...rest] = line.split(":");
                        return [key.trim(), rest.join(":").trim()];
                    }),
            );
            if (data.iso_code && data.name)
                languages.push({ ...data, key: entry.name });
        } catch (error) {
            log?.("warn", "Skipped malformed language manifest.", {
                component: "api-system",
                manifestPath,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }
    return languages;
}

function parseDemoModeFromEnvironment() {
    const raw = process.env.COGNIS_UI_DEMO_MODE;
    return raw === "1" || raw === "true";
}

function serializeSecuritySettings(input: {
    trustedDomains: string[];
    userValidationMode: string;
    requireTeacherManualApproval: boolean;
    enforceTfaForAllUsers: boolean;
    loginSessionTimeoutMinutes: number;
}): string {
    return JSON.stringify({
        trustedDomains: input.trustedDomains,
        userValidationMode: input.userValidationMode,
        requireTeacherManualApproval: input.requireTeacherManualApproval,
        enforceTfaForAllUsers: input.enforceTfaForAllUsers,
        loginSessionTimeoutMinutes: input.loginSessionTimeoutMinutes,
    });
}

export function createSystemRoutes(
    healthService: HealthService,
    preferenceStore?: UserPreferenceStore,
    log?: BootstrapLog,
    routeContext?: RouteContext,
) {
    const ctx = resolveRouteContext(routeContext);
    const tutorialCompletionRoutes = createTutorialCompletionRoutes(ctx);
    const listCapabilities = ctx.getCapability<() => string[]>(
        "system:listCapabilities",
    );
    const validationModes = () =>
        ctx.getCapability<{
            list(): Promise<
                Array<{
                    id: string;
                    labelKey: string;
                    stringsBaseUrl?: string;
                    available: boolean;
                    requiredFields?: string[];
                }>
            >;
            assertSelectable(id: string, previous?: string): Promise<void>;
        }>("auth:userValidationModes");
    const getEnforceTfaForAllUsers = ctx.getCapability<() => Promise<boolean>>(
        "tfa:getEnforceAllUsers",
    );
    const applyTfaEnforcementPolicy = ctx.getCapability<
        (input: { required: boolean }) => Promise<{
            required: boolean;
            previousRequired: boolean;
            revokedSetupPendingCount: number;
        }>
    >("tfa:applyEnforcementPolicy");
    const readTfaPolicy = async (
        mirrored: boolean,
        res: ServerResponse,
    ): Promise<boolean | null> => {
        if (!getEnforceTfaForAllUsers) return mirrored;
        try {
            const required = await getEnforceTfaForAllUsers();
            if (typeof required !== "boolean")
                throw new Error("invalid_tfa_policy");
            return required;
        } catch (error) {
            log?.("error", "Could not read mandatory TFA enforcement policy.", {
                component: "api-system",
                operation: "readEnforcementPolicy",
                errorName: error instanceof Error ? error.name : "UnknownError",
            });
            res.writeHead(503, { "content-type": "application/json" });
            res.end(
                JSON.stringify({ error: { code: "tfa_policy_unavailable" } }),
            );
            return null;
        }
    };
    const licenseMarkdownFile = resolve(
        process.cwd(),
        "src",
        "ui",
        "public",
        "assets",
        "reuse",
        "license.en.md",
    );
    return async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        if (await tutorialCompletionRoutes(req, res, url)) return true;
        const logMetadata = {
            component: "api-system",
            method: req.method ?? "GET",
            path: url.pathname,
        };
        const isHealthRoute =
            (url.pathname === "/api/v1/system/health" ||
                url.pathname === "/api/v1/system/healthcheck") &&
            req.method === "GET";

        if (isHealthRoute) {
            log?.("debug", "Served health status.", logMetadata);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: url.pathname.endsWith("/healthcheck")
                        ? { status: "ok" }
                        : await healthService.status(),
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/system/capabilities" &&
            req.method === "GET"
        ) {
            const claims = ctx.requireAuth(req, res, "owner");
            if (!claims) return true;
            const data = listCapabilities?.() ?? [];
            log?.("debug", "Listed registered capabilities.", {
                ...logMetadata,
                accountId: claims.sub,
                count: data.length,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data }));
            return true;
        }

        if (
            url.pathname === "/api/v1/system/languages" &&
            req.method === "GET"
        ) {
            const languages = await listLanguages(log);
            log?.("debug", "Listed UI languages.", {
                ...logMetadata,
                count: languages.length,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: languages }));
            return true;
        }

        if (
            url.pathname === "/api/v1/system/ui-config" &&
            req.method === "GET"
        ) {
            log?.("debug", "Served UI config.", {
                ...logMetadata,
                demoMode: parseDemoModeFromEnvironment(),
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: { demoMode: parseDemoModeFromEnvironment() },
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/system/release-changelog" &&
            req.method === "GET"
        ) {
            const claims = ctx.requireAuth(req, res, "user");
            if (!claims) return true;
            const languages = resolveLanguages(url);
            const [releaseVersion, entries] = await Promise.all([
                readReleaseVersion(),
                loadReleaseChangelogEntries(languages),
            ]);
            log?.("debug", "Served release changelog feed.", {
                ...logMetadata,
                accountId: claims.sub,
                releaseVersion,
                entryCount: entries.length,
                langs: languages,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { releaseVersion, entries } }));
            return true;
        }

        if (
            url.pathname === "/api/v1/system/security" &&
            req.method === "GET"
        ) {
            const claims = ctx.requireAuth(req, res, "user");
            if (!claims) return true;
            const raw = preferenceStore
                ? await preferenceStore.get("__system__", SECURITY_SETTINGS_KEY)
                : null;
            const data = parseSecuritySettings(raw);
            const enforceTfaForAllUsers = await readTfaPolicy(
                data?.enforceTfaForAllUsers === true,
                res,
            );
            if (enforceTfaForAllUsers === null) return true;
            if (!data && raw) {
                log?.("warn", "Failed to parse persisted security settings.", {
                    ...logMetadata,
                    accountId: claims.sub,
                });
            }
            log?.("debug", "Read security settings.", {
                ...logMetadata,
                accountId: claims.sub,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: {
                        ...(data ?? defaultSecuritySettings()),
                        enforceTfaForAllUsers,
                        userValidationModes:
                            (await validationModes()?.list()) ?? [],
                    },
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/system/security" &&
            req.method === "PUT"
        ) {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const body = await readJson(req);
            const trustedDomains = normalizeTrustedDomains(body.trustedDomains);
            const previous =
                parseSecuritySettings(
                    (await preferenceStore?.get(
                        "__system__",
                        SECURITY_SETTINGS_KEY,
                    )) ?? null,
                ) ?? defaultSecuritySettings();
            const userValidationMode =
                body.userValidationMode ?? previous.userValidationMode;
            if (
                typeof userValidationMode !== "string" ||
                !/^[a-z][a-zA-Z0-9:._-]{0,149}$/.test(userValidationMode)
            )
                throw new Error("invalid_user_validation_mode");
            if (userValidationMode !== previous.userValidationMode) {
                const registry = validationModes();
                try {
                    if (!registry)
                        throw new Error("user_validation_unavailable");
                    await registry.assertSelectable(
                        userValidationMode,
                        previous.userValidationMode,
                    );
                } catch (error) {
                    if (
                        !(error instanceof Error) ||
                        error.message !== "user_validation_unavailable"
                    )
                        throw error;
                    res.writeHead(400, {
                        "content-type": "application/json",
                    });
                    res.end(
                        JSON.stringify({
                            error: {
                                code: "user_validation_unavailable",
                                field: "userValidationMode",
                                messageKey:
                                    "ui.app.admin.security.validation_unavailable",
                            },
                        }),
                    );
                    return true;
                }
            }
            const requireTeacherManualApproval =
                body.requireTeacherManualApproval === false ? false : true;
            if (
                body.enforceTfaForAllUsers !== undefined &&
                typeof body.enforceTfaForAllUsers !== "boolean"
            ) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({ error: { code: "invalid_tfa_policy" } }),
                );
                return true;
            }
            const enforceTfaForAllUsers =
                body.enforceTfaForAllUsers === undefined
                    ? await readTfaPolicy(previous.enforceTfaForAllUsers, res)
                    : body.enforceTfaForAllUsers === true;
            if (enforceTfaForAllUsers === null) return true;
            if (
                body.loginSessionTimeoutMinutes !== undefined &&
                (!Number.isInteger(body.loginSessionTimeoutMinutes) ||
                    Number(body.loginSessionTimeoutMinutes) < 0)
            ) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "invalid_session_timeout",
                            message:
                                "loginSessionTimeoutMinutes must be a non-negative integer.",
                        },
                    }),
                );
                return true;
            }
            const loginSessionTimeoutMinutes =
                body.loginSessionTimeoutMinutes === undefined
                    ? defaultSecuritySettings().loginSessionTimeoutMinutes
                    : normalizeLoginSessionTimeoutMinutes(
                          body.loginSessionTimeoutMinutes,
                      );
            if (body.enforceTfaForAllUsers !== undefined) {
                try {
                    if (!applyTfaEnforcementPolicy)
                        throw new Error("tfa_policy_unavailable");
                    await applyTfaEnforcementPolicy({
                        required: enforceTfaForAllUsers,
                    });
                } catch (error) {
                    log?.(
                        "error",
                        "Failed to apply mandatory TFA enforcement policy.",
                        {
                            ...logMetadata,
                            operation: "applyEnforcementPolicy",
                            errorName:
                                error instanceof Error
                                    ? error.name
                                    : "UnknownError",
                        },
                    );
                    res.writeHead(503, { "content-type": "application/json" });
                    res.end(
                        JSON.stringify({
                            error: { code: "tfa_policy_unavailable" },
                        }),
                    );
                    return true;
                }
            }
            if (preferenceStore) {
                await preferenceStore.set(
                    "__system__",
                    SECURITY_SETTINGS_KEY,
                    serializeSecuritySettings({
                        trustedDomains,
                        userValidationMode,
                        requireTeacherManualApproval,
                        enforceTfaForAllUsers,
                        loginSessionTimeoutMinutes,
                    }),
                );
            }
            log?.("info", "Updated security settings.", {
                ...logMetadata,
                accountId: claims.sub,
                trustedDomainCount: trustedDomains.length,
                userValidationMode,
                requireTeacherManualApproval,
                enforceTfaForAllUsers,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { saved: true } }));
            return true;
        }

        if (url.pathname === "/api/v1/system/license" && req.method === "GET") {
            let markdown = "";
            try {
                markdown = await readFile(licenseMarkdownFile, "utf8");
            } catch {
                log?.("warn", "License file was not found.", logMetadata);
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_found",
                            message: "License file not found.",
                        },
                    }),
                );
                return true;
            }
            log?.("debug", "Served license markdown.", logMetadata);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { markdown } }));
            return true;
        }

        return false;
    };
}
