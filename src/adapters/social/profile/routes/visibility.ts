import { registerBootstrapFlow, type Ctx } from "@cognis/core";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { RouteContext } from "../../../../api/reuse/route-context.js";
import type {
    AccountProfile,
    AccountRole,
    ProfileStore,
} from "../store-contract.js";

export function hasAdminProfileBypass(
    role: string | null | undefined,
    ctx: RouteContext,
): boolean {
    return Boolean(role && ctx.hasMinRole(role as AccountRole, "admin"));
}

export async function canDiscoverProfile(
    requesterId: string | null,
    requesterRole: string | null,
    target: AccountProfile,
    ctx: RouteContext,
): Promise<boolean> {
    if (hasAdminProfileBypass(requesterRole, ctx)) return true;
    if (requesterId === target.accountId) return true;
    if (!requesterId) return false;
    return target.visibility !== "hidden";
}

export async function canViewFullProfile(
    requesterId: string | null,
    requesterRole: string | null,
    target: AccountProfile,
    profileStore: ProfileStore,
    ctx: RouteContext,
): Promise<boolean> {
    if (hasAdminProfileBypass(requesterRole, ctx)) return true;
    if (requesterId === target.accountId) return true;
    if (!requesterId || target.visibility === "hidden") return false;
    if (target.visibility === "community") return true;
    const [requesterFollowsTarget, targetFollowsRequester] = await Promise.all([
        profileStore.isFollowing(requesterId, target.accountId),
        profileStore.isFollowing(target.accountId, requesterId),
    ]);
    return requesterFollowsTarget && targetFollowsRequester;
}

async function canReadAvatar(
    viewer: ReturnType<RouteContext["getAuthClaims"]>,
    target: AccountProfile,
    store: ProfileStore,
    ctx: RouteContext,
) {
    if (!viewer)
        return (
            target.visibility === "community" &&
            target.lifecycleState === "active"
        );
    if (
        viewer.sub === target.accountId ||
        hasAdminProfileBypass(viewer.role, ctx)
    )
        return true;
    const [blockedByTarget, blockedByViewer] = await Promise.all([
        store.isBlocked(target.accountId, viewer.sub),
        store.isBlocked(viewer.sub, target.accountId),
    ]);
    if (blockedByTarget || blockedByViewer) return false;
    return canViewFullProfile(viewer.sub, viewer.role, target, store, ctx);
}

export const avatarReadFlow = "social:profile:read-avatar";

export function registerAvatarReadFlow(ctx: Ctx) {
    registerBootstrapFlow(ctx, {
        id: avatarReadFlow,
        stages: ["authenticate", "lookup", "authorize", "project"],
    });
}

/** Expose only avatar fields. A verified Share guest may read community initials without receiving file keys. */
export async function serveProfileAvatar(
    req: IncomingMessage,
    res: ServerResponse,
    url: URL,
    store: ProfileStore,
    ctx: RouteContext,
) {
    const match = url.pathname.match(
        /^\/api\/v1\/social\/users\/([^/]+)\/avatar$/,
    );
    if (!match || req.method !== "GET") return false;
    const handle = decodeURIComponent(match[1]);
    let viewer: ReturnType<RouteContext["getAuthClaims"]> = null;
    let isGuest = false;
    let target: AccountProfile | null = null;
    let allowed = false;
    await ctx.flow.run(
        avatarReadFlow,
        { handle },
        {
            handlers: {
                authenticate: async () => {
                    const guest = ctx.getAuthClaims(req)
                        ? null
                        : await ctx.getCapability<
                              (
                                  request: IncomingMessage,
                              ) => Promise<{ purpose: "share" } | null>
                          >("share:getGuestClaims")?.(req);
                    isGuest = guest?.purpose === "share";
                    if (!isGuest) viewer = ctx.requireAuth(req, res, "user");
                },
                lookup: async () => {
                    if (viewer || isGuest)
                        target = await store.getProfileByHandle(handle);
                },
                authorize: async () => {
                    allowed =
                        !!target &&
                        (await canReadAvatar(viewer, target, store, ctx));
                },
                project: () => {
                    if (!viewer && !isGuest) return;
                    const data =
                        target && allowed
                            ? {
                                  handle: target.handle,
                                  displayName:
                                      target.displayName || target.handle,
                                  avatarKey: isGuest ? null : target.avatarKey,
                              }
                            : null;
                    res.writeHead(200, {
                        "content-type": "application/json",
                        "cache-control": "private, no-store",
                    });
                    res.end(JSON.stringify({ data }));
                },
            },
        },
    );
    return true;
}
