import type {
    ProfileStore,
    AccountProfile,
    AccountRole,
} from "../store-contract.js";
import type { RouteContext } from "../../../../api/reuse/route-context.js";

export function profileResponse(
    profile: AccountProfile,
    followerCount: number | null,
    followingCount: number | null,
    postCount: number | null,
) {
    return {
        accountId: profile.accountId,
        handle: profile.handle,
        displayName: profile.displayName,
        role: profile.role,
        bio: profile.bio,
        location: profile.location,
        website: profile.website,
        avatarKey: profile.avatarKey,
        bannerKey: profile.bannerKey,
        visibility: profile.visibility,
        lifecycleState: profile.lifecycleState,
        followerCount,
        followingCount,
        postCount,
        createdAt: profile.createdAt,
        updatedAt: profile.updatedAt,
    };
}

export function hasAdminProfileBypass(
    role: string | null | undefined,
    ctx: RouteContext,
): boolean {
    return Boolean(role && ctx.hasMinRole(role as AccountRole, "admin"));
}

export function minimalProfileResponse(profile: AccountProfile) {
    return {
        accountId: profile.accountId,
        handle: profile.handle,
        displayName: null,
        role: null,
        bio: null,
        location: null,
        website: null,
        avatarKey: null,
        bannerKey: null,
        visibility: profile.visibility,
        lifecycleState: profile.lifecycleState,
        followerCount: null,
        followingCount: null,
        postCount: null,
        createdAt: null,
        updatedAt: null,
    };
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
