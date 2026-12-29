/**
 * Link Share adapter-owned popup for listing, creating, and revoking share links.
 *
 * Renders a modal dialog that displays a list of existing share links and a
 * form for generating new ones. All API calls are supplied by the caller via
 * async callback functions so this module stays provider-agnostic. It lives
 * under the Link Share adapter's own UI directory (not a generic
 * `src/ui/reuse` helper) so that disabling the Link Share adapter means this
 * static asset is never served, the dynamic import fails, and no share popup
 * or link-creation logic is ever created in the first place.
 *
 * Public exports:
 *   openShareLinksPopup(options) — opens the popup and returns a Promise that
 *     resolves when the user dismisses it.
 *
 * Usage:
 *   import { openShareLinksPopup } from
 *     '/static/adapters/share/link/ui/share-links-popup/index.js';
 *
 *   await openShareLinksPopup({
 *     title: 'Share Meeting',
 *     labels: {
 *       empty: 'No share links yet.',
 *       untitled: 'Untitled',
 *       copyLink: 'Copy Link',
 *       revoke: 'Revoke',
 *       shareOptions: 'Share:',
 *       mail: 'Mail',
 *       label: 'Label',
 *       labelPlaceholder: 'Enter a label…',
 *       expiryLabel: 'Expires in (hours)',
 *       generateLink: 'Generate Link',
 *       done: 'Done',
 *       createFailed: 'Failed to create link.',
 *       copySuccess: 'Link copied!',
 *       copyFailed: 'Failed to copy link.',
 *       deleteFailed: 'Failed to revoke link.',
 *       statusActive: 'Active',
 *       statusExpired: 'Expired',
 *       expiresAtLabel: 'Expires',
 *       expiredAtLabel: 'Expired',
 *     },
 *     fetchLinks: async () => [{ id, label, shareUrl, status, expiresAt, quickShareActions: [] }],
 *     createLink: async ({ label, expiresInHours }) => ({ shareUrl }),
 *     deleteLink: async ({ shareId }) => {},
 *   });
 *
 * @param {{
 *   title: string,
 *   labels: {
 *     empty: string,
 *     untitled: string,
 *     copyLink: string,
 *     revoke: string,
 *     shareOptions: string,
 *     mail: string,
 *     label: string,
 *     labelPlaceholder: string,
 *     expiryLabel: string,
 *     generateLink: string,
 *     done: string,
 *     createFailed: string,
 *     copySuccess: string,
 *     copyFailed: string,
 *     deleteFailed: string,
 *     deleteConfirmTitle?: string,
 *     deleteConfirmMessage?: string,
 *     confirm?: string,
 *     cancel?: string,
 *     statusActive: string,
 *     statusExpired: string,
 *     expiresAtLabel: string,
 *     expiredAtLabel: string,
 *     users?: string,
 *     userSearchPlaceholder?: string,
 *     removeUser?: string,
 *     readPermission?: string,
 *     writePermission?: string,
 *     methods?: string,
 *     linkMethod?: string,
 *     userMethod?: string,
 *     shareWithUsers?: string,
 *   },
 *   fetchLinks: () => Promise<Array<{
 *     id: string,
 *     label: string,
 *     shareUrl: string,
 *     status?: 'active' | 'expired',
 *     expiresAt?: string,
 *     quickShareActions?: Array<{ id: string, label: string, href: string }>,
 *   }>>,
 *   createLink: (opts: { label: string, expiresInHours: string }) => Promise<{
 *     shareUrl?: string,
 *     quickShareActions?: Array<{ id: string, label: string, href: string }>,
 *   } | null>,
 *   deleteLink: (opts: { shareId: string }) => Promise<void>,
 *   updateLink?: (opts: { shareId: string, accessControls: object }) => Promise<object|null>,
 *   searchUsers?: (query: string) => Promise<Array<{id: string, label: string, handle?: string}>>,
 *   fetchMethods?: () => Promise<Array<{id: string, name: string, pageModuleUrl?: string}>>,
 *   initialEditingShareId?: string,
 * }} options
 * @returns {Promise<void>}
 */
import { uiCtx } from "/static/reuse/ui-ctx.js";
import { buildShareTokenCallbacks } from "/static/gateways/share/ui/reuse/share-api.js";
import { openShareLinksPopup } from "./implementation.js";

export { openLocalizedShareLinksPopup as openShareLinksPopup };

export function openSharePopup({
    resourceType,
    resourceId,
    contentUrl,
    grantedCapabilities = [],
    passwordRequired = false,
    supportsReadOnly = false,
    ...popupOptions
}) {
    return openLocalizedShareLinksPopup({
        ...popupOptions,
        passwordRequired,
        supportsReadOnly,
        defaultGrantedCapabilities: grantedCapabilities,
        ...buildShareTokenCallbacks({
            resourceType,
            resourceId,
            contentUrl,
            grantedCapabilities,
            supportsReadOnly,
        }),
    });
}

async function openLocalizedShareLinksPopup(options) {
    const i18n = await import("/static/reuse/i18n.js").then(({ createI18n }) =>
        createI18n({
            componentStringBaseUrls: [
                "/static/adapters/share/link/languages",
                "/static/gateways/share/languages",
            ],
        }),
    );
    return openShareLinksPopup({
        ...options,
        labels: {
            cancel: i18n.translate("ui.reuse.cancel"),
            empty: i18n.translate("adapter.share.link.popup.empty"),
            statusActive: i18n.translate("adapter.share.link.popup.active"),
            statusExpired: i18n.translate("adapter.share.link.popup.expired"),
            expiresAtLabel: i18n.translate("adapter.share.link.popup.expires"),
            expiredAtLabel: i18n.translate("adapter.share.link.popup.expired"),
            copyLink: i18n.translate("adapter.share.link.popup.copy"),
            revoke: i18n.translate("adapter.share.link.popup.revoke"),
            copySuccess: i18n.translate("adapter.share.link.popup.copied"),
            copyFailed: i18n.translate("adapter.share.link.popup.copy_failed"),
            createFailed: i18n.translate(
                "adapter.share.link.popup.create_failed",
            ),
            deleteFailed: i18n.translate(
                "adapter.share.link.popup.delete_failed",
            ),
            close: options.labels?.done || i18n.translate("ui.reuse.close"),
            linkMethod: i18n.translate("adapter.share.link.name"),
            userMethod: i18n.translate("adapter.share.link.popup.user"),
            methods: i18n.translate("share.shares.popup_options"),
            createdAtLabel: i18n.translate("share.shares.popup_created"),
            createLinkShare: i18n.translate("adapter.share.link.popup.create"),
            updateLinkShare: i18n.translate("share.shares.popup_update"),
            updateUserShare: i18n.translate("share.shares.popup_update"),
            shareWithPrefix: i18n.translate("share.shares.popup_share_with"),
            usersCountLabel: i18n.translate("share.shares.popup_users_count"),
            permission: i18n.translate("share.shares.popup_permission"),
            readPermission: i18n.translate("share.shares.popup_read"),
            writePermission: i18n.translate("share.shares.popup_write"),
            users: i18n.translate("share.shares.popup_users"),
            userSearchPlaceholder: i18n.translate(
                "share.shares.popup_user_search",
            ),
            ...options.labels,
            send:
                options.labels?.send ||
                i18n.translate("adapter.share.link.email.send"),
            emailRecipients:
                options.labels?.emailRecipients ||
                i18n.translate("adapter.share.link.email.recipients"),
            emailRecipientsPlaceholder:
                options.labels?.emailRecipientsPlaceholder ||
                i18n.translate("adapter.share.link.email.placeholder"),
            emailRecipientsRequired:
                options.labels?.emailRecipientsRequired ||
                i18n.translate("adapter.share.link.email.required"),
            emailSent:
                options.labels?.emailSent ||
                i18n.translate("adapter.share.link.email.sent"),
            emailUnknown: i18n.translate("adapter.share.link.email.unknown"),
            emailFailed:
                options.labels?.emailFailed ||
                i18n.translate("adapter.share.link.email.failed"),
        },
    });
}

uiCtx.capabilities.contribute("share:openPopup", openSharePopup);
uiCtx.capabilities.contribute(
    "share:openLinksPopup",
    openLocalizedShareLinksPopup,
);
