export function normalizeReactionEmoji(emoji) {
    return String(emoji ?? "")
        .trim()
        .replace(/[\uFE0E\uFE0F]/g, "")
        .normalize("NFC");
}

export function mergeMessageReactions(reactions) {
    const merged = new Map();
    for (const reaction of Array.isArray(reactions) ? reactions : []) {
        const emoji = normalizeReactionEmoji(reaction.emoji);
        if (!emoji) continue;
        const existing = merged.get(emoji);
        const reactors = Array.isArray(reaction.reactedBy)
            ? reaction.reactedBy
            : [];
        if (existing) {
            existing.count += Number(reaction.count ?? 0);
            existing.reactedByMe = existing.reactedByMe || reaction.reactedByMe;
            for (const reactor of reactors) {
                if (
                    !existing.reactedBy.some(
                        (entry) => entry.accountId === reactor.accountId,
                    )
                ) {
                    existing.reactedBy.push(reactor);
                }
            }
        } else {
            merged.set(emoji, {
                emoji,
                count: Number(reaction.count ?? 0),
                reactedByMe: Boolean(reaction.reactedByMe),
                reactedBy: [...reactors],
            });
        }
    }
    return merged;
}

export function setMessageReactionState(message, emoji, active) {
    message.reactions ??= [];
    let reaction = message.reactions.find((row) => row.emoji === emoji);
    if (!reaction) {
        reaction = { emoji, count: 0, reactedByMe: false, reactedBy: [] };
        message.reactions.push(reaction);
    }
    if (reaction.reactedByMe !== active) reaction.count += active ? 1 : -1;
    reaction.reactedByMe = active;
    message.reactions = message.reactions.filter((row) => row.count > 0);
}
