import { uiCtx } from "/static/reuse/ui-ctx.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import { resolveMemberDisplayName } from "/static/reuse/member-display-name.js";
import { stableJson } from "./message-utils.js";

const profileAvatars = () => {
    const capability = uiCtx.capabilities.get("ui:profileAvatarRenderer");
    if (!capability) throw new Error("Profile avatar capability unavailable");
    return capability;
};
const buildProfileAvatarMarkup = (options) =>
    profileAvatars().buildMarkup(options);
const isProfileAvatarUnavailable = (key) => profileAvatars().isUnavailable(key);

export function messageRenderSignature(messages, pendingRequest) {
    return stableJson({
        pendingRequest: pendingRequest
            ? {
                  id: pendingRequest.id,
                  direction: pendingRequest.direction,
                  canRespond: pendingRequest.canRespond,
              }
            : null,
        messages: messages.map((message) => ({
            id: message.id,
            createdAt: message.createdAt,
            senderId: message.senderId,
            senderHandle: message.senderHandle,
            senderDisplayName: message.senderDisplayName,
            senderAvatarKey: message.senderAvatarKey,
            queued: message.queued,
            contentType: message.contentType,
            ciphertext: message.ciphertext,
            iv: message.iv,
            authTag: message.authTag,
            deliveredToCount: message.deliveredToCount,
            reactions: (message.reactions ?? []).map((reaction) => ({
                emoji: reaction.emoji,
                count: reaction.count,
                reactedByMe: reaction.reactedByMe,
                reactedBy: reaction.reactedBy,
            })),
            readBy: (message.readBy ?? []).map((reader) => ({
                accountId: reader.accountId,
                handle: reader.handle,
                displayName: reader.displayName,
                avatarKey: reader.avatarKey,
            })),
        })),
    });
}

export function roomListRenderSignature(rooms, selectedRoomId) {
    return stableJson({
        selectedRoomId,
        rooms: rooms.map((room) => ({
            id: room.id,
            title: room.title,
            kind: room.kind,
            unread: room.unread,
            isArchived: room.isArchived,
            canSend: room.canSend,
            pendingRequest: room.pendingRequest
                ? {
                      id: room.pendingRequest.id,
                      direction: room.pendingRequest.direction,
                      canRespond: room.pendingRequest.canRespond,
                  }
                : null,
            lastMessagePreview: room.lastMessagePreview,
            lastMessage: room.lastMessage
                ? {
                      id: room.lastMessage.id,
                      createdAt: room.lastMessage.createdAt,
                      senderId: room.lastMessage.senderId,
                      senderDisplayName: room.lastMessage.senderDisplayName,
                      senderHandle: room.lastMessage.senderHandle,
                      contentType: room.lastMessage.contentType,
                      ciphertext: room.lastMessage.ciphertext,
                      iv: room.lastMessage.iv,
                  }
                : null,
            avatarKey: room.avatarKey,
            members: (room.members ?? []).map((member) => ({
                accountId: member.accountId,
                handle: member.handle,
                displayName: member.displayName,
                username: member.username,
                avatarKey: member.avatarKey,
            })),
        })),
    });
}

export function profileHref(handle) {
    if (!handle) return "";
    return `/profile/${encodeURIComponent(String(handle).replace(/^@/, ""))}`;
}

export function selectedRoomTitle(room, currentAccountId) {
    if (!room) return "";
    const otherMembers = (room.members ?? []).filter(
        (member) => member.accountId !== currentAccountId,
    );
    if (room.kind === "dm") {
        return (
            otherMembers.map(resolveMemberDisplayName).join(", ") ||
            room.title ||
            room.id
        );
    }
    return (
        room.title ||
        otherMembers.map(resolveMemberDisplayName).join(", ") ||
        room.id
    );
}

function renderMemberCountControl(room, members, i18n) {
    const label = `${String(members.length)} ${i18n.translate("module.social.messages.members")}`;
    if (room?.kind !== "group") {
        return `<span class="messages-thread-subtitle">${escapeHtml(label)}</span>`;
    }
    return `<span class="messages-thread-subtitle messages-thread-subtitle-action" id="messages-member-summary-btn" role="button" tabindex="0">${escapeHtml(label)}</span>`;
}

function randomRank() {
    const values = new Uint32Array(1);
    window.crypto.getRandomValues(values);
    return values[0];
}

function randomSample(values, count) {
    return values
        .map((value) => ({ value, rank: randomRank() }))
        .sort((entryA, entryB) => entryA.rank - entryB.rank)
        .slice(0, count)
        .map((item) => item.value);
}

function renderMemberAvatar(member) {
    const label = resolveMemberDisplayName(member);
    return buildProfileAvatarMarkup({
        username: member.handle || member.accountId,
        label,
        avatarClass: "messages-classroom-collage-tile",
        imageClass: "messages-thread-avatar-img",
        fallbackClass: "messages-thread-initials",
        showAvailability: false,
    });
}

function renderRoomAvatar(room, currentAccountId) {
    if (!room) return "";
    const members = room.members ?? [];
    if (room.kind === "classroom") {
        if (room.avatarKey && !isProfileAvatarUnavailable(room.avatarKey)) {
            const label = room.title || room.id;
            return buildProfileAvatarMarkup({
                avatarKey: room.avatarKey,
                label,
                colorSeed: room.id || label,
                avatarClass: "messages-thread-avatar",
                imageClass: "messages-thread-avatar-img",
                fallbackClass: "messages-thread-initials",
                showAvailability: false,
            });
        }
        const picked = randomSample(members, 4);
        while (picked.length < 4) {
            picked.push({ handle: "", displayName: "" });
        }
        return `<div class="messages-classroom-collage">${picked.map(renderMemberAvatar).join("")}</div>`;
    }
    const other =
        members.find((member) => member.accountId !== currentAccountId) ??
        members[0];
    const label = other
        ? resolveMemberDisplayName(other)
        : room.title || room.id;
    return buildProfileAvatarMarkup({
        avatarKey: room.avatarKey || other?.avatarKey || null,
        label,
        colorSeed: other?.handle || other?.accountId || label,
        avatarClass: "messages-thread-avatar",
        imageClass: "messages-thread-avatar-img",
        fallbackClass: "messages-thread-initials",
        username: room.avatarKey ? null : other?.handle || other?.accountId,
        profileHandle: other?.handle || null,
        linkClass: "messages-avatar-link",
        showAvailability: false,
    });
}

/** @param {object} i18n Localized labels. @returns {string} Conversation selection prompt. */
export function renderConversationPrompt(i18n) {
    return `<p class="messages-empty">${escapeHtml(i18n.translate("module.social.messages.choose_conversation"))}</p>`;
}

export function renderThreadHeader(
    room,
    currentAccountId,
    i18n,
    { actions = [] } = {},
) {
    if (!room) return "";
    const members = room.members ?? [];
    const currentMember = members.find(
        (member) => member.accountId === currentAccountId,
    );
    const leaveHandle = currentMember?.handle || "";
    const canSetAvatar =
        room.kind === "classroom" &&
        ["teacher", "admin", "owner"].includes(
            localStorage.getItem("cognis_role") ?? "",
        );
    const bannerActions = actions.filter(
        (action) => action.placement === "after-header",
    );
    const headerActions = actions.filter(
        (action) => action.placement !== "after-header",
    );
    const renderActionButton = (action) =>
        `<button id="${escapeHtml(action.elementId ?? `messages-room-action-${action.id}`)}" class="${escapeHtml(action.className ?? "messages-room-action-btn btn-neutral")}${action.active ? " active" : ""}" data-room-action="${escapeHtml(action.id)}" type="button" aria-pressed="${action.active ? "true" : "false"}" title="${escapeHtml(action.label)}" aria-label="${escapeHtml(action.label)}">${action.iconSvg ?? ""}</button>`;
    return `
    <header class="messages-thread-header" id="messages-thread-header">
      ${renderRoomAvatar(room, currentAccountId)}
      <div class="messages-thread-title-wrap">
        <h2 class="messages-thread-title" title="${escapeHtml(selectedRoomTitle(room, currentAccountId))}">${escapeHtml(selectedRoomTitle(room, currentAccountId))}</h2>
        ${renderMemberCountControl(room, members, i18n)}
      </div>
      <div class="messages-thread-actions">
        ${headerActions.map(renderActionButton).join("")}
        ${canSetAvatar ? `<label class="messages-room-avatar-btn">${escapeHtml(i18n.translate("module.social.messages.set_avatar"))}<input id="messages-room-avatar-input" type="file" accept="image/*" hidden /></label>` : ""}
        ${
            leaveHandle
                ? `<button id="messages-room-leave-btn" class="messages-room-leave-btn btn-cancel" type="button" data-leave-handle="${escapeHtml(leaveHandle)}">${escapeHtml(i18n.translate("module.social.messages.leave_room"))}</button>`
                : ""
        }
      </div>
    </header>
    ${bannerActions
        .map(
            (action) =>
                `<div class="messages-room-action-banner"><span>${escapeHtml(action.label)}</span><span class="messages-room-action-banner__actions">${(action.actions ?? []).map(renderActionButton).join("")}</span></div>`,
        )
        .join("")}
  `;
}

export function renderRoomList({
    rooms,
    currentAccountId,
    selectedRoomId,
    i18n,
    formatRoomListAvatar,
}) {
    if (!rooms.length) {
        return `<li class="messages-empty">${escapeHtml(i18n.translate("module.social.messages.empty"))}</li>`;
    }
    const renderRoomItems = (roomItems) =>
        roomItems
            .map((room) => {
                const titleSource = selectedRoomTitle(room, currentAccountId);
                const members = Array.isArray(room.members) ? room.members : [];
                const preferredOtherMember = members.find(
                    (member) => member.accountId !== currentAccountId,
                );
                const displayedMember =
                    preferredOtherMember ?? members[0] ?? null;
                const avatar = formatRoomListAvatar(
                    room,
                    displayedMember,
                    titleSource,
                );
                const previewSource =
                    room.lastMessagePreview ||
                    room.lastMessage?.senderDisplayName ||
                    room.lastMessage?.senderHandle ||
                    i18n.translate("module.social.messages.preview_encrypted");
                const preview = String(previewSource)
                    .replace(/\s+/g, " ")
                    .trim();
                const isActive = room.id === selectedRoomId;
                const unreadBadge =
                    room.unread > 0 && !isActive
                        ? `<span class="messages-unread-badge">${escapeHtml(String(room.unread))}</span>`
                        : "";
                const unreadClass = unreadBadge ? " messages-room--unread" : "";
                const archivedClass = room.isArchived
                    ? " messages-room--archived"
                    : "";
                const archivedHint = room.isArchived
                    ? `<span class="messages-room-archived-hint">${escapeHtml(i18n.translate("module.social.messages.archived_locked"))}</span>`
                    : "";
                return `
          <li class="messages-room ${isActive ? "messages-room--active" : ""}${archivedClass}${unreadClass}" data-chat-id="${escapeHtml(room.id)}" data-room-id="${escapeHtml(room.id)}" data-search-label="${escapeHtml(titleSource)}" data-search-text="${escapeHtml(`${titleSource} ${preview}`)}">
            ${avatar}
            <button type="button" class="messages-room-select side-menu-link btn-neutral" aria-label="${escapeHtml(titleSource)}" aria-pressed="${isActive}"><span class="messages-room-meta">
              <span class="messages-room-title" title="${escapeHtml(titleSource)}">${escapeHtml(titleSource)}</span>
              <span class="messages-room-preview">${escapeHtml(preview)}</span>
              ${archivedHint}
            </span>
            ${unreadBadge}</button>
          </li>
        `;
            })
            .join("");
    const requestRooms = rooms.filter(
        (room) => !room.isArchived && Boolean(room.pendingRequest),
    );
    const activeRooms = rooms.filter(
        (room) => !room.isArchived && !room.pendingRequest,
    );
    const archivedRooms = rooms.filter((room) => room.isArchived);
    const activeHtml = renderRoomItems(activeRooms);
    const requestsHtml = requestRooms.length
        ? `<li class="messages-room-section-label">${escapeHtml(i18n.translate("module.social.messages.requests_section"))}</li>${renderRoomItems(requestRooms)}`
        : "";
    const archivedHtml = archivedRooms.length
        ? `<li class="messages-room-section-label">${escapeHtml(i18n.translate("module.social.messages.archived_section"))}</li>${renderRoomItems(archivedRooms)}`
        : "";
    return `${requestsHtml}${activeHtml}${archivedHtml}`;
}

export function renderPendingRequestBanner(pendingRequest, i18n) {
    if (!pendingRequest) return "";
    const requesterLabel =
        pendingRequest.requester?.displayName ||
        pendingRequest.requester?.handle ||
        pendingRequest.requester?.accountId ||
        "";
    if (pendingRequest.direction === "incoming" && pendingRequest.canRespond) {
        return `<div class="messages-request-banner" data-request-id="${escapeHtml(pendingRequest.id)}">
        <span class="messages-request-banner-text">${escapeHtml(i18n.translate("module.social.messages.request_banner_incoming").replace("{name}", requesterLabel))}</span>
        <div class="messages-request-banner-actions">
          <button type="button" class="messages-request-banner-approve" aria-label="${escapeHtml(i18n.translate("module.social.messages.approve_request"))}">✅</button>
          <button type="button" class="messages-request-banner-reject" aria-label="${escapeHtml(i18n.translate("module.social.messages.reject_request"))}">❌</button>
        </div>
      </div>`;
    }
    if (pendingRequest.direction === "outgoing") {
        const recipientLabel =
            pendingRequest.recipient?.displayName ||
            pendingRequest.recipient?.handle ||
            pendingRequest.recipient?.accountId ||
            "";
        return `<div class="messages-request-banner">
        <span class="messages-request-banner-text">${escapeHtml(i18n.translate("module.social.messages.request_banner_outgoing").replace("{name}", recipientLabel))}</span>
      </div>`;
    }
    return "";
}

export function getPendingRequestSignature(pendingRequest) {
    if (!pendingRequest) return "";
    return [
        pendingRequest.id ?? "",
        pendingRequest.direction ?? "",
        String(Boolean(pendingRequest.canRespond)),
    ].join(":");
}

export function syncComposerAvailability(room, i18n) {
    const input = document.getElementById("messages-composer-input");
    const sendButton = document.querySelector(".messages-composer-send");
    const composeToggle = document.getElementById(
        "messages-composer-compose-toggle",
    );
    const previewToggle = document.getElementById(
        "messages-composer-preview-toggle",
    );
    const canSend =
        Boolean(room) && room?.canSend !== false && room?.isArchived !== true;
    if (input) {
        input.disabled = !canSend;
        input.placeholder = canSend
            ? i18n.translate("module.social.messages.placeholder")
            : room?.isArchived
              ? i18n.translate("module.social.messages.archived_cannot_send")
              : "";
    }
    if (sendButton) {
        sendButton.disabled = !canSend;
    }
    if (previewToggle instanceof HTMLButtonElement) {
        previewToggle.disabled = !canSend;
    }
    if (composeToggle instanceof HTMLButtonElement) {
        composeToggle.disabled = !canSend;
    }
}
