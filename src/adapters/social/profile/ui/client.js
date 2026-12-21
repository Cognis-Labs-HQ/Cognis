import { profileFetch as apiFetch } from "./offline-client.js";

export const profileUiClient = Object.freeze({
    getProfile(handle) {
        return apiFetch(
            `/api/v1/social/users/${encodeURIComponent(handle)}/profile`,
        );
    },
    updateProfile({
        displayName,
        bio,
        location,
        website,
        visibility,
        firstBadge,
        secondBadge,
        thirdBadge,
    }) {
        return apiFetch("/api/v1/social/profile", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                displayName,
                bio,
                location,
                website,
                visibility,
                pinnedBadges:
                    firstBadge === undefined
                        ? undefined
                        : [
                              ...new Set(
                                  [firstBadge, secondBadge, thirdBadge].filter(
                                      Boolean,
                                  ),
                              ),
                          ],
            }),
        });
    },
    getCurrentProfile() {
        return apiFetch("/api/v1/social/profile");
    },
});
