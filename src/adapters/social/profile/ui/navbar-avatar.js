import { apiFetch } from "/static/reuse/api-client.js";
import { isOffline } from "/static/reuse/offline-state.js";
import { fetchProfileAvatarBlobUrl } from "./profile-avatar.js";
import { canLoadOwnProfile } from "./session-policy.js";

export function createNavbarAvatarProvider(ctx) {
    const log = (...args) => ctx.capabilities.get("ui:log")?.(...args);
    return async () => {
        let profile;
        if (!canLoadOwnProfile(ctx)) return { profileAvailable: false };
        try {
            const pingResponse = isOffline()
                ? { ok: true }
                : await apiFetch("/api/v1/social/profile/ping");
            if (!pingResponse.ok) return { profileAvailable: false };
        } catch (error) {
            log("error", "profile_avatar_load_failed", {
                component: "social-profile",
                operation: "probeNavbarProfile",
                errorName: error?.name,
            });
            return { profileAvailable: false };
        }

        if (!canLoadOwnProfile(ctx)) return { profileAvailable: false };
        try {
            const res = await apiFetch("/api/v1/social/profile");
            if (!res.ok) return { profile, profileAvailable: true };
            const payload = await res.json();
            profile = {
                displayName: payload?.data?.displayName,
                handle: payload?.data?.handle,
            };
            const avatarKey = payload?.data?.avatarKey;
            if (!avatarKey) return { profile, profileAvailable: true };

            const avatarBlobUrl = await fetchProfileAvatarBlobUrl(avatarKey);
            if (avatarBlobUrl)
                return { profile, profileAvailable: true, avatarBlobUrl };
            return { profile, profileAvailable: true };
        } catch (error) {
            log("error", "profile_avatar_load_failed", {
                component: "social-profile",
                operation: "loadNavbarProfile",
                errorName: error?.name,
            });
            return { profile, profileAvailable: true };
        }
    };
}
