import { NotificationTestDatabase } from "../../../api/tests/reuse/notification-test-database.js";
import {
    createRequest,
    createResponse,
} from "../../../api/tests/reuse/email-test-http.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
    GatewayRegistry,
    CapabilityStore,
    createCtx,
    runBootstrapScope,
} from "@cognis/core";
import type { NotificationEnvelope } from "../contracts/sender.js";
import { RouteRegistry } from "../../../api/reuse/route-registry.js";
import { bootstrap as bootstrapImplementation } from "../bootstrap.js";
import {
    issueAccessToken,
    createAuthContext,
} from "../../../api/tests/reuse/email-test-auth.js";

function makeResponse() {
    let status = 0;
    let payload = "";
    return createResponse({
        writeHead(code: number) {
            status = code;
        },
        end(responseBody: string) {
            payload = responseBody;
        },
        get status() {
            return status;
        },
        get payload() {
            return payload;
        },
    });
}

const adminToken = issueAccessToken("test-session", "admin", 60);

async function bootstrap(input: Parameters<typeof bootstrapImplementation>[0]) {
    const root =
        input.capabilities.require<ReturnType<typeof createCtx>>("system:ctx");
    return runBootstrapScope(root, "gateway:notify", () =>
        bootstrapImplementation(input),
    );
}

async function makeCtx() {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const db = new NotificationTestDatabase();
    const systemCtx = createCtx();
    capabilities.contribute("auth:routeContext", createAuthContext());
    capabilities.contribute("db:executor", db);
    capabilities.contribute("system:ctx", systemCtx);
    const onboardingOperations = new Map<string, unknown>();
    capabilities.contribute("auth:onboarding", {
        registerOperation(operation: { id: string }) {
            assert.equal(onboardingOperations.has(operation.id), false);
            onboardingOperations.set(operation.id, operation);
        },
    });
    return {
        gatewayRegistry,
        routeRegistry,
        capabilities,
        db: db,
        flow: systemCtx.flow,
        systemCtx,
    };
}

async function bootstrapCapture(
    context: Awaited<ReturnType<typeof makeCtx>>,
    receive: (message: NotificationEnvelope) => void,
) {
    context.capabilities.contribute("test:receiveNotification", receive);
    await runBootstrapScope(context.systemCtx, "gateway:notify", () =>
        bootstrap({
            ...context,
            adaptersRoot: path.resolve(
                "src/gateways/notify/tests/fixtures/adapters",
            ),
        }),
    );
}

test("bootstrap registers notify gateway with GatewayRegistry", async () => {
    const { gatewayRegistry, routeRegistry, capabilities, flow } =
        await makeCtx();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        flow,
    });

    const gateways = gatewayRegistry.list();
    assert.equal(gateways.length, 1);
    assert.equal(gateways[0].id, "notify");
    assert.equal(gateways[0].name, "Notification Gateway");
});

test("bootstrap works without SMTP and leaves email capabilities absent", async () => {
    const { gatewayRegistry, routeRegistry, capabilities, flow } =
        await makeCtx();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        flow,
    });

    const provision = capabilities.get<
        (accountId: string, emails: string[]) => Promise<void>
    >("notify:provisionUserEmails");
    assert.equal(provision, undefined);
    assert.equal(capabilities.has("notify:sendEmail"), false);
    assert.equal(capabilities.has("notify:getPrimaryEmail"), false);
    for (const route of routeRegistry.getHandlers())
        assert.equal(
            await route(
                createRequest({ method: "GET" }),
                makeResponse(),
                new URL("http://localhost/api/v1/notify/email-delivery"),
            ),
            false,
        );
});

test("notify dispatch resolves profile handles to canonical account IDs", async () => {
    const context = await makeCtx();
    const { capabilities } = context;
    capabilities.contribute("social:profile:identity", {
        async resolveAccountId(handle: unknown) {
            return handle === "provider-handle" ? "sso-account-id" : null;
        },
    });

    const received: Array<{ recipientUsername: string }> = [];
    await bootstrapCapture(context, (message) => received.push(message));
    const dispatch =
        capabilities.require<
            (envelope: Record<string, unknown>) => Promise<unknown>
        >("notify:dispatch");

    await dispatch({
        category: "social",
        recipientUsername: "provider-handle",
        subject: "Hello",
        body: "World",
    });

    assert.equal(received[0]?.recipientUsername, "sso-account-id");
});

for (const [role, expected] of [
    ["admin", ["u_admin", "u_owner"]],
    ["teacher", ["u_teacher"]],
    ["user", ["local-user"]],
] as const) {
    test(`role notifications deliver to immutable ${role} account IDs`, async () => {
        const context = await makeCtx();
        context.capabilities.contribute("auth:accountStore", {
            list: async () => [
                {
                    accountId: "u_admin",
                    username: "admin-handle",
                    role: "admin",
                },
                {
                    accountId: "u_owner",
                    username: "owner-handle",
                    role: "owner",
                },
                {
                    accountId: "u_teacher",
                    username: "teacher-handle",
                    role: "teacher",
                },
                {
                    accountId: "local-user",
                    username: "local-user",
                    role: "user",
                },
            ],
        });
        const received: string[] = [];
        await bootstrapCapture(context, (message) =>
            received.push(message.recipientUsername),
        );
        const dispatch = context.capabilities.require<any>(
            "notify:dispatchToRole",
        );
        const result = await dispatch(role, {
            category: "study",
            subject: "Request",
            body: "Review request",
        });
        assert.deepEqual(result.recipients, expected);
        assert.deepEqual(received, expected);
        assert.deepEqual(
            result.dispatched.map((item: any) => item.recipientUsername),
            expected,
        );
    });
}

test("bootstrap registers routes with RouteRegistry", async () => {
    const { gatewayRegistry, routeRegistry, capabilities, flow } =
        await makeCtx();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        flow,
    });

    assert.ok(
        routeRegistry.getHandlers().length >= 2,
        "Expected notification and adapter routes",
    );
});

test("GET /api/v1/gateways/notify/adapters returns empty list when no senders", async () => {
    const { gatewayRegistry, routeRegistry, capabilities, flow } =
        await makeCtx();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        flow,
    });

    const handlers = routeRegistry.getHandlers();
    const adapterHandler = handlers[handlers.length - 1];
    const req = createRequest({
        method: "GET",
        headers: { authorization: `Bearer ${adminToken}` },
    });
    const res = makeResponse();

    const handled = await adapterHandler(
        req,
        res,
        new URL("/api/v1/gateways/notify/adapters", "http://localhost"),
    );

    assert.ok(handled);
    assert.equal(res.status, 200);
    const body = JSON.parse(res.payload);
    assert.ok(Array.isArray(body.data));
});

test("gateway adapter route requires admin auth", async () => {
    const { gatewayRegistry, routeRegistry, capabilities, flow } =
        await makeCtx();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        flow,
    });

    const handlers = routeRegistry.getHandlers();
    const adapterHandler = handlers[handlers.length - 1];
    const req = createRequest({ method: "GET", headers: {} });
    const res = makeResponse();

    await adapterHandler(
        req,
        res,
        new URL("/api/v1/gateways/notify/adapters", "http://localhost"),
    );

    assert.equal(res.status, 401);
});

import { access } from "node:fs/promises";
import path from "node:path";
import { UIRegistry } from "../../../api/reuse/ui-registry.js";

test("notify gateway bootstrap registers correct static dir and admin-section.js exists on disk", async () => {
    const { gatewayRegistry, routeRegistry, capabilities, flow } =
        await makeCtx();
    const uiRegistry = new UIRegistry();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        flow,
        uiRegistry,
    });

    const staticDirectory = uiRegistry.getStaticDirectory("notify");
    assert.ok(
        staticDirectory,
        "notify gateway must register a static dir with UIRegistry",
    );

    await assert.doesNotReject(
        access(staticDirectory),
        `static dir must exist on disk: ${staticDirectory}`,
    );

    const adminSectionPath = path.join(staticDirectory, "admin-section.js");
    await assert.doesNotReject(
        access(adminSectionPath),
        `admin-section.js must exist in the registered static dir: ${adminSectionPath}`,
    );
});

test("notify gateway bootstrap registers admin section scriptUrl that resolves within static dir", async () => {
    const { gatewayRegistry, routeRegistry, capabilities, flow } =
        await makeCtx();
    const uiRegistry = new UIRegistry();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        flow,
        uiRegistry,
    });

    const sections = uiRegistry.listAdminSections();
    const notificationSection = sections.find(
        (section) => section.id === "notifications",
    );
    assert.ok(
        notificationSection,
        "notify gateway must register a 'notifications' admin section",
    );

    const staticDirectory = uiRegistry.getStaticDirectory("notify");
    assert.ok(staticDirectory, "notify gateway must register a static dir");

    const urlPrefix = "/static/gateways/notify/";
    assert.ok(
        notificationSection.scriptUrl.startsWith(urlPrefix),
        `scriptUrl must start with ${urlPrefix}, got: ${notificationSection.scriptUrl}`,
    );

    const filePart = notificationSection.scriptUrl.slice(urlPrefix.length);
    const resolvedPath = path.join(staticDirectory, filePart);
    await assert.doesNotReject(
        access(resolvedPath),
        `file referenced by scriptUrl must exist on disk: ${resolvedPath}`,
    );
});

test("notify gateway bootstrap registers broadcasts admin section scriptUrl that resolves within static dir", async () => {
    const { gatewayRegistry, routeRegistry, capabilities, flow } =
        await makeCtx();
    const uiRegistry = new UIRegistry();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        flow,
        uiRegistry,
    });

    const sections = uiRegistry.listAdminSections();
    const broadcastsSection = sections.find(
        (section) => section.id === "broadcasts",
    );
    assert.ok(
        broadcastsSection,
        "notify gateway must register a 'broadcasts' admin section",
    );

    const staticDirectory = uiRegistry.getStaticDirectory("notify");
    assert.ok(staticDirectory, "notify gateway must register a static dir");

    const urlPrefix = "/static/gateways/notify/";
    assert.ok(
        broadcastsSection.scriptUrl.startsWith(urlPrefix),
        `scriptUrl must start with ${urlPrefix}, got: ${broadcastsSection.scriptUrl}`,
    );

    const filePart = broadcastsSection.scriptUrl.slice(urlPrefix.length);
    const resolvedPath = path.join(staticDirectory, filePart);
    await assert.doesNotReject(
        access(resolvedPath),
        `file referenced by scriptUrl must exist on disk: ${resolvedPath}`,
    );
});
