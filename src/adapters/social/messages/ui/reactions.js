import { bindCapability } from "/static/reuse/capabilities.js";
import { nextReactionState } from "./reaction-state.js";
import { fetchEmojiCatalog } from "./emoji-catalog.js";
import { messagesFetch as apiFetch } from "./offline-client.js";
import { createAnchoredPopup, openPopup } from "/static/reuse/popup.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import {
    mergeMessageReactions,
    normalizeReactionEmoji,
} from "./reuse/reaction/record.js";
import {
    renderReactionChip,
    renderReactionHoverContent,
} from "./reuse/reaction/markup.js";

export { normalizeReactionEmoji };

const log = bindCapability("ui:log");

async function loadAllEmojis(cache) {
    if (cache.emojiList) return cache.emojiList;
    try {
        cache.emojiList = await fetchEmojiCatalog();
    } catch {
        cache.emojiList = [];
    }
    cache.emojiList = cache.emojiList ?? [];
    return cache.emojiList;
}

function emojiDisplayName(emoji, i18n, cache) {
    const normalizedEmoji = normalizeReactionEmoji(emoji);
    let matchingEntry = null;
    for (const entry of cache.emojiList ?? []) {
        if (normalizeReactionEmoji(entry.emoji) === normalizedEmoji) {
            matchingEntry = entry;
            break;
        }
    }
    if (!matchingEntry) return emoji;
    return i18n?.translate(matchingEntry.name) ?? emoji;
}

export function createMessageReactionsController({
    i18n,
    onReactionUpdated,
} = {}) {
    const stateCache = {
        emojiList: null,
        emojiUsage: [],
    };
    const reactionHoverPopup = createAnchoredPopup({
        className: "messages-reaction-hover-popup",
    });

    function hideReactionHoverPopup() {
        reactionHoverPopup.hide();
    }

    function showReactionHoverPopup(reactionChipButton) {
        if (!(reactionChipButton instanceof HTMLButtonElement)) return;
        const content = renderReactionHoverContent(reactionChipButton);
        if (!content) {
            hideReactionHoverPopup();
            return;
        }
        reactionHoverPopup.show(reactionChipButton, content);
    }

    function repositionReactionHoverPopup() {
        reactionHoverPopup.reposition();
    }

    function destroy() {
        reactionHoverPopup.destroy();
    }

    async function loadEmojiUsage() {
        try {
            const response = await apiFetch(
                "/api/v1/social/messages/emoji-usage",
            );
            if (!response.ok) {
                stateCache.emojiUsage = [];
                return [];
            }
            const payload = await response.json();
            stateCache.emojiUsage = Array.isArray(payload?.data)
                ? payload.data
                : [];
            return stateCache.emojiUsage;
        } catch {
            stateCache.emojiUsage = [];
            return [];
        }
    }

    function recordEmojiUsage(emoji) {
        const normalizedEmoji = normalizeReactionEmoji(emoji);
        if (!normalizedEmoji) return;
        const usageEntry = stateCache.emojiUsage.find(
            (entry) => normalizeReactionEmoji(entry.emoji) === normalizedEmoji,
        );
        if (usageEntry) {
            usageEntry.usageCount += 1;
        } else {
            stateCache.emojiUsage.push({
                emoji: normalizedEmoji,
                usageCount: 1,
            });
        }
        stateCache.emojiUsage.sort(
            (left, right) => right.usageCount - left.usageCount,
        );
        void Promise.resolve()
            .then(() =>
                apiFetch("/api/v1/social/messages/emoji-usage", {
                    method: "POST",
                    body: JSON.stringify({
                        emoji: normalizedEmoji,
                    }),
                }),
            )
            .catch((error) => {
                void log("error", "[messages] emoji usage recording failed", {
                    component: "messages",
                    operation: "recordEmojiUsage",
                    errorName: error?.name,
                });
            });
    }

    function getQuickReactionEmojis() {
        const sortedByUsage = stateCache.emojiUsage
            .map((entry) => normalizeReactionEmoji(entry.emoji))
            .filter(Boolean);
        const result = [];
        for (const emoji of sortedByUsage) {
            if (result.length >= 5) break;
            if (!result.includes(emoji)) {
                result.push(emoji);
            }
        }
        for (const entry of stateCache.emojiList ?? []) {
            if (result.length >= 5) break;
            const normalizedEmoji = normalizeReactionEmoji(entry.emoji);
            if (normalizedEmoji && !result.includes(normalizedEmoji)) {
                result.push(normalizedEmoji);
            }
        }
        return result;
    }

    function renderReactionRows(message) {
        if (!message?.id) return "";
        const mergedByEmoji = mergeMessageReactions(message.reactions);
        const hasChips = mergedByEmoji.size > 0;
        const chips = Array.from(mergedByEmoji.values())
            .map((reaction) =>
                renderReactionChip(
                    message.id,
                    reaction,
                    emojiDisplayName(reaction.emoji, i18n, stateCache),
                ),
            )
            .join("");
        const quick = Array.from(new Set(getQuickReactionEmojis()))
            .filter(
                (emoji) =>
                    emoji && !mergedByEmoji.has(normalizeReactionEmoji(emoji)),
            )
            .map(
                (emoji) =>
                    `<button type="button" class="messages-reaction-add-btn" title="${escapeHtml(emojiDisplayName(emoji, i18n, stateCache))}" data-message-id="${escapeHtml(message.id)}" data-emoji="${escapeHtml(emoji)}">${escapeHtml(emoji)}</button>`,
            )
            .join("");
        const moreLabel =
            i18n?.translate("module.social.messages.emoji_more") ?? "···";
        const moreButton = `<button type="button" class="messages-reaction-more-btn" title="${escapeHtml(moreLabel)}" data-message-id="${escapeHtml(message.id)}" data-reaction-more="1">···</button>`;
        const activeRowClass = hasChips
            ? "messages-reactions-row messages-reactions-row--has-active"
            : "messages-reactions-row";
        const activeClass = hasChips
            ? "messages-reactions-active messages-reactions-active--has-chips"
            : "messages-reactions-active";
        return `<div class="messages-reaction-picker-row"><span class="messages-reactions-available">${quick}${moreButton}</span></div><div class="${activeRowClass}"><span class="${activeClass}">${chips}</span></div>`;
    }

    async function toggleReaction(roomId, messageId, emoji) {
        if (!roomId || !messageId || !emoji) return;
        const normalizedEmoji = normalizeReactionEmoji(emoji);
        if (!normalizedEmoji) return;
        const response = await apiFetch(
            `/api/v1/social/messages/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}/reactions`,
            {
                method: "POST",
                body: JSON.stringify({
                    emoji: normalizedEmoji,
                    active: nextReactionState(messageId, normalizedEmoji),
                }),
            },
        );
        if (!response.ok) return;
        await onReactionUpdated?.({
            roomId,
            messageId,
            emoji: normalizedEmoji,
        });
    }

    async function openEmojiPickerPopup(roomId, messageId) {
        if (!roomId || !messageId) return;
        const allEmojis = await loadAllEmojis(stateCache);
        const pickerPlaceholder = i18n.translate(
            "module.social.messages.emoji_search_placeholder",
        );
        const pickerTitle = i18n.translate("module.social.messages.emoji_more");

        function buildEmojiGridHtml(entries) {
            return entries
                .map((entry) => {
                    const resolvedName =
                        i18n.translate(entry.name) ?? entry.name;
                    return `<button type="button" class="messages-emoji-picker-btn" data-emoji="${escapeHtml(entry.emoji)}" title="${escapeHtml(resolvedName)}">${escapeHtml(entry.emoji)}</button>`;
                })
                .join("");
        }

        await openPopup({
            title: pickerTitle,
            maxWidth: "420px",
            body: `<div class="messages-emoji-picker"><input type="text" class="messages-emoji-search" placeholder="${escapeHtml(pickerPlaceholder)}" autocomplete="off" /><div class="messages-emoji-grid">${buildEmojiGridHtml(allEmojis)}</div></div>`,
            actions: [
                {
                    id: "cancel",
                    label: i18n.translate("ui.reuse.cancel"),
                    variant: "cancel",
                },
            ],
            onOpen: (overlay) => {
                const searchInput = overlay.querySelector(
                    ".messages-emoji-search",
                );
                const grid = overlay.querySelector(".messages-emoji-grid");
                grid?.addEventListener("click", async (clickEvent) => {
                    const emojiButton = clickEvent.target.closest(
                        ".messages-emoji-picker-btn",
                    );
                    if (!(emojiButton instanceof HTMLButtonElement)) return;
                    const chosenEmoji = emojiButton.dataset.emoji;
                    if (!chosenEmoji) return;
                    overlay.querySelector("[data-popup-action]")?.click();
                    recordEmojiUsage(chosenEmoji);
                    await toggleReaction(roomId, messageId, chosenEmoji);
                });
                searchInput?.addEventListener("input", () => {
                    const query = searchInput.value
                        .normalize("NFC")
                        .toLowerCase()
                        .trim();
                    const filtered = query
                        ? allEmojis.filter((entry) => {
                              const resolvedName = (
                                  i18n.translate(entry.name) ?? entry.name
                              )
                                  .normalize("NFC")
                                  .toLowerCase();
                              return resolvedName.includes(query);
                          })
                        : allEmojis;
                    if (grid) {
                        grid.innerHTML = buildEmojiGridHtml(filtered);
                    }
                });
                searchInput?.focus();
            },
        });
    }

    return {
        destroy,
        hideReactionHoverPopup,
        loadEmojiUsage,
        openEmojiPickerPopup,
        recordEmojiUsage,
        renderReactionRows,
        renderReactionRow: renderReactionRows,
        repositionReactionHoverPopup,
        showReactionHoverPopup,
        toggleReaction,
    };
}
