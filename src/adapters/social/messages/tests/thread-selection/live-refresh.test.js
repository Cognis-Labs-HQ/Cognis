import assert from "node:assert/strict";
import test from "node:test";
import { createRenderer, message, select } from "./fixture.js";

function sequence(length) {
    return Array.from({ length }, (_, index) => message(`row-${index}`, index));
}

test("a sender avatar key change restores both placeholders without disturbing selected text", async (context) => {
    const state = createRenderer();
    context.after(state.dispose);
    state.messages = [
        message("first", 1, {
            senderId: "sender",
            senderAvatarKey: "original",
        }),
        message("second", 2, { senderHandle: "another" }),
    ];
    await state.render();
    const body = state.body("first");
    const snapshot = select(
        state.document,
        body.querySelector("strong").firstChild,
    );
    const avatars = () =>
        Array.from(
            state.container.querySelectorAll(
                '[data-message-id="first"] .messages-message-avatar, [data-message-id="first"] .messages-message-bubble-avatar',
            ),
        );
    assert.equal(avatars().length, 2);
    for (const avatar of avatars())
        avatar.replaceChildren(state.document.createElement("img"));
    const unchanged = state.container.querySelector(
        '[data-message-id="second"] .messages-message-bubble-avatar',
    );
    state.messages[0].senderAvatarKey = "replacement";
    await state.render();
    assert.equal(avatars().length, 2);
    for (const avatar of avatars()) {
        assert.equal(avatar.querySelector("img"), null);
        assert.equal(avatar.dataset.hydrated, "true");
    }
    assert.equal(
        state.container.querySelector(
            '[data-message-id="second"] .messages-message-bubble-avatar',
        ),
        unchanged,
    );
    assert.equal(state.body("first"), body);
    assert.equal(snapshot.selection.toString(), snapshot.text);
});

for (const [initial, arrivals] of [
    [10, 100],
    [80, 151],
]) {
    test(`a disjoint latest page reconnects to ${initial} prior messages before publishing`, async (context) => {
        const state = createRenderer();
        context.after(state.dispose);
        state.messages = sequence(initial);
        await state.render();
        const body = state.body(`row-${initial - 1}`);
        const snapshot = select(
            state.document,
            body.querySelector("strong").firstChild,
        );
        state.messages = sequence(initial + arrivals);
        await state.render();
        const oldest = Math.max(0, initial - 50);
        assert.deepEqual(
            Array.from(
                state.container.querySelectorAll(".messages-message-row"),
                (row) => row.dataset.messageId,
            ),
            state.messages.slice(oldest).map((record) => record.id),
        );
        assert.equal(state.body(`row-${initial - 1}`), body);
        assert.equal(snapshot.selection.toString(), snapshot.text);
        const earlier = state.container.querySelector(
            ".messages-load-earlier-btn",
        );
        if (oldest) {
            assert.equal(
                earlier.dataset.beforeTime,
                state.messages[oldest].createdAt,
            );
            await state.render({ before: earlier.dataset.beforeTime });
            assert.ok(state.body("row-0"));
        } else assert.equal(earlier, null);
        assert.equal((await state.render()).changed, false);
    });
}

test("failed gap reads leave the last continuous view available for retry", async (context) => {
    const state = createRenderer();
    context.after(state.dispose);
    state.messages = sequence(10);
    await state.render();
    const body = state.body("row-9");
    state.messages = sequence(76);
    state.intercept = async (path) =>
        path.includes("before=") ? Response.json({}, { status: 503 }) : null;
    assert.equal((await state.render()).changed, false);
    assert.equal(state.body("row-9"), body);
    assert.equal(state.body("row-75"), null);
    state.intercept = async () => null;
    await state.render();
    assert.ok(state.body("row-10"));
    assert.ok(state.body("row-75"));
    assert.equal(state.body("row-9"), body);
});

test("reader avatar identity and key changes replace only affected hydrated receipts", async (context) => {
    const state = createRenderer();
    context.after(state.dispose);
    const alice = {
        accountId: "alice",
        handle: "alice",
        displayName: "Alice",
        avatarKey: "old",
    };
    const bob = {
        accountId: "bob",
        handle: "bob",
        displayName: "Bob",
        avatarKey: "other",
    };
    state.messages = [message("first", 1, { readBy: [alice, bob] })];
    await state.render();
    const body = state.body("first");
    const snapshot = select(
        state.document,
        body.querySelector("strong").firstChild,
    );
    const receipts = () =>
        Array.from(state.container.querySelectorAll(".messages-status-avatar"));
    const [oldAlice, oldBob] = receipts();
    for (const avatar of receipts()) {
        const image = state.document.createElement("img");
        image.src = "https://example.test/hydrated";
        avatar.replaceChildren(image);
    }
    alice.avatarKey = "new";
    await state.render();
    assert.notEqual(receipts()[0], oldAlice);
    assert.equal(receipts()[0].querySelector("img"), null);
    assert.equal(receipts()[1], oldBob);
    assert.ok(oldBob.querySelector("img"));
    const newAlice = receipts()[0];
    state.messages[0].readBy = [bob, alice];
    await state.render();
    assert.deepEqual(receipts(), [oldBob, newAlice]);
    alice.avatarKey = null;
    await state.render();
    assert.equal(receipts()[0], oldBob);
    assert.notEqual(receipts()[1], newAlice);
    assert.equal(state.body("first"), body);
    assert.equal(snapshot.selection.toString(), snapshot.text);
});
