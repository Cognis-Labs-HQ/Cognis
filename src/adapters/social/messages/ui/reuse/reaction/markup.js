import { escapeHtml } from "/static/reuse/escape-html.js";
import { resolveMemberDisplayName } from "/static/reuse/member-display-name.js";

export function renderReactionChip(messageId, reaction, emojiName) {
    const ownClass = reaction.reactedByMe
        ? " messages-reaction-chip--active"
        : "";
    const reactedByLabels = reaction.reactedBy
        .map(resolveMemberDisplayName)
        .filter(Boolean);
    return `<button type="button" class="messages-reaction-chip${ownClass}" data-message-id="${escapeHtml(messageId)}" data-emoji="${escapeHtml(reaction.emoji)}" data-reaction-emoji-name="${escapeHtml(emojiName)}" data-reacted-by="${escapeHtml(JSON.stringify(reactedByLabels))}">${escapeHtml(reaction.emoji)} <span>${escapeHtml(String(reaction.count))}</span></button>`;
}

export function renderReactionHoverContent(button) {
    const emojiName = String(
        button.getAttribute("data-reaction-emoji-name") ?? "",
    ).trim();
    if (!emojiName) return "";
    let reactedByLabels = [];
    try {
        const parsed = JSON.parse(
            button.getAttribute("data-reacted-by") ?? "[]",
        );
        if (Array.isArray(parsed)) {
            reactedByLabels = parsed
                .map((label) => String(label ?? "").trim())
                .filter(Boolean);
        }
    } catch {
        reactedByLabels = [];
    }
    const participantsMarkup = reactedByLabels.length
        ? `<ul class="messages-reaction-hover-popup-users">${reactedByLabels
              .map(
                  (label) =>
                      `<li class="messages-reaction-hover-popup-user">${escapeHtml(label)}</li>`,
              )
              .join("")}</ul>`
        : "";
    return `<h3 class="messages-reaction-hover-popup-title">${escapeHtml(emojiName)}</h3>${participantsMarkup}`;
}
