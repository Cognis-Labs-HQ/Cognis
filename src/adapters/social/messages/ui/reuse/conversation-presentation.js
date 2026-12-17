import { escapeHtml } from "/static/reuse/escape-html.js";
import { renderMarkdown } from "/static/reuse/markdown-renderer.js";
import { formatDate, formatTime } from "/static/reuse/timestamp.js";

function renderMessageBodyMarkup(messageText) {
    const normalizedText = String(messageText ?? "…");
    return `<div class="messages-message-body">${renderMarkdown(normalizedText, { softBreaks: true })}</div>`;
}

export function renderConversationMarkup(
    { records, style, currentAccountId },
    { avatars, decorateMessage, interactive = true },
) {
    if (avatars?.available !== true)
        throw new Error("profile_avatar_presentation_unavailable");
    const renderAvatar = (message, bubble) => {
        const avatarClass = bubble
            ? "messages-message-bubble-avatar"
            : "messages-message-avatar";
        const profile = {
            displayName: message.senderDisplayName || "",
            handle: message.senderHandle || message.senderId || "",
        };
        const { label } = avatars.getPresentation(profile);
        const content = avatars.buildContent({
            profile,
            size: "small",
            avatarKey: interactive ? message.senderAvatarKey || "" : "",
        });
        const handle = interactive ? message.senderHandle : null;
        if (!handle) return `<span class="${avatarClass}">${content}</span>`;
        const href = `/profile/${encodeURIComponent(String(handle).replace(/^@/, ""))}`;
        return `<a class="${avatarClass} messages-avatar-link" href="${escapeHtml(href)}" aria-label="${escapeHtml(label)}">${content}</a>`;
    };
    let previousDateLabel = "";
    const isSpeechBubbles = style === "speech_bubbles";
    return records
        .map((messageRecord) => {
            const dateLabel = formatDate(messageRecord.createdAt, "");
            const showDateDivider =
                dateLabel && dateLabel !== previousDateLabel
                    ? `<div class="messages-date-divider" data-thread-key="date-${escapeHtml(dateLabel)}"><span>${escapeHtml(dateLabel)}</span></div>`
                    : "";
            if (dateLabel) {
                previousDateLabel = dateLabel;
            }
            const roomEventLabel = messageRecord.roomEventLabel;
            if (roomEventLabel) {
                return `${showDateDivider}<div class="messages-room-event" data-thread-key="event-${escapeHtml(messageRecord.id)}">${escapeHtml(roomEventLabel)}</div>`;
            }
            const isOwn = messageRecord.senderId === currentAccountId;
            const ownClass = isOwn ? " messages-message--own" : "";
            const timeLabel = messageRecord.createdAt
                ? `<time class="messages-message-time" datetime="${escapeHtml(messageRecord.createdAt)}">${escapeHtml(formatTime(messageRecord.createdAt, ""))}</time>`
                : "";
            const {
                statusBlock = "",
                pickerRow = "",
                activeRow = "",
            } = decorateMessage?.(messageRecord, isOwn) ?? {};
            const ownRowClass = isOwn ? " messages-message-row--own" : "";
            const displayName =
                messageRecord.senderDisplayName ||
                messageRecord.senderHandle ||
                messageRecord.senderId;
            const handle = messageRecord.senderHandle || "";
            const senderDisplaySpan = `<span class="messages-message-sender">${escapeHtml(displayName)}</span>`;
            const senderHandleSpan = handle
                ? `<span class="messages-message-handle">${escapeHtml(`@${handle}`)}</span>`
                : "";
            const senderLabel = isOwn
                ? senderHandleSpan
                : `${senderDisplaySpan}${senderHandleSpan}`;
            const bubbleAvatarMarkup = renderAvatar(messageRecord, true);
            const messageSearchText = [displayName, handle, messageRecord.text]
                .filter(Boolean)
                .join(" ");
            const metadataRow =
                timeLabel || statusBlock
                    ? `<span class="messages-message-meta">${timeLabel}${statusBlock}</span>`
                    : "";
            const innerMetadataRow = isSpeechBubbles ? "" : metadataRow;
            const outerMetadataRow = isSpeechBubbles ? metadataRow : "";
            return `${showDateDivider}<div class="messages-message-row${ownRowClass}"${interactive ? ` id="message-${escapeHtml(encodeURIComponent(messageRecord.id))}" data-message-id="${escapeHtml(messageRecord.id)}" data-thread-key="message-${escapeHtml(messageRecord.id)}" data-search-label="${escapeHtml(displayName)}" data-search-description="${escapeHtml(formatDate(messageRecord.createdAt, ""))}" data-search-text="${escapeHtml([messageSearchText, formatDate(messageRecord.createdAt, "")].filter(Boolean).join(" "))}"` : ""}>
        ${isOwn ? "" : renderAvatar(messageRecord, false)}
        <div class="messages-message-wrap">
          ${bubbleAvatarMarkup}
          ${interactive ? `<span data-reaction-slot="picker" data-search-exclude="true">${pickerRow}</span>` : ""}
          <div class="messages-message${ownClass}">
            ${senderLabel}
            <div class="messages-message-content">
              ${renderMessageBodyMarkup(messageRecord.text)}
              ${innerMetadataRow}
            </div>
          </div>
          ${outerMetadataRow}
          ${interactive ? `<span data-reaction-slot="active" data-search-exclude="true">${activeRow}</span>` : ""}
        </div>
      </div>`;
        })
        .join("");
}
