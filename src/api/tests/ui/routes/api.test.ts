import { createDefaultRouteContext } from "../../../reuse/route-context.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createUiRoutes } from "../../../routes/ui/index.js";
import { UIRegistry } from "../../../reuse/ui-registry.js";
import { issueAccessToken } from "../../../../gateways/auth/access-tokens.js";
import { createResponseRecorder } from "../ui-routes-test-helpers.js";

test("GET /api/v1/ui/navbar-plugins returns registered navbar plugins for authenticated user", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerNavbarPlugin({
        scriptUrl: "/static/gateways/profile/navbar.js",
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const userToken = issueAccessToken("u1", "user", 60);
    const recorder = createResponseRecorder();
    const handled = await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${userToken}`,
                authorization: "Bearer " + userToken,
            },
        } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/navbar-plugins"),
    );

    assert.ok(handled);
    assert.equal(recorder.status, 200);
    const payload = JSON.parse(recorder.body);
    assert.equal(payload.data.length, 1);
    assert.equal(
        payload.data[0].scriptUrl,
        "/static/gateways/profile/navbar.js?v=development",
    );
});

test("GET /api/v1/ui/capability-providers returns navbar and standalone providers", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerNavbarPlugin({
        scriptUrl: "/static/gateways/files/provider.js",
        providesCapabilities: ["files:uiClient"],
    });
    uiRegistry.registerNavbarPlugin({
        scriptUrl: "/static/gateways/calendar/navbar.js",
    });
    uiRegistry.registerCapabilityProvider({
        scriptUrl: "/static/reuse/feedback-capabilities.js",
        providesCapabilities: ["ui:showToast"],
    });
    const route = createUiRoutes(undefined, uiRegistry);
    const userToken = issueAccessToken("u1", "user", 60);
    const recorder = createResponseRecorder();

    const handled = await route(
        {
            method: "GET",
            headers: { authorization: `Bearer ${userToken}` },
        } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/capability-providers"),
    );

    assert.ok(handled);
    assert.equal(recorder.status, 200);
    const payload = JSON.parse(recorder.body);
    assert.deepEqual(
        payload.data.map(
            (provider: { scriptUrl: string }) => provider.scriptUrl,
        ),
        [
            "/static/gateways/files/provider.js?v=development",
            "/static/reuse/feedback-capabilities.js?v=development",
        ],
    );
});

test("anonymous clients discover enabled public standalone providers that contribute only flow hooks", async () => {
    const registry = new UIRegistry();
    let enabled = true;
    registry.registerCapabilityProvider({
        scriptUrl: "/static/modules/legal/share-consent.js",
        providesCapabilities: [],
        public: true,
        isEnabled: () => enabled,
    });
    registry.registerCapabilityProvider({
        scriptUrl: "/static/modules/private/flow-hooks.js",
        providesCapabilities: [],
    });
    const route = createUiRoutes(undefined, registry);
    const discover = async () => {
        const recorder = createResponseRecorder();
        await route(
            { method: "GET", headers: {} } as never,
            recorder.res as never,
            new URL("http://localhost/api/v1/ui/capability-providers"),
        );
        assert.equal(recorder.status, 200);
        return JSON.parse(recorder.body).data.map(
            (entry: { scriptUrl: string }) => entry.scriptUrl,
        );
    };
    assert.deepEqual(await discover(), [
        "/static/modules/legal/share-consent.js?v=development",
    ]);
    enabled = false;
    assert.deepEqual(await discover(), []);
});

test("GET /api/v1/ui/capability-providers accepts scoped share guests", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerCapabilityProvider({
        scriptUrl: "/static/profile-avatar.js",
        providesCapabilities: ["ui:profileAvatarRenderer"],
    });
    let live = true;
    const context = createDefaultRouteContext({
        getCapability: <T>(name: string) =>
            (name === "share:getGuestClaims"
                ? async () =>
                      live
                          ? {
                                sub: "share:example:guest",
                                role: "user",
                                purpose: "share",
                            }
                          : null
                : undefined) as T | undefined,
    });
    const route = createUiRoutes(
        undefined,
        uiRegistry,
        undefined,
        undefined,
        undefined,
        undefined,
        context,
    );
    const guestToken = issueAccessToken("share:example:guest", "user", 60, {
        providerId: "share",
        purpose: "share",
    });
    const recorder = createResponseRecorder();

    await route(
        {
            method: "GET",
            headers: { authorization: `Bearer ${guestToken}` },
        } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/capability-providers"),
    );

    assert.equal(recorder.status, 200);
    assert.match(recorder.body, /profile-avatar/);
    live = false;
    const denied = createResponseRecorder();
    await route(
        {
            method: "GET",
            headers: { authorization: `Bearer ${guestToken}` },
        } as never,
        denied.res as never,
        new URL("http://localhost/api/v1/ui/capability-providers"),
    );
    assert.equal(denied.status, 401);
});

test("GET /api/v1/ui/page-extensions/:pageId filters extensions by access policy", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerPageExtension("dashboard", {
        id: "public",
        label: "Public",
        scriptUrl: "/static/gateways/public/dashboard.js",
    });
    uiRegistry.registerPageExtension("dashboard", {
        id: "moderator",
        label: "Moderator",
        scriptUrl: "/static/gateways/moderator/dashboard.js",
        access: { minRole: "moderator" },
    });
    uiRegistry.registerPageExtension("dashboard", {
        id: "owner",
        label: "Owner",
        scriptUrl: "/static/gateways/owner/dashboard.js",
        access: { onlyRole: "owner" },
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const adminToken = issueAccessToken("u1", "admin", 60);
    const adminRecorder = createResponseRecorder();
    await route(
        {
            method: "GET",
            headers: { authorization: "Bearer " + adminToken },
        } as any,
        adminRecorder.res as any,
        new URL("http://localhost/api/v1/ui/page-extensions/dashboard"),
    );
    const adminPayload = JSON.parse(adminRecorder.body);
    assert.deepEqual(
        adminPayload.data.map((entry: { id: string }) => entry.id),
        ["public", "moderator"],
    );

    const ownerToken = issueAccessToken("u2", "owner", 60);
    const ownerRecorder = createResponseRecorder();
    await route(
        {
            method: "GET",
            headers: { authorization: "Bearer " + ownerToken },
        } as any,
        ownerRecorder.res as any,
        new URL("http://localhost/api/v1/ui/page-extensions/dashboard"),
    );
    const ownerPayload = JSON.parse(ownerRecorder.body);
    assert.deepEqual(
        ownerPayload.data.map((entry: { id: string }) => entry.id),
        ["public", "moderator", "owner"],
    );
});

test("GET /api/v1/ui/navbar-plugins filters disabled navbar plugins", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerNavbarPlugin({
        scriptUrl: "/static/gateways/enabled/navbar.js",
        isEnabled: () => true,
    });
    uiRegistry.registerNavbarPlugin({
        scriptUrl: "/static/gateways/disabled/navbar.js",
        isEnabled: () => false,
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const userToken = issueAccessToken("u1", "user", 60);
    const recorder = createResponseRecorder();
    const handled = await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${userToken}`,
                authorization: "Bearer " + userToken,
            },
        } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/navbar-plugins"),
    );

    assert.ok(handled);
    assert.equal(recorder.status, 200);
    const payload = JSON.parse(recorder.body);
    assert.deepEqual(
        payload.data.map((plugin: { scriptUrl: string }) => plugin.scriptUrl),
        ["/static/gateways/enabled/navbar.js?v=development"],
    );
});

test("GET /api/v1/ui/navbar-plugins filters plugins by access policy", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerNavbarPlugin({
        scriptUrl: "/static/gateways/user/navbar.js",
    });
    uiRegistry.registerNavbarPlugin({
        scriptUrl: "/static/gateways/admin/navbar.js",
        access: { minRole: "admin" },
    });
    uiRegistry.registerNavbarPlugin({
        scriptUrl: "/static/gateways/owner/navbar.js",
        access: { onlyRole: "owner" },
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const adminToken = issueAccessToken("u1", "admin", 60);
    const adminRecorder = createResponseRecorder();
    await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${adminToken}`,
                authorization: "Bearer " + adminToken,
            },
        } as any,
        adminRecorder.res as any,
        new URL("http://localhost/api/v1/ui/navbar-plugins"),
    );
    const adminPayload = JSON.parse(adminRecorder.body);
    assert.deepEqual(
        adminPayload.data.map(
            (plugin: { scriptUrl: string }) => plugin.scriptUrl,
        ),
        [
            "/static/gateways/user/navbar.js?v=development",
            "/static/gateways/admin/navbar.js?v=development",
        ],
    );

    const ownerToken = issueAccessToken("u2", "owner", 60);
    const ownerRecorder = createResponseRecorder();
    await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${ownerToken}`,
                authorization: "Bearer " + ownerToken,
            },
        } as any,
        ownerRecorder.res as any,
        new URL("http://localhost/api/v1/ui/navbar-plugins"),
    );
    const ownerPayload = JSON.parse(ownerRecorder.body);
    assert.deepEqual(
        ownerPayload.data.map(
            (plugin: { scriptUrl: string }) => plugin.scriptUrl,
        ),
        [
            "/static/gateways/user/navbar.js?v=development",
            "/static/gateways/admin/navbar.js?v=development",
            "/static/gateways/owner/navbar.js?v=development",
        ],
    );
});

test("GET /api/v1/ui/navbar-plugins returns 401 for unauthenticated request", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerNavbarPlugin({
        scriptUrl: "/static/gateways/profile/navbar.js",
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const recorder = createResponseRecorder();
    await route(
        { method: "GET", headers: {} } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/navbar-plugins"),
    );

    assert.equal(recorder.status, 401);
});

test("GET /api/v1/ui/app-routes returns registered routes for authenticated user", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerSpaRoute({
        id: "messages-page",
        pattern: "^/messages(?:/[^/]+)?$",
        base: "/messages",
        scriptUrl: "/static/adapters/social/messages/app.js",
        stylesheets: ["/static/adapters/social/messages/messages.css"],
        ownerUuid: "b7bf4a0a-a07a-483e-a736-21f97d703ce6",
        componentPage: {
            labelKey: "module.messages.page_label",
            descriptionKey: "module.messages.page_description",
            modes: ["overlay", "fullscreen"],
        },
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const userToken = issueAccessToken("u1", "user", 60);
    const recorder = createResponseRecorder();
    const handled = await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${userToken}`,
                authorization: "Bearer " + userToken,
            },
        } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/app-routes"),
    );

    assert.ok(handled);
    assert.equal(recorder.status, 200);
    const payload = JSON.parse(recorder.body);
    assert.equal(payload.data.length, 1);
    assert.equal(payload.data[0].id, "messages-page");
    assert.equal(
        payload.data[0].ownerUuid,
        "b7bf4a0a-a07a-483e-a736-21f97d703ce6",
    );
    assert.deepEqual(payload.data[0].componentPage.modes, [
        "overlay",
        "fullscreen",
    ]);
});

test("component pages require a canonical owner UUID and localized metadata", () => {
    const uiRegistry = new UIRegistry();
    assert.throws(
        () =>
            uiRegistry.registerSpaRoute({
                id: "unsafe-page",
                pattern: "^/unsafe$",
                base: "/unsafe",
                scriptUrl: "/unsafe.js",
                ownerUuid: "not-a-uuid",
                componentPage: {
                    labelKey: "Unsafe Label",
                    descriptionKey: "unsafe.description",
                    modes: ["fullscreen"],
                },
            }),
        /invalid_component_page_declaration/,
    );
});

test("GET registered SPA route serves the dashboard shell on refresh", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerSpaRoute({
        id: "shares-page",
        pattern: "^/shares$",
        base: "/shares",
        scriptUrl: "/static/gateways/share/ui/app/shares/index.js",
        stylesheets: ["/static/gateways/share/ui/app/shares/index.css"],
        access: { minRole: "user" },
    });
    const route = createUiRoutes(undefined, uiRegistry);
    const userToken = issueAccessToken("u1", "user", 60);
    const recorder = createResponseRecorder();

    const handled = await route(
        {
            method: "GET",
            headers: {
                authorization: `Bearer ${userToken}`,
                cookie: `cognis_access_token=${userToken}`,
            },
        } as any,
        recorder.res as any,
        new URL("http://localhost/shares"),
    );

    assert.ok(handled);
    assert.equal(recorder.status, 200);
    assert.match(recorder.body, /<div id="app"/);
    assert.match(
        recorder.body,
        /"scriptUrl":"\/static\/gateways\/share\/ui\/app\/shares\/index\.js\?v=development"/,
    );
    assert.match(
        recorder.body,
        /href="\/static\/gateways\/share\/ui\/app\/shares\/index\.css\?v=development"/,
    );
});

test("GET public registered SPA route serves its shell without a session", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerSpaRoute({
        id: "terms-page",
        pattern: "^/terms$",
        base: "/terms",
        scriptUrl: "/static/modules/terms/ui/app.js",
        public: true,
    });
    const route = createUiRoutes(undefined, uiRegistry);
    const recorder = createResponseRecorder();

    await route(
        { method: "GET", headers: {} } as any,
        recorder.res as any,
        new URL("http://localhost/terms"),
    );

    assert.equal(recorder.status, 200);
    assert.match(recorder.body, /<div id="app"/);
    assert.match(recorder.body, /modules\/terms\/ui\/app\.js/);
    assert.match(recorder.body, /"public":true/);
    assert.match(recorder.body, /"componentPage"/);
});

test("GET auth footer plugins is public and returns enabled scripts", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerAuthFooterPlugin({
        scriptUrl: "/static/modules/terms/auth-footer.js",
    });
    const route = createUiRoutes(undefined, uiRegistry);
    const recorder = createResponseRecorder();
    await route(
        { method: "GET", headers: {} } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/auth-footer-plugins"),
    );
    assert.equal(recorder.status, 200);
    assert.deepEqual(JSON.parse(recorder.body).data, [
        {
            scriptUrl: "/static/modules/terms/auth-footer.js?v=development",
        },
    ]);
});

test("GET /api/v1/ui/app-routes filters disabled and protected routes", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerSpaRoute({
        id: "enabled-public",
        pattern: "^/messages(?:/[^/]+)?$",
        base: "/messages",
        scriptUrl: "/static/adapters/social/messages/app.js",
        isEnabled: () => true,
        public: true,
    });
    uiRegistry.registerSpaRoute({
        id: "disabled-route",
        pattern: "^/disabled$",
        base: "/disabled",
        scriptUrl: "/static/adapters/disabled/app.js",
        isEnabled: () => false,
    });
    uiRegistry.registerSpaRoute({
        id: "admin-only",
        pattern: "^/admin-only$",
        base: "/admin-only",
        scriptUrl: "/static/adapters/admin/app.js",
        access: { minRole: "admin" },
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const anonymousRecorder = createResponseRecorder();
    await route(
        { method: "GET", headers: {} } as any,
        anonymousRecorder.res as any,
        new URL("http://localhost/api/v1/ui/app-routes"),
    );
    const anonymousPayload = JSON.parse(anonymousRecorder.body);
    assert.deepEqual(
        anonymousPayload.data.map((entry: { id: string }) => entry.id),
        ["enabled-public"],
    );

    const userToken = issueAccessToken("u1", "user", 60);
    const userRecorder = createResponseRecorder();
    await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${userToken}`,
                authorization: "Bearer " + userToken,
            },
        } as any,
        userRecorder.res as any,
        new URL("http://localhost/api/v1/ui/app-routes"),
    );
    const userPayload = JSON.parse(userRecorder.body);
    assert.deepEqual(
        userPayload.data.map((entry: { id: string }) => entry.id),
        ["enabled-public"],
    );

    const adminToken = issueAccessToken("u2", "admin", 60);
    const adminRecorder = createResponseRecorder();
    await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${adminToken}`,
                authorization: "Bearer " + adminToken,
            },
        } as any,
        adminRecorder.res as any,
        new URL("http://localhost/api/v1/ui/app-routes"),
    );
    const adminPayload = JSON.parse(adminRecorder.body);
    assert.deepEqual(
        adminPayload.data.map((entry: { id: string }) => entry.id),
        ["enabled-public", "admin-only"],
    );
});

test("GET /api/v1/ui/settings-sections returns registered sections for authenticated user", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerSettingsSection({
        id: "study",
        label: "Study",
        scriptUrl: "/static/gateways/study/study-prefs.js",
        stringsBaseUrl: "/static/gateways/study/languages",
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const userToken = issueAccessToken("u1", "user", 60);
    const recorder = createResponseRecorder();
    const handled = await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${userToken}`,
                authorization: "Bearer " + userToken,
            },
        } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/settings-sections"),
    );

    assert.ok(handled);
    assert.equal(recorder.status, 200);
    const payload = JSON.parse(recorder.body);
    assert.equal(payload.data.length, 1);
    assert.equal(payload.data[0].id, "study");
    assert.equal(
        payload.data[0].scriptUrl,
        "/static/gateways/study/study-prefs.js?v=development",
    );
    assert.equal(
        payload.data[0].stringsBaseUrl,
        "/static/gateways/study/languages",
    );
});

test("GET /api/v1/ui/settings-sections filters disabled settings sections", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerSettingsSection({
        id: "enabled-section",
        label: "Enabled",
        scriptUrl: "/static/gateways/enabled/prefs.js",
        isEnabled: () => true,
    });
    uiRegistry.registerSettingsSection({
        id: "disabled-section",
        label: "Disabled",
        scriptUrl: "/static/gateways/disabled/prefs.js",
        isEnabled: () => false,
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const userToken = issueAccessToken("u1", "user", 60);
    const recorder = createResponseRecorder();
    const handled = await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${userToken}`,
                authorization: "Bearer " + userToken,
            },
        } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/settings-sections"),
    );

    assert.ok(handled);
    assert.equal(recorder.status, 200);
    const payload = JSON.parse(recorder.body);
    assert.deepEqual(
        payload.data.map((section: { id: string }) => section.id),
        ["enabled-section"],
    );
});

test("GET /api/v1/ui/settings-sections filters sections by access policy", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerSettingsSection({
        id: "user-section",
        label: "User",
        scriptUrl: "/static/gateways/user/prefs.js",
    });
    uiRegistry.registerSettingsSection({
        id: "moderator-section",
        label: "Moderator",
        scriptUrl: "/static/gateways/moderator/prefs.js",
        access: { minRole: "moderator" },
    });
    uiRegistry.registerSettingsSection({
        id: "owner-section",
        label: "Owner",
        scriptUrl: "/static/gateways/owner/prefs.js",
        access: { onlyRole: "owner" },
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const moderatorToken = issueAccessToken("u1", "moderator", 60);
    const moderatorRecorder = createResponseRecorder();
    await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${moderatorToken}`,
                authorization: "Bearer " + moderatorToken,
            },
        } as any,
        moderatorRecorder.res as any,
        new URL("http://localhost/api/v1/ui/settings-sections"),
    );
    const moderatorPayload = JSON.parse(moderatorRecorder.body);
    assert.deepEqual(
        moderatorPayload.data.map((section: { id: string }) => section.id),
        ["user-section", "moderator-section"],
    );

    const ownerToken = issueAccessToken("u2", "owner", 60);
    const ownerRecorder = createResponseRecorder();
    await route(
        {
            method: "GET",
            headers: {
                cookie: `cognis_access_token=${ownerToken}`,
                authorization: "Bearer " + ownerToken,
            },
        } as any,
        ownerRecorder.res as any,
        new URL("http://localhost/api/v1/ui/settings-sections"),
    );
    const ownerPayload = JSON.parse(ownerRecorder.body);
    assert.deepEqual(
        ownerPayload.data.map((section: { id: string }) => section.id),
        ["user-section", "moderator-section", "owner-section"],
    );
});

test("GET /api/v1/ui/settings-sections returns 401 for unauthenticated request", async () => {
    const uiRegistry = new UIRegistry();
    uiRegistry.registerSettingsSection({
        id: "study",
        label: "Study",
        scriptUrl: "/static/gateways/study/study-prefs.js",
    });
    const route = createUiRoutes(undefined, uiRegistry);

    const recorder = createResponseRecorder();
    await route(
        { method: "GET", headers: {} } as any,
        recorder.res as any,
        new URL("http://localhost/api/v1/ui/settings-sections"),
    );

    assert.equal(recorder.status, 401);
});
