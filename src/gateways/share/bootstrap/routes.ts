import type { ContentRequirement } from "./load-content.js";
import { isGuestSessionClosed } from "./guest-session-status.js";
import { getFirstStageResult } from "../../../api/reuse/flow-helpers.js";
import type { BootstrapLog } from "../../shared.js";
import {
    normalizeExpiresAt,
    readResourceFilter,
    readSharePassword,
} from "./route-input.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { FlowApi } from "@cognis/core";
import { readJson } from "../../../api/reuse/read-json.js";
import {
    resolveShareGuestId,
    resolveShareGuestSessionId,
} from "../reuse/share-guest.js";
import {
    resolveRouteContext,
    type RouteContext,
} from "../../../api/reuse/route-context.js";
import type { CoreShareGateway } from "../gateway/index.js";
import { buildGatewayAdapterAdminControls } from "../../../api/reuse/adapter-admin-controls.js";

function sendJson(
    res: ServerResponse,
    statusCode: number,
    payload: Record<string, unknown>,
): void {
    res.writeHead(statusCode, { "content-type": "application/json" });
    res.end(JSON.stringify(payload));
}

function sendError(
    res: ServerResponse,
    statusCode: number,
    code: string,
    message: string,
): void {
    sendJson(res, statusCode, { error: { code, message } });
}

function sendDuplicateUserShareError(res: ServerResponse): void {
    sendError(
        res,
        409,
        "duplicate_user_share",
        "This item is already shared with one or more selected users.",
    );
}

export function createShareRoutes(input: {
    emailPurpose?: string;
    gateway: CoreShareGateway;
    routeContext?: RouteContext;
    uiRoot: string;
    flow: FlowApi;
    log?: BootstrapLog;
}): (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<boolean> {
    const routeContext = resolveRouteContext(input.routeContext);

    return async (req, res, url): Promise<boolean> => {
        const adapterAdminBase = "/api/v1/gateways/share/adapters";
        if (req.method === "GET" && url.pathname === adapterAdminBase) {
            if (!routeContext.requireAuth(req, res, "admin")) return true;
            sendJson(res, 200, {
                data: input.gateway.listAdapters().map((adapter) => ({
                    ...adapter,
                    active: input.gateway.isAdapterEnabled(adapter.id),
                    controls: buildGatewayAdapterAdminControls(
                        adapterAdminBase,
                        adapter.id,
                    ),
                })),
            });
            return true;
        }

        const adapterConfigMatch = url.pathname.match(
            /^\/api\/v1\/gateways\/share\/adapters\/([^/]+)\/config$/,
        );
        if (
            adapterConfigMatch &&
            (req.method === "GET" || req.method === "PUT")
        ) {
            if (!routeContext.requireAuth(req, res, "admin")) return true;
            const adapterId = decodeURIComponent(adapterConfigMatch[1]);
            if (!input.gateway.getAdapter(adapterId)) {
                sendError(res, 404, "not_found", "Adapter not found.");
                return true;
            }
            if (req.method === "PUT") await readJson(req);
            sendJson(res, 200, {
                data: req.method === "GET" ? {} : { saved: true },
                ...(req.method === "GET"
                    ? { schema: [], requiredFields: [] }
                    : {}),
            });
            return true;
        }

        const adapterToggleMatch = url.pathname.match(
            /^\/api\/v1\/gateways\/share\/adapters\/([^/]+)\/(enable|disable)$/,
        );
        if (adapterToggleMatch && req.method === "POST") {
            if (!routeContext.requireAuth(req, res, "admin")) return true;
            const adapterId = decodeURIComponent(adapterToggleMatch[1]);
            const adapter = input.gateway.getAdapter(adapterId);
            if (!adapter) {
                sendError(res, 404, "not_found", "Adapter not found.");
                return true;
            }
            if (adapter.locked) {
                sendError(
                    res,
                    403,
                    "locked_adapter",
                    "This adapter is always on and cannot be toggled.",
                );
                return true;
            }
            const enabled = adapterToggleMatch[2] === "enable";
            await input.gateway.setAdapterEnabled(adapterId, enabled);
            sendJson(res, 200, { data: { enabled } });
            return true;
        }

        if (
            req.method === "GET" &&
            (url.pathname === "/shares" || url.pathname.startsWith("/share/"))
        ) {
            const deliveryPage = input.gateway
                .listAdapters()
                .filter((adapter) => input.gateway.isAdapterEnabled(adapter.id))
                .map((adapter) => adapter.deliveryPage)
                .find(
                    (candidate) =>
                        candidate &&
                        new RegExp(candidate.pattern).test(url.pathname),
                );
            if (url.pathname !== "/shares" && !deliveryPage) return false;
            routeContext.setPageSecurityHeaders(res);
            const html = await readFile(
                path.join(
                    input.uiRoot,
                    url.pathname === "/shares"
                        ? "shares.html"
                        : (deliveryPage?.document ?? ""),
                ),
                "utf8",
            );
            res.writeHead(200, {
                "content-type": "text/html; charset=utf-8",
            });
            res.end(html);
            return true;
        }

        if (req.method === "GET" && url.pathname === "/api/v1/share/tokens") {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const filter = readResourceFilter(url);
            const data = await input.gateway.listTokens({
                ownerAccountId: claims.sub,
                ...filter,
            });
            sendJson(res, 200, { data });
            return true;
        }

        if (req.method === "GET" && url.pathname === "/api/v1/share/methods") {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            sendJson(res, 200, {
                data: input.gateway
                    .listAdapters()
                    .filter((adapter) =>
                        input.gateway.isAdapterEnabled(adapter.id),
                    )
                    .map((adapter) => ({
                        id: adapter.id,
                        nameKey: adapter.nameKey,
                        descriptionKey: adapter.descriptionKey,
                        pageModuleUrl: adapter.pageModuleUrl,
                        order: adapter.order,
                    })),
            });
            return true;
        }

        const statusMatch = url.pathname.match(
            /^\/api\/v1\/share\/status\/([^/]+)$/,
        );
        if (req.method === "GET" && statusMatch) {
            const claims =
                routeContext.getAuthClaims(req) ??
                (await routeContext.getCapability<
                    (req: IncomingMessage) => Promise<{
                        sub: string;
                        role: "user";
                        purpose: "share";
                    } | null>
                >("share:getGuestClaims")?.(req));
            if (!claims) {
                sendError(res, 401, "unauthorized", "Authentication required.");
                return true;
            }
            const shareId = decodeURIComponent(statusMatch[1]);
            const record = await input.gateway.getTokenById(shareId);
            if (!record || input.gateway.isTokenExpired(record)) {
                sendError(res, 404, "not_found", "Share no longer exists.");
                return true;
            }
            const guestShareId = resolveShareGuestId(claims);
            const accountId = String(claims.sub ?? "");
            const authorized =
                guestShareId === shareId ||
                record.ownerAccountId === accountId ||
                record.accessControls.recipients.some(
                    (recipient) =>
                        recipient.type === "user" && recipient.id === accountId,
                );
            if (!authorized) {
                sendError(res, 403, "forbidden", "Share access was revoked.");
                return true;
            }
            if (
                guestShareId === shareId &&
                (await isGuestSessionClosed(
                    input.flow,
                    record.resourceType,
                    record.resourceId,
                ))
            ) {
                sendError(
                    res,
                    410,
                    "share_live_session_closed",
                    "Shared session closed.",
                );
                return true;
            }
            sendJson(res, 200, { data: { active: true } });
            return true;
        }

        if (req.method === "GET" && url.pathname === "/api/v1/share/overview") {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const [sent, received] = await Promise.all([
                input.gateway.listTokens({ ownerAccountId: claims.sub }),
                input.gateway.listReceivedTokens(claims.sub),
            ]);
            sendJson(res, 200, { data: { sent, received } });
            return true;
        }

        const accountShareMatch = url.pathname.match(
            /^\/api\/v1\/share\/account\/([^/]+)\/resolve$/,
        );
        if (req.method === "POST" && accountShareMatch) {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const body = (await readJson(req)) as { password?: unknown };
            const result = await input.gateway.resolveAccountShare({
                shareId: decodeURIComponent(accountShareMatch[1]),
                accountId: claims.sub,
                password:
                    typeof body.password === "string" ? body.password : null,
            });
            if (!result.resolved) {
                input.log?.("warn", "Denied account share access.", {
                    component: "share-gateway",
                    operation: "resolve_account_share",
                    shareId: decodeURIComponent(accountShareMatch[1]),
                    accountId: claims.sub,
                    reason: result.reason,
                });
                const status =
                    result.reason === "not_found"
                        ? 404
                        : result.reason === "invalid_password"
                          ? 401
                          : 403;
                sendError(res, status, result.reason, "Share access denied.");
                return true;
            }
            input.log?.("info", "Resolved account share access.", {
                component: "share-gateway",
                operation: "resolve_account_share",
                shareId: decodeURIComponent(accountShareMatch[1]),
                accountId: claims.sub,
            });
            sendJson(res, 200, { data: result });
            return true;
        }

        if (req.method === "POST" && url.pathname === "/api/v1/share/tokens") {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const body = (await readJson(req)) as {
                resourceType?: unknown;
                resourceId?: unknown;
                contentUrl?: unknown;
                supportsReadOnly?: unknown;
                label?: unknown;
                grantedCapabilities?: unknown;
                accessControls?: unknown;
                password?: unknown;
                generatePassword?: unknown;
                expiresAt?: unknown;
                shareMethod?: unknown;
                recipients?: unknown;
            };
            const resourceType = String(body.resourceType ?? "").trim();
            const resourceId = String(body.resourceId ?? "").trim();
            const contentUrl = String(body.contentUrl ?? "").trim();
            if (!resourceType || !resourceId) {
                sendError(
                    res,
                    400,
                    "bad_request",
                    "resourceType and resourceId are required.",
                );
                return true;
            }
            if (contentUrl && !/^\/(?!\/)/.test(contentUrl)) {
                sendError(
                    res,
                    400,
                    "invalid_content_url",
                    "contentUrl must be an internal absolute path.",
                );
                return true;
            }
            const expiresAt = normalizeExpiresAt(body.expiresAt);
            if (expiresAt === null) {
                input.log?.("warn", "Rejected invalid share expiration", {
                    operation: "mint_share_token",
                    ownerAccountId: claims.sub,
                    resourceType,
                    resourceId,
                });
                sendError(
                    res,
                    400,
                    "invalid_expires_at",
                    "Share expiration must be a valid timestamp.",
                );
                return true;
            }
            const requestedAccessControls =
                body.accessControls && typeof body.accessControls === "object"
                    ? (body.accessControls as Record<string, unknown>)
                    : {};
            const shareMethod = String(body.shareMethod ?? "").trim();
            const methodResult = await input.flow.run("prepare-share-method", {
                shareMethod,
                recipients: body.recipients,
                accessControls: requestedAccessControls,
            });
            const prepared = getFirstStageResult<{
                prepared?: boolean;
                reason?: string;
                accessControls?: Record<string, unknown>;
            }>(methodResult.stageResults, "prepare-method");
            if (!prepared?.prepared) {
                sendError(
                    res,
                    400,
                    "invalid_share_method",
                    prepared?.reason ?? "Share method input is invalid.",
                );
                return true;
            }
            const flowResult = await input.flow.run("mint-share-token", {
                claims,
                ownerAccountId: claims.sub,
                resourceType,
                resourceId,
                contentUrl,
                supportsReadOnly: body.supportsReadOnly === true,
                shareMethod,
                label: typeof body.label === "string" ? body.label : "",
                grantedCapabilities: Array.isArray(body.grantedCapabilities)
                    ? body.grantedCapabilities
                    : [],
                accessControls: prepared.accessControls ?? {},
                password:
                    typeof body.password === "string" ? body.password : null,
                generatePassword: body.generatePassword === true,
                expiresAt: expiresAt ?? "",
            });
            const issued = getFirstStageResult<{
                minted?: boolean;
                reason?: string;
                shareRecord?: unknown;
            }>(flowResult.stageResults, "issue-token");
            if (!issued?.minted) {
                if (issued?.reason === "duplicate_user_share") {
                    sendDuplicateUserShareError(res);
                    return true;
                }
                sendError(
                    res,
                    403,
                    "forbidden",
                    "Share token could not be created.",
                );
                return true;
            }
            sendJson(res, 200, { data: issued.shareRecord ?? null });
            return true;
        }

        const updateMatch = url.pathname.match(
            /^\/api\/v1\/share\/tokens\/([^/]+)$/,
        );
        if (req.method === "PATCH" && updateMatch) {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const shareId = decodeURIComponent(updateMatch[1]);
            const body = (await readJson(req)) as {
                label?: unknown;
                grantedCapabilities?: unknown;
                accessControls?: unknown;
                password?: unknown;
                generatePassword?: unknown;
                clearPassword?: unknown;
                expiresAt?: unknown;
            };
            const expiresAt = normalizeExpiresAt(body.expiresAt);
            if (expiresAt === null) {
                input.log?.("warn", "Rejected invalid share expiration", {
                    operation: "update_share_token",
                    ownerAccountId: claims.sub,
                    shareId,
                });
                sendError(
                    res,
                    400,
                    "invalid_expires_at",
                    "Share expiration must be a valid timestamp.",
                );
                return true;
            }
            let flowResult;
            try {
                const changes = {
                    ...(typeof body.label === "string"
                        ? { label: body.label }
                        : {}),
                    ...(Array.isArray(body.grantedCapabilities)
                        ? { grantedCapabilities: body.grantedCapabilities }
                        : {}),
                    ...(body.accessControls &&
                    typeof body.accessControls === "object" &&
                    Object.keys(body.accessControls).length > 0
                        ? { accessControls: body.accessControls }
                        : {}),
                    ...(typeof body.password === "string" &&
                    body.password.trim()
                        ? { password: body.password }
                        : {}),
                    ...(body.generatePassword === true
                        ? { generatePassword: true }
                        : {}),
                    ...(body.clearPassword === true
                        ? { clearPassword: true }
                        : {}),
                    ...(typeof body.expiresAt === "string"
                        ? { expiresAt }
                        : {}),
                };
                flowResult = await input.flow.run("update-share-token", {
                    claims,
                    shareId,
                    changes,
                });
            } catch (error) {
                if (
                    error instanceof Error &&
                    error.message === "duplicate_user_share"
                ) {
                    sendDuplicateUserShareError(res);
                    return true;
                }
                throw error;
            }
            const updateResult = getFirstStageResult<{
                updated?: boolean;
                updatedToken?: unknown;
            }>(flowResult.stageResults, "update-token");
            if (!updateResult?.updated) {
                sendError(res, 404, "not_found", "Share token not found.");
                return true;
            }
            sendJson(res, 200, {
                data: updateResult.updatedToken ?? null,
            });
            return true;
        }

        const deleteMatch = url.pathname.match(
            /^\/api\/v1\/share\/tokens\/([^/]+)$/,
        );
        if (req.method === "DELETE" && deleteMatch) {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const shareId = decodeURIComponent(deleteMatch[1]);
            const existingToken = await input.gateway.getTokenById(shareId);
            if (!existingToken) {
                sendError(res, 404, "not_found", "Share token not found.");
                return true;
            }
            const flowResult = await input.flow.run("revoke-share-token", {
                claims,
                shareId,
                ownerAccountId: existingToken.ownerAccountId,
                resourceType: existingToken.resourceType,
                resourceId: existingToken.resourceId,
                label: existingToken.label,
                recipients: existingToken.accessControls.recipients,
            });
            const deleted = getFirstStageResult<{ revoked?: boolean }>(
                flowResult.stageResults,
                "delete-token",
            );
            if (!deleted?.revoked) {
                sendError(
                    res,
                    403,
                    "forbidden",
                    "Share token could not be revoked.",
                );
                return true;
            }
            sendJson(res, 200, { data: { deleted: true } });
            return true;
        }

        const rejectMatch = url.pathname.match(
            /^\/api\/v1\/share\/tokens\/([^/]+)\/reject$/,
        );
        if (req.method === "POST" && rejectMatch) {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const shareId = decodeURIComponent(rejectMatch[1]);
            const shareRecord = await input.gateway.getTokenById(shareId);
            const flowResult = await input.flow.run("revoke-share-token", {
                claims,
                shareId,
                rejection: true,
                ownerAccountId: shareRecord?.ownerAccountId,
                recipientAccountId: claims.sub,
                label: shareRecord?.label,
                recipients: shareRecord?.accessControls.recipients,
            });
            const rejected = getFirstStageResult<{
                revoked?: boolean;
                rejected?: boolean;
            }>(flowResult.stageResults, "delete-token");
            if (!rejected?.revoked || !rejected.rejected) {
                sendError(
                    res,
                    403,
                    "forbidden",
                    "Share could not be rejected.",
                );
                return true;
            }
            sendJson(res, 200, { data: { rejected: true } });
            return true;
        }

        const emailMatch = url.pathname.match(
            /^\/api\/v1\/share\/tokens\/([^/]+)\/email$/,
        );
        if (req.method === "POST" && emailMatch) {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const shareId = decodeURIComponent(emailMatch[1]);
            const shareRecord = await input.gateway.getTokenById(shareId);
            if (!shareRecord || shareRecord.ownerAccountId !== claims.sub) {
                sendError(res, 404, "not_found", "Share token not found.");
                return true;
            }
            const serializedShare =
                await input.gateway.serializeRecord(shareRecord);
            const body = (await readJson(req)) as { recipients?: unknown };
            const recipients = Array.from(
                new Set(
                    (Array.isArray(body.recipients) ? body.recipients : [])
                        .map((recipient) =>
                            String(recipient ?? "")
                                .trim()
                                .toLowerCase(),
                        )
                        .filter((recipient) =>
                            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient),
                        ),
                ),
            ).slice(0, 20);
            if (recipients.length === 0) {
                sendError(res, 400, "bad_request", "Recipients are required.");
                return true;
            }
            const sendEmail =
                input.gateway.getCapability<
                    (emailInput: {
                        recipientEmail: string;
                        purpose: string;
                        variables: Record<string, string>;
                    }) => Promise<unknown>
                >("notify:sendEmail");
            const { emailPurpose } = input;
            if (!sendEmail || !emailPurpose) {
                sendError(
                    res,
                    503,
                    "unavailable",
                    "Share email is unavailable.",
                );
                return true;
            }
            const shareUrl = String(serializedShare.shareUrl ?? "");
            const metadata =
                serializedShare.metadata &&
                typeof serializedShare.metadata === "object"
                    ? (serializedShare.metadata as Record<string, unknown>)
                    : {};
            const profileStore = input.gateway.getCapability<{
                getProfile?: (accountId: string) => Promise<{
                    displayName?: string | null;
                    handle?: string | null;
                } | null>;
            }>("social:profileStore");
            const senderProfile = await profileStore?.getProfile?.(claims.sub);
            const senderName = String(
                senderProfile?.displayName ??
                    senderProfile?.handle ??
                    claims.sub,
            ).trim();
            const resourceName = String(
                metadata.resourceName ??
                    serializedShare.label ??
                    serializedShare.resourceId ??
                    "shared item",
            ).trim();
            const resourceTypeLabel = String(
                metadata.resourceTypeLabel ??
                    serializedShare.resourceType ??
                    "item",
            ).trim();
            await Promise.all(
                recipients.map(async (recipient) => {
                    await sendEmail({
                        purpose: emailPurpose,
                        recipientEmail: recipient,
                        variables: {
                            url: shareUrl,
                            senderName,
                            resourceName,
                            resourceTypeLabel,
                        },
                    });
                }),
            );
            input.log?.("info", "Share emails dispatched.", {
                component: "share-gateway",
                operation: "send_share_email",
                accountId: claims.sub,
                shareId,
                recipientCount: recipients.length,
            });
            sendJson(res, 200, { data: { sent: recipients.length } });
            return true;
        }

        const resolveMatch = url.pathname.match(
            /^\/api\/v1\/share\/resolve\/([^/]+)$/,
        );
        if ((req.method === "GET" || req.method === "POST") && resolveMatch) {
            const token = decodeURIComponent(resolveMatch[1]);
            const body =
                req.method === "POST"
                    ? ((await readJson(req, { maxBytes: 16_384 })) as {
                          password?: unknown;
                          requirementResponses?: unknown;
                      })
                    : {};
            res.setHeader("cache-control", "no-store");
            const requirementResponses = body.requirementResponses ?? {};
            if (
                typeof requirementResponses !== "object" ||
                Array.isArray(requirementResponses)
            ) {
                sendJson(res, 400, { error: { code: "invalid_request_body" } });
                return true;
            }
            const transportPassword = readSharePassword(req, url);
            const requesterClaims = routeContext.getAuthClaims(req);
            // Share guests resolving another share link (e.g. following a
            // link while already viewing a shared resource) are not "real"
            // requesters for direct-access purposes — only pass through
            // claims that belong to a genuine account session.
            const directAccessClaims =
                requesterClaims && requesterClaims.purpose === "session"
                    ? requesterClaims
                    : null;
            const flowResult = await input.flow.run("resolve-share-token", {
                token,
                password:
                    typeof body.password === "string"
                        ? body.password
                        : transportPassword,
                requesterClaims: directAccessClaims,
                requirementResponses: Object.freeze(requirementResponses),
            });
            const resolved = getFirstStageResult<{
                resolved?: boolean;
                requirements?: ContentRequirement[];
                shareId?: string;
                reason?: string;
                resourceType?: string;
                resourceId?: string;
                ownerAccountId?: string;
                expiresAt?: string;
                payload?: Record<string, unknown>;
                contentUrl?: string;
                directAccess?: boolean;
                grantedCapabilities?: string[];
                accessControls?: Record<string, unknown>;
                readonlyWatermark?: boolean;
                guestAccessToken?: string;
                guestProfile?: Record<string, unknown> | null;
                guestKeyring?: Record<string, unknown> | null;
                page?: Record<string, unknown>;
            }>(flowResult.stageResults, "build-payload");
            if (!resolved?.resolved) {
                const reason = String(resolved?.reason ?? "invalid_token");
                if (
                    reason === "share_requirements_pending" &&
                    resolved?.requirements
                ) {
                    sendJson(res, 409, {
                        error: { code: reason },
                        data: { requirements: resolved.requirements },
                    });
                    return true;
                }
                if (reason === "share_requirements_unavailable") {
                    sendJson(res, 503, { error: { code: reason } });
                    return true;
                }
                sendError(
                    res,
                    reason === "invalid_token"
                        ? 404
                        : reason === "password_required"
                          ? 401
                          : 403,
                    reason,
                    reason === "invalid_token"
                        ? "Share token is invalid or expired."
                        : "Share token could not be resolved.",
                );
                return true;
            }
            const delivered = getFirstStageResult<{
                navigationUrl?: string;
                feedback?: {
                    messageKey?: string;
                    stringsBaseUrl?: string | string[];
                };
            }>(flowResult.stageResults, "deliver-recipient");
            sendJson(res, 200, {
                data: {
                    shareId: resolved.shareId ?? "",
                    resourceType: resolved.resourceType,
                    resourceId: resolved.resourceId,
                    payload: resolved.payload ?? {},
                    contentUrl: resolved.contentUrl ?? "",
                    directAccess: resolved.directAccess === true,
                    grantedCapabilities: resolved.grantedCapabilities ?? [],
                    accessControls: resolved.accessControls ?? {},
                    readonlyWatermark: resolved.readonlyWatermark === true,
                    guestAccessToken:
                        typeof resolved.guestAccessToken === "string"
                            ? resolved.guestAccessToken
                            : "",
                    guestProfile: resolved.guestProfile ?? null,
                    guestKeyring: resolved.guestKeyring ?? null,
                    page: resolved.page ?? {},
                    navigationUrl: delivered?.navigationUrl ?? null,
                    feedback: delivered?.feedback ?? null,
                },
            });
            return true;
        }

        if (
            req.method === "GET" &&
            url.pathname === "/api/v1/share/recipients/users"
        ) {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const query = String(url.searchParams.get("q") ?? "").trim();
            const profileStore = input.gateway.getCapability<{
                searchProfiles?: (
                    query: string,
                    limit?: number,
                    options?: { includeHidden?: boolean },
                ) => Promise<
                    Array<{
                        accountId: string;
                        handle: string;
                        displayName?: string | null;
                        avatarKey?: string | null;
                    }>
                >;
            }>("social:profileStore");
            const profiles =
                query && typeof profileStore?.searchProfiles === "function"
                    ? await profileStore.searchProfiles(query)
                    : [];
            sendJson(res, 200, {
                data: profiles
                    .filter((profile) => profile.accountId !== claims.sub)
                    .map((profile) => ({
                        type: "user",
                        id: profile.accountId,
                        handle: profile.handle,
                        label: profile.displayName ?? profile.handle,
                        avatarKey: profile.avatarKey ?? null,
                    })),
            });
            return true;
        }

        if (
            req.method === "GET" &&
            url.pathname === "/api/v1/share/guest-profile"
        ) {
            const guest = await routeContext.getCapability<
                (req: IncomingMessage) => Promise<{
                    sub: string;
                    role: "user";
                    purpose: "share";
                } | null>
            >("share:getGuestClaims")?.(req);
            const claims = guest ?? routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const guestSessionId = resolveShareGuestSessionId(claims);
            if (!guestSessionId) {
                sendError(
                    res,
                    404,
                    "not_found",
                    "No guest profile is associated with this session.",
                );
                return true;
            }
            const guestProfile =
                await input.gateway.getGuestProfile(guestSessionId);
            if (!guestProfile) {
                sendError(res, 404, "not_found", "Guest profile not found.");
                return true;
            }
            sendJson(res, 200, {
                data: {
                    displayName: guestProfile.displayName,
                    avatarKey: guestProfile.avatarKey,
                },
            });
            return true;
        }

        if (
            req.method === "GET" &&
            url.pathname === "/api/v1/share/approvals/pending"
        ) {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const pending = await input.gateway.listPendingApprovalsForAccount(
                claims.sub,
            );
            sendJson(res, 200, {
                data: pending.map((req) => ({
                    id: req.id,
                    resourceType: req.resourceType,
                    resourceId: req.resourceId,
                    requesterDisplayName: req.requesterDisplayName,
                    action: req.approvalAction,
                    target: req.approvalTarget,
                    createdAt: req.createdAt,
                    expiresAt: req.expiresAt,
                })),
            });
            return true;
        }

        const approvalRespondMatch = url.pathname.match(
            /^\/api\/v1\/share\/approvals\/([^/]+)\/respond$/,
        );
        if (req.method === "POST" && approvalRespondMatch) {
            const claims = routeContext.requireAuth(req, res, "user");
            if (!claims) return true;
            const approvalId = decodeURIComponent(approvalRespondMatch[1]);
            const body = (await readJson(req)) as { decision?: unknown };
            const decision = String(body.decision ?? "").trim();
            if (decision !== "approved" && decision !== "declined") {
                sendError(
                    res,
                    400,
                    "bad_request",
                    "decision must be 'approved' or 'declined'.",
                );
                return true;
            }
            const applied = await input.gateway.respondToApprovalRequest({
                approvalId,
                targetAccountId: claims.sub,
                decision,
            });
            if (!applied) {
                sendError(
                    res,
                    404,
                    "not_found",
                    "Approval request not found, already resolved, or expired.",
                );
                return true;
            }
            sendJson(res, 200, { data: { ok: true } });
            return true;
        }

        return false;
    };
}
