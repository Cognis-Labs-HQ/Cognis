import { bindCapability } from "/static/reuse/capabilities.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import { openPopup } from "/static/reuse/popup.js";
import { openSearchPopup } from "/static/reuse/search-util/popup.js";
import { showToast } from "/static/reuse/toast.js";
import { messagesFetch as apiFetch } from "./offline-client.js";

const log = bindCapability("ui:log");

export function createRoomSharing({ i18n, signal, isRoomOpen, refreshRoom }) {
    let closeSearchPopup = null;
    let sharingRoom = false;

    function open(room) {
        if (sharingRoom || closeSearchPopup || !isRoomOpen(String(room.id)))
            return;
        const closeSearch = openSearchPopup({
            endpoint: "/api/v1/social/messages/users/lookup",
            category: "user",
            typeFilter: "user",
            showOptions: false,
            ariaLabel: i18n.t("module.social.messages.share.room"),
            placeholder: i18n.t("module.social.messages.share.room.search"),
            noResultsText: i18n.t("ui.layout.search.no_results"),
            onClose: () => {
                if (closeSearchPopup === closeSearch) {
                    closeSearchPopup = null;
                }
            },
            onSelect: (result) => {
                closeSearch();
                return shareRoomWithAccount(room, result?.handle);
            },
        });
        closeSearchPopup = closeSearch;
    }

    async function shareRoomWithAccount(room, handle) {
        const roomId = String(room.id);
        const roomIsOpen = () => isRoomOpen(roomId);
        if (!handle || sharingRoom || !roomIsOpen()) return;
        if (
            room.members?.some(
                (member) => member.handle === handle && !member.archived,
            )
        ) {
            showToast(i18n.t("module.social.messages.share.room.member"), {
                variant: "info",
            });
            return;
        }
        sharingRoom = true;
        try {
            const choice = await openPopup({
                title: i18n.t("module.social.messages.share.room"),
                body: `<p>${escapeHtml(i18n.t("module.social.messages.share.room.confirm").replace("{handle}", () => handle))}</p>`,
                actions: [
                    {
                        id: "share",
                        label: i18n.t("module.social.messages.share.room"),
                        variant: "confirm",
                    },
                    {
                        id: "cancel",
                        label: i18n.t("ui.reuse.cancel"),
                        variant: "cancel",
                    },
                ],
                signal,
            });
            if (choice !== "share" || !roomIsOpen()) return;
            const response = await apiFetch(
                `/api/v1/social/messages/rooms/${encodeURIComponent(roomId)}/members`,
                { method: "POST", body: JSON.stringify({ handle }) },
            );
            if (!response.ok) {
                void log("warn", "messages_room_share_rejected", {
                    component: "social-messages",
                    roomId,
                    status: response.status,
                });
                if (roomIsOpen()) {
                    showToast(
                        i18n.t("module.social.messages.share.room.failed"),
                        {
                            variant: "error",
                        },
                    );
                }
                return;
            }
            if (roomIsOpen()) {
                showToast(i18n.t("module.social.messages.share.room.success"), {
                    variant: "success",
                });
                await refreshRoom(roomId).catch((error) => {
                    void log("error", "messages_room_share_refresh_failed", {
                        component: "social-messages",
                        roomId,
                        errorName:
                            error instanceof Error ? error.name : "Error",
                    });
                });
            }
        } catch (error) {
            void log("error", "messages_room_share_failed", {
                component: "social-messages",
                roomId,
                errorName: error instanceof Error ? error.name : "Error",
            });
            if (roomIsOpen()) {
                showToast(i18n.t("module.social.messages.share.room.failed"), {
                    variant: "error",
                });
            }
        } finally {
            sharingRoom = false;
        }
    }

    return { open, close: () => closeSearchPopup?.() };
}
