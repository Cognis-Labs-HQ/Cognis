import { compactThreadCoverage } from "./thread-data.js";

const renderedNodes = new WeakMap();
const threadViews = new WeakMap();
let nextViewOrder = 0;

function nodeKey(node) {
    if (node.nodeType !== 1) return String(node.nodeType);
    return [
        node.tagName,
        node.getAttribute("data-thread-key") || node.classList[0] || "",
        node.getAttribute("data-emoji") || "",
    ].join(":");
}

function remember(node) {
    if (node.nodeType === 1)
        renderedNodes.set(node, {
            markup: node.outerHTML,
            attributes: Array.from(node.attributes, ({ name }) => name),
        });
    for (const child of node.childNodes) remember(child);
}

function updateNode(node, next) {
    if (node.nodeType !== 1) {
        if (node.nodeValue !== next.nodeValue) node.nodeValue = next.nodeValue;
        return;
    }
    const previous = renderedNodes.get(node);
    const markup = next.outerHTML;
    if (previous?.markup === markup) return;
    for (const name of previous?.attributes ?? []) {
        if (!next.hasAttribute(name)) node.removeAttribute(name);
    }
    for (const { name, value } of next.attributes) {
        if (node.getAttribute(name) !== value) node.setAttribute(name, value);
    }
    updateChildren(node, next);
    renderedNodes.set(node, {
        markup,
        attributes: Array.from(next.attributes, ({ name }) => name),
    });
}

function updateChildren(parent, next) {
    const available = new Map();
    for (const node of parent.childNodes) {
        const key = nodeKey(node);
        const matches = available.get(key) ?? [];
        matches.push(node);
        available.set(key, matches);
    }
    const desired = Array.from(next.childNodes, (incoming) => ({
        incoming,
        retained: available.get(nodeKey(incoming))?.shift(),
    }));
    // Remove obsolete siblings first so retained rows need not be detached.
    for (const matches of available.values())
        for (const node of matches) node.remove();
    let cursor = parent.firstChild;
    for (const { incoming, retained } of desired) {
        const node = retained ?? incoming;
        if (retained) updateNode(retained, incoming);
        else remember(incoming);
        if (node !== cursor) parent.insertBefore(node, cursor);
        cursor = node.nextSibling;
    }
}

export function patchThreadContent(container, markup) {
    const template = container.ownerDocument.createElement("template");
    template.innerHTML = markup;
    updateChildren(container, template.content);
    // A targeted patch must invalidate generated snapshots of its ancestors.
    // Otherwise a later full render could skip a row whose children changed.
    invalidateMarkup(container);
}

function invalidateMarkup(container) {
    for (let node = container; node; node = node.parentNode) {
        const previous = renderedNodes.get(node);
        if (previous) previous.markup = null;
    }
}

// Username placeholders can have identical markup before and after a photo
// change. Invalidate only the avatar slots so the selected body stays mounted.
function invalidateChangedAvatars(container, previous, messages) {
    if (!previous) return;
    const keys = new Map(
        previous.map((message) => [message.id, message.senderAvatarKey]),
    );
    const changed = new Set();
    for (const message of messages) {
        if (
            keys.has(message.id) &&
            keys.get(message.id) !== message.senderAvatarKey
        )
            changed.add(message.id);
    }
    if (!changed.size) return;
    for (const row of container.children) {
        if (!changed.has(row.dataset.messageId)) continue;
        for (const avatar of row.querySelectorAll(
            ".messages-message-avatar, .messages-message-bubble-avatar",
        )) {
            invalidateMarkup(avatar.parentNode);
            avatar.remove();
        }
    }
}

function viewportTop(container) {
    return container.getBoundingClientRect().top + container.clientTop;
}

function visibleMessageAnchor(container) {
    const top = viewportTop(container);
    const bottom = top + container.clientHeight;
    for (const row of container.children) {
        if (!row.hasAttribute("data-message-id")) continue;
        const bounds = row.getBoundingClientRect();
        if (bounds.top >= bottom) break;
        if (bounds.bottom > top) return { row, offset: bounds.top - top };
    }
    return null;
}

function publishThread(container, markup, { prepend, previous, messages }) {
    const previousTop = container.scrollTop;
    const previousHeight = container.scrollHeight;
    const wasNearBottom =
        previousHeight - previousTop - container.clientHeight < 40;
    const anchor =
        prepend || wasNearBottom ? null : visibleMessageAnchor(container);
    invalidateChangedAvatars(container, previous, messages);
    patchThreadContent(container, markup);
    if (prepend)
        container.scrollTop =
            previousTop + container.scrollHeight - previousHeight;
    else if (wasNearBottom) container.scrollTop = container.scrollHeight;
    else if (anchor?.row.parentNode === container) {
        // Native scroll anchoring may already have compensated for some or all of the shift.
        const offset =
            anchor.row.getBoundingClientRect().top - viewportTop(container);
        container.scrollTop += offset - anchor.offset;
    } else container.scrollTop = previousTop;
}

function readView(container, owner) {
    const cached = threadViews.get(container);
    return cached &&
        Object.entries(owner).every(
            ([name, value]) => cached[name] === value,
        ) &&
        cached.firstChild === container.firstChild
        ? cached
        : null;
}

export function updateThreadView(container, owner, update) {
    const entry = readView(container, owner);
    if (!entry?.state) return false;
    const order = ++nextViewOrder;
    if (update(entry.state, order) === false) return false;
    entry.state.publicationOrder = order;
    entry.state.signature = null;
    return true;
}

export function createThreadView(container, owner) {
    let entry = readView(container, owner);
    if (!entry) {
        entry = {
            ...owner,
            firstChild: container.firstChild,
            state: null,
            requests: new Set(),
            clearedAt: 0,
        };
        threadViews.set(container, entry);
    }
    const order = ++nextViewOrder;
    entry.requests.add(order);
    const isCurrent = () =>
        readView(container, owner) === entry && order >= entry.clearedAt;
    return {
        order,
        isCurrent,
        read: () => (isCurrent() ? entry.state : null),
        finish() {
            entry.requests.delete(order);
            // Coverage is needed only to arbitrate older reads still in flight,
            // never as a growing history of completed requests or tombstones.
            if (entry.state)
                entry.state.remoteCoverage = compactThreadCoverage(
                    entry.state.remoteCoverage,
                    entry.requests,
                );
        },
        clear() {
            if (!isCurrent()) return;
            container.replaceChildren();
            entry.firstChild = container.firstChild;
            entry.state = null;
            entry.clearedAt = order;
        },
        publish(markup, { prepend, ...state }) {
            if (!isCurrent()) return;
            if (!entry.state) container.replaceChildren();
            publishThread(container, markup, {
                prepend,
                previous: entry.state?.messages,
                messages: state.messages,
            });
            entry.firstChild = container.firstChild;
            entry.state = {
                ...owner,
                ...state,
                remoteCoverage: compactThreadCoverage(
                    state.remoteCoverage,
                    entry.requests,
                ),
            };
        },
    };
}
