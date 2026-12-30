/**
 * Profile adapter avatar rendering: authenticated fetch with initials fallback.
 *
 * Provides the single profile-owned mechanism for fetching and rendering
 * profile avatar images exposed through the social gateway UI export. Callers only need to
 * describe the avatar parameters — this module handles the authenticated
 * fetch, in-memory caching, DOM hydration, and automatic reversion to
 * initials when an image is unavailable or fails to load.
 *
 * Public exports:
 *   getInitials(username?) — resolves a visible profile to core SVG markup.
 *   fetchProfileAvatarBlobUrl(avatarKey) — fetches the avatar image via
 *     authenticated API and returns a blob: URL, or null if unavailable.
 *     Results are cached per key for the lifetime of the page.
 *   isProfileAvatarUnavailable(avatarKey) — returns true when a key is
 *     known to be permanently unavailable in this session.
 *   buildProfileAvatarMarkup(params) — generates avatar HTML that shows
 *     a neutral placeholder until the server confirms avatar visibility for a username. Pair with
 *     hydrateProfileAvatars() after inserting the HTML into the DOM.
 *   hydrateProfileAvatars(container) — finds all pending avatar
 *     placeholders inside container and replaces them with loaded <img>
 *     elements.
 *   handleProfileAvatarError(event) — attach to a container's "error"
 *     event (capture phase) to automatically revert a failed avatar <img>
 *     back to an initials SVG.
 *
 * Usage:
 *   import {
 *     buildProfileAvatarMarkup,
 *     hydrateProfileAvatars,
 *     handleProfileAvatarError,
 *   } from '/static/adapters/social/profile/profile-avatar.js';
 *
 *   // In a render function:
 *   container.innerHTML = buildProfileAvatarMarkup({
 *     avatarKey: member.avatarKey,
 *     label: member.displayName,
 *     colorSeed: member.handle,
 *     avatarClass: 'my-avatar',
 *     imageClass: 'my-avatar-img',
 *     fallbackClass: 'my-avatar-initials',
 *     profileHandle: member.handle,
 *     linkClass: 'my-avatar-link',
 *     showAvailability: false,
 *   });
 *   await hydrateProfileAvatars(container);
 *
 *   // Attach once on a shared ancestor to revert broken images to initials:
 *   root.addEventListener('error', handleProfileAvatarError, { capture: true });
 */

import {
    currentUserInitials,
    buildProfileInitialImage,
    getInitialsColor,
} from "/static/reuse/profile-initials.js";
import { apiFetch } from "/static/reuse/api-client.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import { ensurePersistentStylesheet } from "/static/reuse/page-styles.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import {
    availabilityIndicatorMarkup,
    hydrateAvailabilityIndicators,
} from "./availability.js";

const pendingProfiles = new Map();

function sessionIdentity() {
    return [
        localStorage.getItem("cognis_account"),
        localStorage.getItem("cognis_access_token"),
    ];
}

function sameSession([account, token]) {
    const [currentAccount, currentToken] = sessionIdentity();
    return currentAccount === account && currentToken === token;
}

async function visibleAvatar(username) {
    if (typeof username !== "string") return null;
    const handle = username.trim().replace(/^@/, "");
    if (!handle || handle === "." || handle === ".." || /[\/\\]/.test(handle))
        return null;
    const session = sessionIdentity();
    const pending = pendingProfiles.get(handle);
    if (pending && sameSession(pending.session)) return pending.request;
    const request = (async () => {
        try {
            const response = await apiFetch(
                `/api/v1/social/users/${encodeURIComponent(handle)}/avatar`,
                { cache: "no-store" },
            );
            if (!response.ok) return null;
            const { data } = await response.json();
            return sameSession(session) && data?.handle && data?.displayName
                ? data
                : null;
        } catch {
            return null;
        }
    })();
    pendingProfiles.set(handle, { session, request });
    try {
        return await request;
    } finally {
        if (pendingProfiles.get(handle)?.request === request)
            pendingProfiles.delete(handle);
    }
}

export async function getInitials(username) {
    if (username === undefined) return currentUserInitials();
    const profile = await visibleAvatar(username);
    return buildProfileInitialImage({
        label: profile?.displayName || "?",
        colorSeed: profile?.handle,
    });
}

const unavailableAvatarKeys = new Set();
const avatarBlobUrlCache = new Map();
const availabilityStylesReady = ensurePersistentStylesheet(
    "/static/adapters/social/profile/availability.css",
);

/** Waits until the profile avatar and availability styles are ready. */
export async function ensureProfileAvatarStyles() {
    await availabilityStylesReady;
}

/**
 * Builds the authenticated API URL for a stored file by key. Room/chatroom
 * avatar keys are namespaced under "chats" (prefixed with "chatrooms/" by
 * convention); every other avatar key belongs to the "profile" namespace.
 *
 * @param {string} avatarKey
 * @returns {string}
 */
function buildAvatarFileUrl(avatarKey) {
    const namespace = String(avatarKey).startsWith("chatrooms/")
        ? "chats"
        : "profile";
    return `/api/v1/files/${namespace}/${String(avatarKey)
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/")}`;
}

/**
 * Generates an initials SVG, optionally annotated with data attributes for
 * deferred image hydration when an avatarKey and imageClass are supplied.
 *
 * @param {string} label
 * @param {string} colorSeed
 * @param {string} fallbackClass
 * @param {{ avatarKey?: string, imageClass?: string }} [opts]
 * @returns {string}
 */
function buildInitialsHtml(
    label,
    colorSeed,
    fallbackClass,
    { avatarKey = "", imageClass = "" } = {},
) {
    return buildProfileInitialImage({
        label,
        colorSeed,
        className: fallbackClass,
        avatarKey,
        imageClass,
    });
}

/**
 * Replaces a hydration-pending initials placeholder with an actual <img>.
 *
 * @param {Element} placeholder
 * @param {string} blobUrl - Blob URL for the avatar image.
 */
function replaceAvatarPlaceholder(placeholder, blobUrl) {
    const avatarKey = placeholder.dataset.avatarKey;
    const fallbackClass = placeholder.dataset.avatarFallbackClass;
    const label = placeholder.dataset.avatarLabel || "";
    const colorSeed = placeholder.dataset.avatarColorSeed || label;
    const imageClass = placeholder.dataset.avatarImageClass;
    if (!avatarKey || !fallbackClass || !imageClass) return;
    const image = document.createElement("img");
    image.className = imageClass;
    image.src = blobUrl;
    image.alt = "";
    image.dataset.avatarKey = avatarKey;
    image.dataset.avatarLabel = label;
    image.dataset.avatarColorSeed = colorSeed;
    image.dataset.avatarFallbackClass = fallbackClass;
    placeholder.replaceWith(image);
}

/**
 * Fetches a profile avatar image via authenticated API and returns a blob URL.
 * Keys known to be unavailable are skipped immediately. Results are cached
 * per key for the lifetime of the page.
 *
 * @param {string|null|undefined} avatarKey
 * @returns {Promise<string|null>}
 */
export async function fetchProfileAvatarBlobUrl(avatarKey) {
    if (!avatarKey || unavailableAvatarKeys.has(avatarKey)) return null;
    if (avatarBlobUrlCache.has(avatarKey))
        return avatarBlobUrlCache.get(avatarKey);
    const promise = apiFetch(buildAvatarFileUrl(avatarKey))
        .then(async (response) => {
            if (!response.ok) return null;
            return URL.createObjectURL(await response.blob());
        })
        .catch(() => null);
    avatarBlobUrlCache.set(avatarKey, promise);
    return promise;
}

/**
 * Returns true when the given key is known to be permanently unavailable
 * in this session (either never fetched successfully, or image load failed).
 *
 * @param {string|null|undefined} avatarKey
 * @returns {boolean}
 */
export function isProfileAvatarUnavailable(avatarKey) {
    return !avatarKey || unavailableAvatarKeys.has(avatarKey);
}

/**
 * Named profiles start with a neutral placeholder until authorized.
 * For non-profile labels, when avatarKey is present and not yet
 * known to be unavailable, produces an initials SVG with data attributes
 * for deferred image hydration via hydrateProfileAvatars(). When no key is
 * available or the key is known unavailable, produces a plain initials SVG.
 * The result is wrapped in a linked <a> when profileHandle is provided,
 * or a plain <span> otherwise.
 *
 * @param {object} params
 * @param {string|null|undefined} params.avatarKey
 * @param {string} params.label
 * @param {string} params.colorSeed
 * @param {string} params.avatarClass
 * @param {string} params.imageClass
 * @param {string} params.fallbackClass
 * @param {string} [params.accessibleLabel] Full link name, independent of visible initials.
 * @param {string|null} [params.username] Profile to resolve without making the avatar a link.
 * @param {string|null} [params.profileHandle]
 * @param {string} [params.linkClass]
 * @param {boolean} [params.showAvailability=true]
 * @returns {string}
 */
export function buildProfileAvatarMarkup({
    avatarKey,
    label,
    colorSeed,
    avatarClass,
    imageClass,
    fallbackClass,
    accessibleLabel = label,
    profileHandle = null,
    username = profileHandle,
    linkClass = "",
    showAvailability = true,
}) {
    const safeColorSeed = profileHandle || colorSeed || label;
    const rendererAvatarClass = `${avatarClass || ""} profile-capability-avatar`;
    const rendererImageClass = `${imageClass || ""} profile-capability-avatar-image`;
    const rendererFallbackClass = `${fallbackClass || ""} profile-capability-avatar-initials`;
    const canHydrate = avatarKey && !unavailableAvatarKeys.has(avatarKey);
    const avatarContent = username
        ? `<span class="profile-avatar-pending" data-avatar-username="${escapeHtml(username)}" data-avatar-fallback-class="${escapeHtml(rendererFallbackClass)}" data-avatar-image-class="${escapeHtml(rendererImageClass)}">${buildProfileInitialImage({ label: "?" })}</span>`
        : canHydrate
          ? buildInitialsHtml(label, safeColorSeed, rendererFallbackClass, {
                avatarKey,
                imageClass: rendererImageClass,
            })
          : buildInitialsHtml(label, safeColorSeed, rendererFallbackClass);
    const profileLink = profileHandle
        ? `/profile/${encodeURIComponent(
              String(profileHandle).replace(/^@/, ""),
          )}`
        : "";
    if (profileLink) {
        const classes = [
            rendererAvatarClass,
            linkClass,
            showAvailability && "availability-avatar",
        ]
            .filter(Boolean)
            .join(" ");
        return (
            `<a class="${escapeHtml(classes)}"` +
            ` href="${escapeHtml(profileLink)}"` +
            ` aria-label="${escapeHtml(accessibleLabel)}">${avatarContent}` +
            `${showAvailability ? availabilityIndicatorMarkup(profileHandle) : ""}</a>`
        );
    }
    const classes = [
        rendererAvatarClass,
        showAvailability && "availability-avatar",
    ]
        .filter(Boolean)
        .join(" ");
    return `<span class="${escapeHtml(classes)}">${avatarContent}${showAvailability ? availabilityIndicatorMarkup("") : ""}</span>`;
}

/**
 * Finds all hydration-pending avatar placeholders inside container and
 * asynchronously replaces each with a loaded <img>. Placeholders whose
 * key resolves to null are recorded as unavailable and left as initials.
 *
 * @param {Element} container
 * @returns {Promise<void>}
 */
export async function hydrateProfileAvatars(container) {
    await ensureProfileAvatarStyles();
    const session = sessionIdentity();
    await Promise.all(
        Array.from(
            container.querySelectorAll("[data-avatar-username]"),
            async (placeholder) => {
                const {
                    avatarUsername,
                    avatarFallbackClass,
                    avatarImageClass,
                } = placeholder.dataset;
                const profile = await visibleAvatar(avatarUsername);
                if (!placeholder.isConnected || !sameSession(session)) return;
                const template = document.createElement("template");
                template.innerHTML = buildInitialsHtml(
                    profile?.displayName || "?",
                    profile?.handle || "?",
                    avatarFallbackClass,
                    {
                        avatarKey: profile?.avatarKey,
                        imageClass: avatarImageClass,
                    },
                );
                placeholder.replaceWith(template.content.firstElementChild);
            },
        ),
    );
    if (!sameSession(session)) return;
    const placeholders = Array.from(
        container.querySelectorAll(
            "[data-avatar-key][data-avatar-image-class]",
        ),
    );
    await Promise.all(
        placeholders.map(async (placeholder) => {
            const avatarKey = placeholder.dataset?.avatarKey;
            if (!avatarKey || unavailableAvatarKeys.has(avatarKey)) return;
            const blobUrl = await fetchProfileAvatarBlobUrl(avatarKey);
            if (!blobUrl) {
                unavailableAvatarKeys.add(avatarKey);
                return;
            }
            if (!placeholder.isConnected || !sameSession(session)) return;
            replaceAvatarPlaceholder(placeholder, blobUrl);
        }),
    );
    await hydrateAvailabilityIndicators(container);
}

uiCtx.capabilities.contribute("ui:profileAvatarRenderer", {
    buildMarkup: buildProfileAvatarMarkup,
    fetch: fetchProfileAvatarBlobUrl,
    getInitials,
    getInitialsColor,
    handleError: handleProfileAvatarError,
    hydrate: hydrateProfileAvatars,
    isUnavailable: isProfileAvatarUnavailable,
});

/**
 * Handles an "error" event on an avatar <img> by marking its key as
 * unavailable and reverting the element to an initials SVG in place.
 * Attach to a shared ancestor in capture phase:
 *   root.addEventListener('error', handleProfileAvatarError, { capture: true });
 *
 * @param {Event} event
 */
export function handleProfileAvatarError(event) {
    const image = event.target;
    if (!image || image.tagName !== "IMG") return;
    const avatarKey = image.dataset?.avatarKey;
    if (!avatarKey) return;
    unavailableAvatarKeys.add(avatarKey);
    const fallbackClass = image.dataset.avatarFallbackClass;
    if (!fallbackClass) return;
    const label = image.dataset.avatarLabel || "";
    const colorSeed = image.dataset.avatarColorSeed || label;
    const template = document.createElement("template");
    template.innerHTML = buildInitialsHtml(label, colorSeed, fallbackClass);
    const fallback = template.content.firstElementChild;
    if (fallback) image.replaceWith(fallback);
}
