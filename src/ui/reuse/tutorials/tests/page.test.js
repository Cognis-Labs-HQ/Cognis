import test from "node:test";
import assert from "node:assert/strict";
import { pageHost } from "./fixtures/page.js";
import { play, tick } from "./fixtures/host.js";

async function complete(state) {
    while (state.api.current()) {
        state.rendered.at(-1).actions.next();
        await tick();
    }
    await tick();
}

test("first visits persist completion per account, survive remounting, and offer cancellable replays", async (context) => {
    const state = pageHost(context);
    await state.owner().register(play());
    await state.api.refreshPage();
    await tick();
    assert.equal(state.api.current().firstTime, true);
    assert.equal(
        state.header.querySelector("button").attributes.get("aria-label"),
        "ui.tutorial.replay",
    );
    assert.equal(
        state.header.querySelector("button").attributes.has("title"),
        false,
    );
    await state.api.refreshPage();
    assert.equal(state.header.querySelector("button").disabled, false);
    assert.equal(await state.api.openPage(), false);
    assert.equal(state.api.current().firstTime, true);
    assert.equal(
        state.header.querySelector("button").parentElement,
        state.heading,
    );
    assert.equal(state.heading.children.length, 1);
    assert.equal(state.header.children[1], state.description);
    await complete(state);
    assert.equal(state.values.size, 1);
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    const replay = await state.api.openPage();
    await replay.ready;
    assert.equal(replay.state().firstTime, false);
    await replay.cancel();
    assert.equal((await replay.finished).status, "cancelled");
    state.page.dispose();
    state.dispose();
    const reloaded = pageHost(context, state.values);
    await reloaded.owner().register(play());
    await reloaded.api.refreshPage();
    assert.equal(reloaded.api.current(), null);
    reloaded.account("second-account");
    await reloaded.api.refreshPage();
    await tick();
    assert.equal(reloaded.api.current().firstTime, true);
    assert.deepEqual(state.errors, []);
});

test("unmatched pages and required popups defer first visits until the page is available", async (context) => {
    const state = pageHost(context);
    await state.owner().register({ ...play(), page: "/settings" });
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    state.window.location.pathname = "/settings";
    state.popup(true);
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    assert.equal(Number(Boolean(state.header.querySelector("button"))), 1);
    state.popup(false);
    await state.api.refreshPage();
    await tick();
    assert.equal(state.api.current().firstTime, true);
});

test("provider removal releases help controls and automatic sessions without persisting completion", async (context) => {
    const state = pageHost(context);
    const owner = state.owner();
    await owner.register(play());
    await state.api.refreshPage();
    await tick();
    owner.dispose();
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    assert.equal(Number(Boolean(state.header.querySelector("button"))), 0);
    assert.equal(state.values.size, 0);
    assert.ok(state.rendered.every((entry) => entry.disposed));
});

test("page entry schedules discoveries from registrations after a provider finishes mounting", async (context) => {
    const state = pageHost(context);
    state.page.connect();
    await tick();
    await state.owner().register(play());
    await tick();
    assert.equal(state.api.current().firstTime, true);
    assert.ok(state.events.includes("ui:tutorial:page"));
});

test("SPA page mount publication resumes discovery after navigation has replaced the page", async (context) => {
    const state = pageHost(context);
    await state.owner().register({ ...play(), page: "/settings" });
    state.page.connect();
    await tick();
    state.window.dispatchEvent(new Event("cognis:route-will-change"));
    state.window.location.pathname = "/settings";
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    await state.ctx.runFlow("page:mounted", { pathname: "/settings" });
    await tick();
    assert.equal(state.api.current().firstTime, true);
});

test("pending page blockers prevent automatic and replay tutorials until dismissal", async (context) => {
    const state = pageHost(context);
    await tick();
    state.window.dispatchEvent(new Event("cognis:route-will-change"));
    const dismissed = Promise.withResolvers();
    const id = "test:initialPopup";
    state.ctx.extendFlow(
        "page:ready",
        "blocking",
        { id },
        () => dismissed.promise,
    );
    context.after(() => state.ctx.removeFlowHook("page:ready", "blocking", id));
    state.page.connect();
    await state.owner().register(play());
    await state.ctx.runFlow("page:mounted", {
        pathname: state.window.location.pathname,
    });
    await state.api.refreshPage();
    assert.equal(state.readiness.isReady(), false);
    assert.equal(state.api.current(), null);
    assert.equal(await state.api.openPage(), false);
    assert.equal(state.header.querySelector("button").disabled, true);
    dismissed.resolve();
    await tick();
    await tick();
    assert.equal(state.readiness.isReady(), true);
    assert.equal(state.api.current().firstTime, true);
});

test("completed guides survive content updates and remounts for every audience and replay only on request", async (context) => {
    for (const role of ["user", "teacher", "moderator", "admin", "owner"]) {
        const first = pageHost(context, new Map(), role);
        await first.owner().register(play());
        await first.api.refreshPage();
        await complete(first);
        first.page.dispose();
        first.dispose();
        const updated = pageHost(context, first.values, role);
        await updated.owner().register({
            ...play([{ id: "revised", titleKey: "owner.revised" }]),
            titleKey: "owner.updated.title",
        });
        await updated.api.refreshPage();
        await tick();
        assert.equal(updated.api.current(), null);
        const replay = await updated.api.openPage();
        await replay.ready;
        assert.equal(replay.state().firstTime, false);
        assert.equal(replay.state().stepId, "revised");
        await complete(updated);
        await updated.api.refreshPage();
        assert.equal(updated.api.current(), null);
    }
});

test("a provider-started guide records completion before automatic page discovery resumes", async (context) => {
    const state = pageHost(context);
    const registration = await state.owner().register(play());
    const session = await registration.start({ firstTime: true });
    await session.ready;
    state.page.connect();
    await state.api.refreshPage();
    await complete(state);
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    assert.equal(state.values.size, 1);
    const replay = await state.api.openPage();
    await replay.ready;
    assert.equal(replay.state().firstTime, false);
});

test("replay controls follow the descriptor lifetime without replacing its content", async (context) => {
    const state = pageHost(context);
    await state.owner().register(play());
    await state.api.refreshPage();
    const first = state.header.querySelector("button");
    assert.ok(first);
    assert.equal(first.parentElement, state.heading);
    state.heading.remove();
    await state.api.refreshPage();
    assert.equal(state.header.querySelector("button"), undefined);
    assert.equal(state.header.children[0], state.description);
    state.header.append(state.heading);
    await state.api.refreshPage();
    const replacement = state.header.querySelector("button");
    assert.ok(replacement);
    assert.notEqual(replacement, first);
    assert.equal(state.heading.children.length, 1);
});

test("finishing one automatic guide does not start other guides on the same surface", async (context) => {
    const state = pageHost(context);
    const owner = state.owner();
    await owner.register(play());
    await state.api.refreshPage();
    await tick();
    await owner.register({ ...play(), id: "supplement" });
    await complete(state);
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    assert.equal(state.values.size, 1);
    assert.equal((await state.api.list()).length, 2);
});

test("a same-URL view change starts its own guide once and revisiting does not restart it", async (context) => {
    const state = pageHost(context);
    let section = "general";
    const owner = state.owner();
    for (const id of ["general", "datetime"])
        await owner.register({
            ...play(),
            id,
            available: () => section === id,
        });
    await state.api.refreshPage();
    await tick();
    assert.equal(state.api.current().id, "example:general");
    section = "datetime";
    state.rendered.at(-1).lost();
    await tick();
    await state.api.refreshPage();
    await tick();
    assert.equal(state.api.current().id, "example:datetime");
    section = "general";
    state.rendered.at(-1).lost();
    await tick();
    await state.api.refreshPage();
    section = "datetime";
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
});

test("supplemental guides remain discoverable through replay without starting automatically", async (context) => {
    const state = pageHost(context);
    await state.owner().register({ ...play(), automatic: false });
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    const session = await state.api.openPage();
    await session.ready;
    assert.equal(state.api.current().id, "example:intro");
    await session.dispose();
});

test("a manually selected guide cancelled after crossing a route does not auto-restart on arrival", async (context) => {
    const state = pageHost(context);
    await state.owner().register({
        ...play(),
        page: () => true,
        automatic: ({ pathname }) => pathname === "/study/explore/en/alphabet",
    });
    state.page.connect();
    await tick();
    assert.equal(state.api.current(), null);
    const session = await state.api.openPage();
    await session.ready;
    state.window.dispatchEvent(new Event("cognis:route-will-change"));
    state.window.location.pathname = "/study/explore/en/alphabet";
    await session.finished;
    await state.ctx.runFlow("page:mounted", {
        pathname: state.window.location.pathname,
    });
    await tick();
    await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    assert.equal(
        state.values.size,
        0,
        "cancellation must not record completion",
    );
    assert.deepEqual(state.errors, []);
});

test("failed completion reads defer automatic guides without a retry loop and permit explicit retry", async (context) => {
    const state = pageHost(context);
    state.failCompletionReads(new Error("tutorial_completion_load_failed"));
    await state.owner().register(play());
    await assert.rejects(state.api.refreshPage(), /completion_load_failed/);
    for (let refresh = 0; refresh < 3; refresh++) await state.api.refreshPage();
    assert.equal(state.api.current(), null);
    assert.equal(state.completionReads, 1);
    assert.equal(state.header.querySelector("button").disabled, false);
    state.failCompletionReads(undefined);
    const session = await state.api.openPage();
    await session.ready;
    assert.equal(session.state().firstTime, true);
    assert.equal(state.completionReads, 2);
});

test("provider removal during discovery leaves other tutorials available", async (context) => {
    const state = pageHost(context);
    const controller = new AbortController();
    let dispose = false;
    const owner = state.api.owner("transient", {
        signal: controller.signal,
        i18n: async () => {
            if (dispose) controller.abort();
            return { translate: (key) => key };
        },
    });
    await owner.register(play());
    await state.owner().register(play());
    dispose = true;
    const available = await state.api.list();
    assert.equal(available.length, 1);
    assert.match(available[0].id, /^example:/);
});

test("repeated page mutations report one discovery error until recovery", async (context) => {
    const state = pageHost(context);
    let fail = true;
    let mutate;
    state.window.MutationObserver = class {
        constructor(callback) {
            mutate = callback;
        }
        observe() {}
        disconnect() {}
    };
    await state.owner().register({
        ...play(),
        available: () => {
            if (fail) throw Error("discovery");
            return false;
        },
    });
    state.page.connect();
    await tick();
    for (let i = 0; i < 4; i++) {
        mutate();
        await tick();
    }
    assert.equal(state.errors.length, 1);
    fail = false;
    mutate();
    await tick();
    fail = true;
    mutate();
    await tick();
    assert.equal(state.errors.length, 2);
});
