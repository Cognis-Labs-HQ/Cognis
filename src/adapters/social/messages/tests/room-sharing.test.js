import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml } from "../../../../ui/reuse/escape-html.js";
import { createDiagnosticFixture } from "../../../../tooling/reuse/diagnostic-fixture.ts";
import { loadTestModule } from "../../../../tooling/reuse/test-module.ts";

const i18n = { t: (key) => key };
const room = {
    id: "room/1",
    kind: "group",
    title: "Planning",
    members: [{ accountId: "owner", handle: "owner", role: "owner" }],
};
const ignoreFixtureEvent = () => {};
const localStorage = { getItem: () => null, setItem: ignoreFixtureEvent };
const uiContext = {
    capabilities: {
        get: () => ({
            buildMarkup: () => "",
            isUnavailable: () => false,
        }),
    },
};
const { renderThreadHeader } = loadTestModule(
    new URL("../ui/room-render.js", import.meta.url),
    {
        "/static/reuse/ui-ctx.js": { uiCtx: uiContext },
        "/static/reuse/escape-html.js": { escapeHtml },
        "/static/reuse/member-display-name.js": {
            resolveMemberDisplayName: (member) => member.handle,
        },
        "./message-utils.js": { stableJson: JSON.stringify },
    },
    { localStorage },
);

test("active group owners and classroom admins see Share Room beside Leave Room", () => {
    for (const eligibleRoom of [
        room,
        {
            ...room,
            kind: "classroom",
            avatarKey: "avatar",
            members: [{ ...room.members[0], role: "admin" }],
        },
    ]) {
        const markup = renderThreadHeader(eligibleRoom, "owner", i18n);
        assert.match(
            markup,
            /id="messages-room-share-btn"[^>]*>[^<]+<\/button>\s*<button id="messages-room-leave-btn"/,
        );
    }
    for (const otherRoom of [
        { ...room, kind: "dm" },
        { ...room, isArchived: true },
        { ...room, pendingRequest: { id: "pending" } },
        { ...room, members: [{ ...room.members[0], role: "member" }] },
        { ...room, members: [] },
    ]) {
        assert.doesNotMatch(
            renderThreadHeader(otherRoom, "owner", i18n),
            /id="messages-room-share-btn"/,
        );
    }
});

async function openSharing({ status = 200 } = {}) {
    const writes = [];
    const toasts = [];
    const header = { querySelectorAll: () => [] };
    const share = new EventTarget();
    let search;
    let options;
    let confirm;
    const elements = {
        "messages-thread-header-slot": header,
        "messages-thread-list": {},
        "messages-room-share-btn": share,
    };

    const messagesFetch = async (path, request) => {
        if (path.endsWith("/members")) {
            writes.push({ path, ...request });
            return new Response(null, { status });
        }
        return Response.json({ data: room });
    };
    const sharePorts = {
        "/static/reuse/capabilities.js": createDiagnosticFixture(),
        "./offline-client.js": { messagesFetch },
        "/static/reuse/escape-html.js": { escapeHtml },
        "/static/reuse/popup.js": {
            openPopup: (properties) => {
                options = properties;
                return new Promise((resolve) => {
                    confirm = resolve;
                });
            },
        },
        "/static/reuse/toast.js": {
            showToast: (label, { variant }) => toasts.push({ label, variant }),
        },
    };
    const sharingModule = loadTestModule(
        new URL("../ui/room-sharing.js", import.meta.url),
        {
            ...sharePorts,
            "/static/reuse/search-util/popup.js": {
                openSearchPopup: (properties) => {
                    search = properties;
                    return () => properties.onClose();
                },
            },
        },
    );
    const { createMessagesRoomState } = loadTestModule(
        new URL("../ui/room-state.js", import.meta.url),
        {
            ...sharePorts,
            "./runtime-bridges.js": {
                hydrateProfileAvatars: ignoreFixtureEvent,
            },
            "./reaction-state.js": {},
            "/static/reuse/offline-state.js": { isOffline: () => false },
            "./offline-room.js": {},
            "./file-namespaces.js": {},
            "/static/reuse/ui-ctx.js": { uiCtx: uiContext },
            "./emoji-helpers.js": {},
            "./message-render.js": { renderThread: async () => null },
            "./message-utils.js": {},
            "./room-render.js": { renderThreadHeader },
            "./room-sharing.js": sharingModule,
        },
        {
            document: {
                getElementById: (id) => elements[id],
                querySelector: () => null,
            },
            HTMLButtonElement: EventTarget,
            window: new EventTarget(),
            localStorage,
        },
    );
    const controller = new AbortController();
    const state = createMessagesRoomState({
        i18n,
        currentAccountId: "owner",
        resolveThreadRoomKey: async () => null,
        signal: controller.signal,
    });
    await state.openRoom(room.id);
    assert.match(header.innerHTML, /id="messages-room-share-btn"/);
    share.dispatchEvent(new Event("click"));
    assert.equal(search.endpoint, "/api/v1/social/messages/users/lookup");
    assert.equal(search.typeFilter, "user");
    return {
        select: (handle) => search.onSelect({ handle }),
        confirmation: () => options,
        confirm: (choice) => confirm(choice),
        switchRoom: () => state.setSelectedRoomId("other"),
        toasts,
        writes,
    };
}

test("sharing confirms the recipient and submits to the selected room membership endpoint", async () => {
    const sharing = await openSharing();
    const share = sharing.select("recipient");
    assert.deepEqual(sharing.writes, []);
    assert.equal(
        sharing.confirmation().title,
        "module.social.messages.share.room",
    );
    sharing.confirm("share");
    await share;
    assert.deepEqual(sharing.writes, [
        {
            path: "/api/v1/social/messages/rooms/room%2F1/members",
            method: "POST",
            body: '{"handle":"recipient"}',
        },
    ]);
    assert.deepEqual(sharing.toasts, [
        {
            label: "module.social.messages.share.room.success",
            variant: "success",
        },
    ]);
});

test("cancelled and stale confirmations leave membership untouched", async () => {
    for (const choice of ["cancel", "share"]) {
        const sharing = await openSharing();
        const share = sharing.select("recipient");
        if (choice === "share") sharing.switchRoom();
        sharing.confirm(choice);
        await share;
        assert.deepEqual(sharing.writes, []);
    }
});

test("an existing member and a denied share get localized feedback", async () => {
    const existing = await openSharing();
    await existing.select("owner");
    assert.deepEqual(existing.writes, []);
    assert.equal(
        existing.toasts[0].label,
        "module.social.messages.share.room.member",
    );

    const denied = await openSharing({ status: 403 });
    const share = denied.select("recipient");
    denied.confirm("share");
    await share;
    assert.deepEqual(denied.toasts, [
        { label: "module.social.messages.share.room.failed", variant: "error" },
    ]);
});
