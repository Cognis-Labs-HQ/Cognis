import { localizeCategories } from "./categories.js";
import { createDeliveryPoller } from "../../reuse/delivery-poll.js";
import type { BootstrapLog } from "@cognis/core";
import {
    deliveryHeaders,
    respondDeliveryLimit,
} from "../../reuse/delivery-retry.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { readJson } from "../../../api/reuse/read-json.js";
import { isTrustedHttpUrl } from "../../../api/reuse/security-settings.js";
import { isAccessRole, listAccessRoles } from "@cognis/core";
import {
    resolveRouteContext,
    type RouteContext,
} from "../../../api/reuse/route-context.js";
import type { CoreNotificationGateway } from "../gateway.js";
import type {
    NotificationBroadcastDisplayMode,
    NotificationBroadcastRole,
} from "../notification-store.js";

export interface NotificationPreferenceRouteStore {
    getUserNotificationPreferences(
        accountId: string,
    ): Promise<Array<{ category: string; senderId: string }>>;
    saveUserNotificationPreferences(
        accountId: string,
        preferences: Array<{
            category: string;
            senderId: string;
            enabled: boolean;
        }>,
    ): Promise<void>;
    createBroadcast?(input: {
        title: string;
        message: string;
        displayMode: NotificationBroadcastDisplayMode;
        targetRoles: NotificationBroadcastRole[];
        startAt: number | null;
        endAt: number | null;
        requireAcknowledgement: boolean;
        redirectUrl: string | null;
        enabled: boolean;
        createdBy: string;
    }): Promise<unknown>;
    listBroadcasts?(): Promise<unknown[]>;
    deleteBroadcast?(id: string): Promise<void>;
    setBroadcastEnabled?(id: string, enabled: boolean): Promise<void>;
    getActiveBroadcastsForRole?(
        accountId: string,
        role: NotificationBroadcastRole,
    ): Promise<unknown[]>;
    markBroadcastDismissed?(
        accountId: string,
        broadcastId: string,
    ): Promise<void>;
    markBroadcastAcknowledged?(
        accountId: string,
        broadcastId: string,
    ): Promise<void>;
    listBroadcastStates?(broadcastId: string): Promise<unknown[]>;
}

const VALID_BROADCAST_MODES = new Set<NotificationBroadcastDisplayMode>([
    "bar",
    "popup",
]);

function parseTimestampInput(value: unknown): number | null | undefined {
    if (value == null || value === "") return null;
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === "string") {
        const parsedDate = Date.parse(value);
        if (Number.isFinite(parsedDate)) return parsedDate;
    }
    return undefined;
}

function normalizeTargetRoles(
    value: unknown,
): NotificationBroadcastRole[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const normalizedRoles = value.reduce<NotificationBroadcastRole[]>(
        (roleList, roleValue) => {
            const normalizedRole = String(roleValue ?? "").trim();
            if (isAccessRole(normalizedRole)) {
                roleList.push(normalizedRole as NotificationBroadcastRole);
            }
            return roleList;
        },
        [],
    );
    return Array.from(new Set(normalizedRoles));
}

function resolveTrustedOrigin(requestOrigin: string): string {
    return (
        process.env.EXTERNAL_HOST ??
        (process.env.HOST ? `http://${process.env.HOST}` : requestOrigin)
    );
}

function isValidNotificationQueueId(value: string): boolean {
    if (!value || value.length > 128) return false;
    return !/[\s\x00-\x1f\x7f]/.test(value);
}

function validateBroadcastSchedule(
    startAt: number | null | undefined,
    endAt: number | null | undefined,
): string | null {
    if (startAt === undefined || endAt === undefined) {
        return "invalid_broadcast_timestamp";
    }
    const hasStartAt = startAt !== null;
    const hasEndAt = endAt !== null;
    if (hasStartAt !== hasEndAt) {
        return "partial_broadcast_window";
    }
    if (
        startAt !== null &&
        endAt !== null &&
        Number(startAt) >= Number(endAt)
    ) {
        return "invalid_broadcast_window_range";
    }
    return null;
}

function validateBroadcastCreate(input: {
    title: string;
    message: string;
    displayMode: string;
    targetRoles: NotificationBroadcastRole[] | undefined;
    startAt: number | null | undefined;
    endAt: number | null | undefined;
    redirectUrl: string | null;
    trustedBaseUrl: string;
    trustedDomains: string[];
}):
    | { error: { code: string; message: string } }
    | {
          value: {
              targetRoles: NotificationBroadcastRole[];
              startAt: number | null;
              endAt: number | null;
          };
      } {
    if (!input.title) {
        return {
            error: {
                code: "missing_broadcast_title",
                message: "Broadcast title is required",
            },
        };
    }
    if (!input.message) {
        return {
            error: {
                code: "missing_broadcast_message",
                message: "Broadcast message is required",
            },
        };
    }
    if (
        !VALID_BROADCAST_MODES.has(
            input.displayMode as NotificationBroadcastDisplayMode,
        )
    ) {
        return {
            error: {
                code: "invalid_broadcast_display_mode",
                message:
                    "Broadcast displayMode must be either 'bar' or 'popup'",
            },
        };
    }
    if (!input.targetRoles || input.targetRoles.length === 0) {
        return {
            error: {
                code: "missing_broadcast_roles",
                message: "At least one target role is required",
            },
        };
    }

    const scheduleValidationError = validateBroadcastSchedule(
        input.startAt,
        input.endAt,
    );
    if (input.startAt === undefined || input.endAt === undefined) {
        return {
            error: {
                code: "invalid_broadcast_timestamp",
                message: "Broadcast startAt and endAt must be valid timestamps",
            },
        };
    }
    if (scheduleValidationError === "partial_broadcast_window") {
        return {
            error: {
                code: "partial_broadcast_window",
                message: "Broadcast startAt and endAt must both be provided",
            },
        };
    }
    if (scheduleValidationError === "invalid_broadcast_window_range") {
        return {
            error: {
                code: "invalid_broadcast_window_range",
                message: "Broadcast startAt must be earlier than endAt",
            },
        };
    }
    if (
        input.redirectUrl !== null &&
        !isTrustedHttpUrl(input.redirectUrl, {
            baseUrl: input.trustedBaseUrl,
            trustedDomains: input.trustedDomains,
        })
    ) {
        return {
            error: {
                code: "invalid_broadcast_redirect",
                message:
                    "Broadcast redirectUrl must stay on the current origin or trusted domains",
            },
        };
    }
    return {
        value: {
            targetRoles: input.targetRoles,
            startAt: input.startAt,
            endAt: input.endAt,
        },
    };
}

export function createNotificationRoutes(
    gateway: CoreNotificationGateway,
    notificationStore?: NotificationPreferenceRouteStore,
    options?: {
        listRoles?: typeof listAccessRoles;
        getTrustedDomains?: () => Promise<string[]>;
        routeContext?: RouteContext;
        log?: BootstrapLog;
    },
) {
    const ctx = resolveRouteContext(options?.routeContext);
    const log = options?.log;
    const pollDebug = createDeliveryPoller<
        Awaited<ReturnType<CoreNotificationGateway["dispatch"]>>
    >("notify-gateway", "debugSend", log);
    const pollTest = createDeliveryPoller<{ sent: boolean }>(
        "notify-gateway",
        "testSender",
        log,
    );
    return async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        if (url.pathname === "/api/v1/notify/send" && req.method === "POST") {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;

            const body = await readJson(req);
            const category = String(body.category ?? "");
            const recipientUsername = String(body.recipientUsername ?? "");
            const subject = String(body.subject ?? "");
            const notificationBody = String(body.body ?? "");
            const recipientEmail =
                body.recipientEmail != null
                    ? String(body.recipientEmail)
                    : undefined;

            if (
                body.operationId === undefined &&
                (!category ||
                    !recipientUsername ||
                    !subject ||
                    !notificationBody)
            ) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "missing_fields",
                            message:
                                "category, recipientUsername, subject, and body are required",
                        },
                    }),
                );
                return true;
            }

            const result = await pollDebug(
                req,
                res,
                body,
                { accountId: claims.sub },
                () =>
                    gateway.dispatch({
                        interactive: true,
                        category,
                        recipientUsername,
                        recipientEmail,
                        subject,
                        body: notificationBody,
                        metadata: body.metadata as
                            Record<string, unknown> | undefined,
                    }),
            );
            if (!result) return true;
            const retry = Math.max(
                0,
                ...(result.errors ?? []).map(
                    (entry) => entry.retryAfterSeconds ?? 0,
                ),
            );
            res.writeHead(
                retry ? 429 : result.errors?.length ? 502 : 200,
                deliveryHeaders(
                    retry || gateway.getCooldownSeconds(result.dispatched),
                    Boolean(retry),
                ),
            );
            res.end(JSON.stringify({ data: result }));
            return true;
        }

        if (
            url.pathname === "/api/v1/notify/providers" &&
            req.method === "GET"
        ) {
            if (!ctx.requireAuth(req, res, "user")) return true;
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: gateway.listSenders() }));
            return true;
        }

        if (url.pathname === "/api/v1/notify/queue" && req.method === "GET") {
            if (!ctx.requireAuth(req, res, "admin")) return true;
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: gateway.listNotificationQueue() }));
            return true;
        }

        const queueItemMatch = url.pathname.match(
            /^\/api\/v1\/notify\/queue\/([^/]+)$/,
        );
        if (queueItemMatch && req.method === "GET") {
            if (!ctx.requireAuth(req, res, "admin")) return true;
            const notificationId = decodeURIComponent(queueItemMatch[1]);
            if (!isValidNotificationQueueId(notificationId)) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "invalid_notification_id",
                            message: "Notification ID is invalid",
                        },
                    }),
                );
                return true;
            }
            const queueItem = gateway.getNotificationQueueItem(notificationId);
            if (!queueItem) {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_found",
                            message: "Notification queue item not found",
                        },
                    }),
                );
                return true;
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: queueItem }));
            return true;
        }

        if (
            url.pathname === "/api/v1/notify/categories" &&
            req.method === "GET"
        ) {
            const claims = ctx.getAuthClaims(req);
            if (!claims) {
                res.writeHead(401, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "unauthorized",
                            message: "Login required",
                        },
                    }),
                );
                return true;
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: await localizeCategories(
                        gateway.listCategories(),
                        url,
                    ),
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/notify/broadcasts" &&
            req.method === "GET"
        ) {
            if (!ctx.requireAuth(req, res, "admin")) return true;
            if (!notificationStore?.listBroadcasts) {
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify({ data: [] }));
                return true;
            }
            const broadcasts = await notificationStore.listBroadcasts();
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: broadcasts,
                    availableRoles: (options?.listRoles ?? listAccessRoles)(),
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/notify/broadcasts" &&
            req.method === "POST"
        ) {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            if (!notificationStore?.createBroadcast) {
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_supported",
                            message: "Broadcast store unavailable",
                        },
                    }),
                );
                return true;
            }
            const body = await readJson(req);
            const title = String(body.title ?? "").trim();
            const message = String(body.message ?? "").trim();
            // This endpoint existed before the current admin UI rewrite, so we
            // still accept legacy snake_case payload keys from older clients.
            const displayMode = String(
                body.displayMode ?? body.display_mode ?? "",
            ).trim() as NotificationBroadcastDisplayMode;
            const targetRoles = normalizeTargetRoles(body.targetRoles);
            const startAt = parseTimestampInput(body.startAt ?? body.start_at);
            const endAt = parseTimestampInput(body.endAt ?? body.end_at);
            const requireAcknowledgement = Boolean(
                body.requireAcknowledgement ?? body.require_acknowledgement,
            );
            const redirectUrlRaw = String(
                body.redirectUrl ?? body.redirect_url ?? "",
            ).trim();
            const redirectUrl = redirectUrlRaw || null;
            const enabled = body.enabled == null ? true : Boolean(body.enabled);
            const trustedDomains = options?.getTrustedDomains
                ? await options.getTrustedDomains().catch(() => [])
                : [];
            const validation = validateBroadcastCreate({
                title,
                message,
                displayMode,
                targetRoles,
                startAt,
                endAt,
                redirectUrl,
                trustedBaseUrl: resolveTrustedOrigin(url.origin),
                trustedDomains,
            });

            if ("error" in validation) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: validation.error,
                    }),
                );
                return true;
            }

            const createdBroadcast = await notificationStore.createBroadcast({
                title,
                message,
                displayMode,
                ...validation.value,
                requireAcknowledgement,
                redirectUrl,
                enabled,
                createdBy: claims.sub,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: createdBroadcast }));
            return true;
        }

        const deleteBroadcastMatch = url.pathname.match(
            /^\/api\/v1\/notify\/broadcasts\/([a-zA-Z0-9_-]+)$/,
        );
        if (deleteBroadcastMatch && req.method === "DELETE") {
            if (!ctx.requireAuth(req, res, "admin")) return true;
            if (!notificationStore?.deleteBroadcast) {
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_supported",
                            message: "Broadcast store unavailable",
                        },
                    }),
                );
                return true;
            }
            await notificationStore.deleteBroadcast(deleteBroadcastMatch[1]);
            res.writeHead(204);
            res.end();
            return true;
        }

        const setBroadcastEnabledMatch = url.pathname.match(
            /^\/api\/v1\/notify\/broadcasts\/([^/]+)\/(enable|disable)$/,
        );
        if (setBroadcastEnabledMatch && req.method === "POST") {
            if (!ctx.requireAuth(req, res, "admin")) return true;
            if (!notificationStore?.setBroadcastEnabled) {
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_supported",
                            message: "Broadcast store unavailable",
                        },
                    }),
                );
                return true;
            }
            const broadcastId = decodeURIComponent(setBroadcastEnabledMatch[1]);
            const action = setBroadcastEnabledMatch[2];
            await notificationStore.setBroadcastEnabled(
                broadcastId,
                action === "enable",
            );
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: {
                        saved: true,
                        id: broadcastId,
                        enabled: action === "enable",
                    },
                }),
            );
            return true;
        }

        const broadcastStatesMatch = url.pathname.match(
            /^\/api\/v1\/notify\/broadcasts\/([^/]+)\/states$/,
        );
        if (broadcastStatesMatch && req.method === "GET") {
            if (!ctx.requireAuth(req, res, "admin")) return true;
            if (!notificationStore?.listBroadcastStates) {
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify({ data: [] }));
                return true;
            }
            const broadcastStates = await notificationStore.listBroadcastStates(
                decodeURIComponent(broadcastStatesMatch[1]),
            );
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: broadcastStates }));
            return true;
        }

        if (
            url.pathname === "/api/v1/notify/broadcasts/active" &&
            req.method === "GET"
        ) {
            const claims = ctx.getAuthClaims(req);
            if (!claims) {
                res.writeHead(401, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "unauthorized",
                            message: "Login required",
                        },
                    }),
                );
                return true;
            }
            if (!notificationStore?.getActiveBroadcastsForRole) {
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify({ data: [] }));
                return true;
            }
            const activeBroadcasts =
                await notificationStore.getActiveBroadcastsForRole(
                    claims.sub,
                    claims.role as NotificationBroadcastRole,
                );
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: activeBroadcasts }));
            return true;
        }

        const acknowledgeBroadcastMatch = url.pathname.match(
            /^\/api\/v1\/notify\/broadcasts\/([^/]+)\/acknowledge$/,
        );
        if (acknowledgeBroadcastMatch && req.method === "POST") {
            const claims = ctx.getAuthClaims(req);
            if (!claims) {
                res.writeHead(401, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "unauthorized",
                            message: "Login required",
                        },
                    }),
                );
                return true;
            }
            if (!notificationStore?.markBroadcastAcknowledged) {
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify({ data: { saved: true } }));
                return true;
            }
            await notificationStore.markBroadcastAcknowledged(
                claims.sub,
                decodeURIComponent(acknowledgeBroadcastMatch[1]),
            );
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { saved: true } }));
            return true;
        }

        const dismissBroadcastMatch = url.pathname.match(
            /^\/api\/v1\/notify\/broadcasts\/([^/]+)\/dismiss$/,
        );
        if (dismissBroadcastMatch && req.method === "POST") {
            const claims = ctx.getAuthClaims(req);
            if (!claims) {
                res.writeHead(401, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "unauthorized",
                            message: "Login required",
                        },
                    }),
                );
                return true;
            }
            if (!notificationStore?.markBroadcastDismissed) {
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify({ data: { saved: true } }));
                return true;
            }
            await notificationStore.markBroadcastDismissed(
                claims.sub,
                decodeURIComponent(dismissBroadcastMatch[1]),
            );
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { saved: true } }));
            return true;
        }

        const providerConfigMatch = url.pathname.match(
            /^\/api\/v1\/notify\/providers\/([^/]+)\/config$/,
        );
        if (providerConfigMatch) {
            const senderId = decodeURIComponent(providerConfigMatch[1]);

            if (req.method === "GET") {
                if (!ctx.requireAuth(req, res, "admin")) return true;
                const config = gateway.getProviderConfig(senderId);
                if (config === null) {
                    res.writeHead(404, {
                        "content-type": "application/json",
                    });
                    res.end(
                        JSON.stringify({
                            error: {
                                code: "not_found",
                                message: "Provider not found or has no config",
                            },
                        }),
                    );
                    return true;
                }
                res.writeHead(200, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        data: config,
                        envValues:
                            gateway.getProviderEnvironmentValues(senderId) ??
                            {},
                        requiredFields:
                            gateway.getProviderRequiredFields(senderId) ?? [],
                    }),
                );
                return true;
            }

            if (req.method === "PUT") {
                if (!ctx.requireAuth(req, res, "admin")) return true;
                const body = await readJson(req);
                await gateway.saveProviderConfig(
                    senderId,
                    body as Record<string, unknown>,
                );
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify({ data: { saved: true } }));
                return true;
            }

            return false;
        }

        const providerTestMatch = url.pathname.match(
            /^\/api\/v1\/notify\/providers\/([^/]+)\/test$/,
        );
        if (providerTestMatch && req.method === "POST") {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const senderId = decodeURIComponent(providerTestMatch[1]);
            const body = await readJson(req);
            const recipient = String(body.to ?? "");
            const overrideConfig =
                body.config != null &&
                typeof body.config === "object" &&
                !Array.isArray(body.config)
                    ? (body.config as Record<string, unknown>)
                    : undefined;
            if (!gateway.getSenderAdminContract(senderId)?.supportsTest) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_supported",
                            message: "Provider does not support testing",
                        },
                    }),
                );
                return true;
            }
            try {
                const result = await pollTest(
                    req,
                    res,
                    body,
                    { accountId: claims.sub, senderId },
                    async () => {
                        await gateway.testSender(
                            senderId,
                            recipient,
                            overrideConfig,
                        );
                        return { sent: true };
                    },
                );
                if (!result) return true;
            } catch (error) {
                if (respondDeliveryLimit(res, error)) return true;
                throw error;
            }
            res.writeHead(
                200,
                deliveryHeaders(gateway.getCooldownSeconds([senderId])),
            );
            res.end(JSON.stringify({ data: { sent: true } }));
            return true;
        }

        const userPreferencesMatch = url.pathname.match(
            /^\/api\/v1\/notify\/users\/([^/]+)\/notification-prefs$/,
        );
        if (userPreferencesMatch) {
            const username = decodeURIComponent(userPreferencesMatch[1]);

            const claims = ctx.getAuthClaims(req);
            if (!claims) {
                res.writeHead(401, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "unauthorized",
                            message: "Login required",
                        },
                    }),
                );
                return true;
            }
            if (!ctx.canAccessUserData(claims, username)) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: { code: "forbidden", message: "Access denied" },
                    }),
                );
                return true;
            }

            if (req.method === "GET") {
                if (!notificationStore) {
                    res.writeHead(200, {
                        "content-type": "application/json",
                    });
                    res.end(JSON.stringify({ data: [] }));
                    return true;
                }
                const preferences =
                    await notificationStore.getUserNotificationPreferences(
                        username,
                    );
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify({ data: preferences }));
                return true;
            }

            if (req.method === "PUT") {
                if (!notificationStore) {
                    res.writeHead(200, {
                        "content-type": "application/json",
                    });
                    res.end(JSON.stringify({ data: { saved: true } }));
                    return true;
                }
                const preferencesArray = await readJson(req, {
                    shape: "array",
                });
                const filtered = (
                    preferencesArray as Array<{
                        category: string;
                        senderId: string;
                        enabled: boolean;
                    }>
                ).filter(
                    (preference) =>
                        !(
                            gateway.isAlwaysOn(preference.senderId) &&
                            !preference.enabled
                        ),
                );
                await notificationStore.saveUserNotificationPreferences(
                    username,
                    filtered,
                );
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify({ data: { saved: true } }));
                return true;
            }

            return false;
        }

        return false;
    };
}
