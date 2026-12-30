import test from "node:test";
import assert from "node:assert/strict";
import { tutorialHost } from "../../../../ui/reuse/tutorials/tests/fixtures/host.js";
import { registerScopedUiActions } from "../../../../ui/reuse/scoped-actions.js";
import { mountTutorialProvider } from "../../../../ui/reuse/tutorials/pages.js";
import { loadTestModule } from "../../../../tooling/reuse/test-module.ts";
import { exploreWalkthrough } from "../ui/tutorials/walkthrough.js";
import { guides } from "../ui/app/guides.js";

function fixture(context, { visible } = {}) {
    const host = tutorialHost({ role: () => "admin" });
    const controller = new AbortController();
    context.after(() => {
        controller.abort();
        host.dispose();
        delete globalThis.document;
    });
    const { ctx, document, window, api } = host;
    ctx.signal = controller.signal;
    window.location.pathname = "/study";
    const element = host.element();
    const query = (selector) =>
        !visible || visible.has(selector) ? [element] : [];
    element.querySelectorAll = query;
    document.querySelector = (selector) => query(selector)[0] ?? null;
    document.querySelectorAll = query;
    document.body = {
        ...element,
        ownerDocument: document,
        contains: (candidate) =>
            candidate === element || candidate === document.body,
        querySelectorAll: query,
    };
    document.documentElement = { lang: "en" };
    globalThis.document = document;
    const enrolled = new Set(["en", "ja"]);
    const catalogs = [];
    ctx.capabilities.contribute("session:isAuthenticated", () => true);
    ctx.capabilities.contribute("ui:scopedActions", registerScopedUiActions);
    ctx.capabilities.contribute("ui:reuse", {
        importModule: async (name) => {
            if (name === "tutorials/pages.js") return { mountTutorialProvider };
            if (name === "i18n.js")
                return {
                    createI18n: async () => ({ translate: (key) => key }),
                    extendI18n: async (base, urls) => {
                        catalogs.push(urls);
                        return base;
                    },
                };
            throw Error(name);
        },
    });
    let routes = 0;
    ctx.capabilities.contribute("study:tutorialTargets", {
        isEnrolled: (language) => enrolled.has(language),
        matchesPage: ({ pathname }) => pathname === "/study",
        route: async ({ language }) => {
            routes++;
            return `/study/explore/${language}/alphabet`;
        },
    });
    const { mountProvider } = loadTestModule(
        new URL("../ui/tutorials/provider.js", import.meta.url),
        {
            "./walkthrough.js": { exploreWalkthrough },
            "../app/guides.js": { guides },
        },
        { window, document, AbortSignal },
    );
    const register = (language, signal = controller.signal) =>
        ctx.capabilities.get("study:libraryTutorials").register({
            owner: `module.study-language-${language}`,
            id: "introduction",
            language,
            titleKey: `module.study-language-${language}.tutorial.title`,
            stringsBaseUrls: [
                `/static/modules/study-language-${language}/languages`,
            ],
            signal,
        });
    const list = async (pathname) => {
        window.location.pathname = pathname;
        return api.list({ page: { pathname } });
    };
    return {
        ...host,
        mount: () => mountProvider(ctx),
        register,
        list,
        enrolled,
        catalogs,
        routes: () => routes,
    };
}

test("language guides replace generic Explore only for an enrolled active language; overview discovery never navigates", async (context) => {
    const host = fixture(context);
    await host.mount();
    assert.deepEqual(
        (await host.list("/study/explore/en/alphabet")).map(
            (tutorial) => tutorial.id,
        ),
        ["study.library.pages:explore"],
    );
    await host.register("en");
    await host.register("ja");
    const overview = await host.list("/study");
    assert.equal(overview.length, 2);
    assert.ok(overview.every((tutorial) => tutorial.automatic === false));
    assert.equal(host.routes(), 0);
    const active = await host.list("/study/explore/ja/kanji");
    assert.deepEqual(
        active.map((tutorial) => tutorial.id),
        ["module.study-language-ja:introduction"],
    );
    assert.notEqual(active[0].automatic, false);
    assert.equal(host.routes(), 0);
    host.enrolled.delete("ja");
    assert.deepEqual(
        (await host.list("/study/explore/ja/kanji")).map(
            (tutorial) => tutorial.id,
        ),
        ["study.library.pages:explore"],
    );
    assert.ok(host.events.includes("study.library:tutorials:register"));
    assert.ok(
        host.catalogs.some(
            (urls) =>
                urls.includes("/static/modules/study-language-ja/languages") &&
                urls.includes("/static/adapters/study/library/languages"),
        ),
    );
});

test("duplicate language registrations fail without losing the guide; provider removal restores generic Explore", async (context) => {
    const host = fixture(context);
    await host.mount();
    const lifetime = new AbortController();
    await host.register("en", lifetime.signal);
    await assert.rejects(
        host.register("en"),
        /invalid_library_tutorial_language/,
    );
    assert.equal(
        (await host.list("/study/explore/en/words"))[0].id,
        "module.study-language-en:introduction",
    );
    lifetime.abort();
    assert.deepEqual(
        (await host.list("/study/explore/en/words")).map(
            (tutorial) => tutorial.id,
        ),
        ["study.library.pages:explore"],
    );
    await host.register("en");
    assert.equal(
        (await host.list("/study/explore/en/words"))[0].id,
        "module.study-language-en:introduction",
    );
});

test("empty Library views omit record actions from the visible tutorial count", async (context) => {
    for (const [pathname, id, selector, expected] of [
        [
            "/study/library/search/en",
            "search",
            "#dictionary-results",
            "search-results",
        ],
        [
            "/study/library/requests",
            "requests",
            "#study-library-requests",
            "request-status",
        ],
        [
            "/study/library/en",
            "administration",
            "[data-library-quick-search]",
            "find-records",
        ],
    ]) {
        const host = fixture(context, {
            visible: new Set([selector, ".library-browser"]),
        });
        await host.mount();
        await host.list(pathname);
        const owner =
            id === "administration"
                ? "study.library.admin"
                : "study.library.pages";
        const session = await host.api.start(`${owner}:${id}`);
        await session.ready;
        assert.equal(session.state().stepId, expected);
        assert.equal(
            session.state().total,
            1,
            "no absent record should be counted",
        );
        await session.next();
        assert.equal((await session.finished).status, "completed");
        host.dispose();
    }
});

test("opening lifetimes follow the branch without changing ordinary page openings", async (context) => {
    const host = fixture(context);
    await host.mount();
    const openings = host.ctx.capabilities.get("study:libraryTutorials");
    const target = host.element();
    const page = new AbortController();
    const branch = new AbortController();
    assert.equal(openings.openingSignal(target, page.signal), page.signal);
    await openings.bindOpening({ target, signal: branch.signal });
    const pending = openings.openingSignal(target, page.signal);
    assert.equal(pending.aborted, false);
    branch.abort();
    assert.equal(pending.aborted, true);
    assert.equal(page.signal.aborted, false);
    assert.equal(openings.openingSignal(target, page.signal), page.signal);
    const replacement = new AbortController();
    await openings.bindOpening({ target, signal: replacement.signal });
    const current = openings.openingSignal(target, page.signal);
    assert.equal(current.aborted, false);
    page.abort();
    assert.equal(current.aborted, true);
    assert.ok(host.events.includes("study.library:tutorials:bindOpening"));
});

test("language guides keep Finish on the last available Alphabet step and recheck creation on replay", async (context) => {
    const visible = new Set([".library-layer-navigation", ".library-filters"]);
    const host = fixture(context, { visible });
    await host.mount();
    await host.register("en");
    const id = "module.study-language-en:introduction";
    await host.list("/study/explore/en/alphabet");
    const session = await host.api.start(id, { firstTime: true });
    await session.ready;
    assert.equal(session.state().total, 2);
    await host.rendered.at(-1).actions.restart();
    assert.equal(session.state().stepId, "browse-a-layer");
    await session.next();
    assert.equal(session.state().stepId, "filter-and-select");
    await session.back();
    assert.equal(session.state().stepId, "browse-a-layer");
    await session.next();
    const last = host.rendered.at(-1);
    assert.equal(last.index, last.total - 1);
    assert.equal(last.disposed, false);
    assert.equal(host.window.location.pathname, "/study/explore/en/alphabet");
    await last.actions.next();
    assert.equal((await session.finished).status, "completed");

    visible.add("[data-library-create-entry]");
    await host.list("/study/explore/en/words");
    const replay = await host.api.start(id);
    await replay.ready;
    assert.equal(replay.state().total, 3);
    await replay.next();
    await replay.next();
    assert.equal(replay.state().stepId, "create-card");
    await replay.next();
    assert.equal((await replay.finished).status, "completed");
});

test("populated Alphabet stays on card details until the learner finishes or opens the card", async (context) => {
    const visible = new Set([".library-layer-navigation", ".library-filters"]);
    for (const step of exploreWalkthrough()) {
        if (step.targetScope) {
            visible.add(step.targetScope);
            visible.add(step.selector);
        }
    }
    const host = fixture(context, { visible });
    await host.mount();
    await host.register("en");
    await host.list("/study/explore/en/alphabet");
    const session = await host.api.start(
        "module.study-language-en:introduction",
    );
    await session.ready;
    await session.next();
    await session.next();
    assert.equal(session.state().stepId, "favourites-and-contributions");
    await session.next();
    const last = host.rendered.at(-1);
    assert.equal(session.state().stepId, "details-and-relationships");
    assert.equal(last.index, last.total - 1);
    assert.equal(last.disposed, false);
    await last.actions.next();
    assert.equal((await session.finished).status, "completed");
});
