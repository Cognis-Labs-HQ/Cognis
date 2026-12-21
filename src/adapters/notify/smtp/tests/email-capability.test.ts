import assert from "node:assert/strict";
import test from "node:test";
import {
    CapabilityStore,
    createCtx,
    getBootstrapScope,
    runBootstrapScope,
    type BootstrapDisposer,
    type CapabilityContracts,
} from "@cognis/core";

import type {
    RegisterNotificationAction,
    SendEmailAction,
} from "../../../../gateways/notify/contracts/action-delivery.js";
import {
    createRequest,
    createResponse,
} from "../../../../api/tests/reuse/email-test-http.js";
import {
    createAuthContext,
    issueAccessToken,
} from "../../../../api/tests/reuse/email-test-auth.js";
import { NotificationTestDatabase } from "../../../../api/tests/reuse/notification-test-database.js";
import type { NotifyAdapterBootstrapCtx } from "../../../../gateways/notify/contracts/sender.js";
import { SmtpNotificationSender } from "../notification-sender.js";
import { createMockSmtpServer, smtpSuccessHandler } from "./fixtures/server.js";

async function fixture(
    testContext: import("node:test").TestContext,
    authenticated = false,
) {
    const delivered: string[] = [];
    const server = await createMockSmtpServer((socket) => {
        const index = delivered.push("") - 1;
        socket.on("data", (chunk) => {
            delivered[index] += chunk.toString();
            if (authenticated && chunk.toString().startsWith("AUTH PLAIN "))
                socket.write("235 Authentication successful\r\n");
        });
        smtpSuccessHandler(socket);
    });
    testContext.after(() => server.close());
    const sender = new SmtpNotificationSender({
        host: server.host,
        port: server.port,
        from: "sender@example.test",
        secure: "none",
        authDisabled: !authenticated,
        ...(authenticated
            ? { user: "review-user", password: "stored-review-password" }
            : {}),
    });
    const root = createCtx();
    root.registerFlow({
        id: "constructRegistrationUi",
        stages: ["compose-form"],
    });
    const operations: string[] = [];
    const policies: Array<{
        id: string;
        available(): boolean;
        validate(account: { accountId: string }): Promise<boolean>;
    }> = [];
    const capabilities = new CapabilityStore();
    capabilities.contribute("system:ctx", root);
    capabilities.contribute("db:executor", new NotificationTestDatabase());
    capabilities.contribute("auth:onboarding", {
        registerOperation(operation: { id: string }) {
            assert.ok(
                operation.id.startsWith(
                    `${getBootstrapScope(root)?.owner.slice(8)}:`,
                ),
            );
            operations.push(operation.id);
        },
    });
    capabilities.contribute("auth:userValidationModes", {
        register(policy: (typeof policies)[number]) {
            assert.equal(getBootstrapScope(root)?.owner, "adapter:notify:smtp");
            policies.push(policy);
        },
    });
    capabilities.contribute("auth:routeContext", createAuthContext());
    const cleanup: BootstrapDisposer[] = [];
    testContext.after(async () => {
        for (const dispose of cleanup.reverse()) await dispose();
    });
    const routes: Array<
        Parameters<NotifyAdapterBootstrapCtx["registerRoute"]>[0]
    > = [];
    const providers: Array<
        Parameters<NotifyAdapterBootstrapCtx["registerCapabilityProvider"]>[0]
    > = [];
    capabilities.contribute("notify:isSenderEnabled", () => true);
    capabilities.contribute(
        "notify:testSender",
        (_id: string, recipient: string, config: Record<string, unknown>) =>
            sender.test!(recipient, config),
    );
    const ctx: NotifyAdapterBootstrapCtx = {
        capabilities,
        isGatewayActive: () => true,
        registerRoute: (route) => routes.push(route),
        registerCapabilityProvider: (provider) => providers.push(provider),
        registerStaticDirectory() {},
        registerAdapterStaticDirectory() {},
        registerNavbarPlugin() {},
        resolveAssetUrl: (url) => url,
        requireAuth: () => true,
        readJson: async (): Promise<Record<string, unknown>> => ({
            to: "admin@example.test",
        }),
    };
    await runBootstrapScope(
        root,
        "adapter:notify:smtp",
        () => sender.bootstrap(ctx),
        (dispose) => cleanup.push(dispose),
    );
    return {
        sender,
        delivered,
        root,
        capabilities,
        cleanup,
        routes,
        providers,
        operations,
        policies,
        ctx,
        register: capabilities.require<RegisterNotificationAction>(
            "notify:registerEmailPurpose",
        ),
        send: capabilities.require<SendEmailAction>("notify:sendEmail"),
    };
}

test("SMTP owns staged action registration and delivery for modules and adapters", async (testContext) => {
    const host = await fixture(testContext);
    const contracts =
        host.root.requireCapability<CapabilityContracts>("system:contracts");
    for (const id of [
        "notify:emailTemplates",
        "notify:sendEmail",
        "notify:registerEmailPurpose",
        "notify:emailDeliveryPolicy",
    ])
        assert.equal(contracts.describe(id)?.owner, "adapter:notify:smtp");
    host.sender.setConfig({ codeLength: 8 });
    assert.equal(
        host.capabilities.require<() => { codeLength: number }>(
            "notify:emailDeliveryPolicy",
        )().codeLength,
        8,
    );
    const stages: string[] = [];
    for (const stage of ["validate", "render", "enqueue"])
        host.root.flow.extend(
            "smtp:sendEmail",
            stage,
            { id: `test:${stage}`, order: 100 },
            () => {
                stages.push(stage);
            },
        );
    let called = 0;
    const purpose = await runBootstrapScope(
        host.root,
        "module:example",
        () =>
            host.register("digest", (variables) => {
                called++;
                return {
                    subject: variables.subject,
                    body: variables.body,
                    actionUrl: "https://example.test/action",
                    actionLabel: "Continue",
                };
            }),
        (dispose) => host.cleanup.push(dispose),
    );
    assert.equal(purpose, "module:example:digest");
    const receipt = await host.send({
        purpose,
        recipientEmail: "person@example.test",
        variables: { subject: "Hello", body: "Body" },
    });
    assert.equal(called, 1);
    assert.deepEqual(stages, ["validate", "render", "enqueue"]);
    assert.equal(receipt.subject, "Hello");
    assert.equal(receipt.purpose, purpose);
    await host.sender.send({
        purpose,
        category: "test",
        recipientUsername: "person",
        recipientEmail: "second@example.test",
        subject: "Direct",
        body: "Body",
    });
    assert.equal(host.root.getCapability("notify:sendEmail"), host.send);
    assert.equal(
        host.root.isPublicCapability("notify:registerEmailPurpose"),
        true,
    );
    await assert.rejects(
        host.register("late", () => ({ subject: "", body: "" })),
        /bootstrap_registration_closed/,
    );
    await assert.rejects(
        runBootstrapScope({}, "module:other", () =>
            host.register("wrongRoot", () => ({ subject: "", body: "" })),
        ),
        /bootstrap_registration_closed/,
    );
    await assert.rejects(
        runBootstrapScope(host.root, "module:other", () =>
            host.register("invalid", undefined as never),
        ),
        /smtp_purpose_invalid/,
    );
    await assert.rejects(
        host.send({
            purpose: "unknown",
            recipientEmail: "person@example.test",
            variables: {},
        }),
        /smtp_purpose_unregistered/,
    );
});

test("SMTP rejects action callbacks that finish after their owner is disabled and restores registration on activation", async (testContext) => {
    const host = await fixture(testContext);
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
        release = resolve;
    });
    const disposers: BootstrapDisposer[] = [];
    const purpose = await runBootstrapScope(
        host.root,
        "adapter:test:mail",
        () =>
            host.register("delayed", async () => {
                await ready;
                return { subject: "Late", body: "Body" };
            }),
        (dispose) => disposers.push(dispose),
    );
    const pending = host.send({
        purpose,
        recipientEmail: "person@example.test",
        variables: {},
    });
    await disposers[0]();
    await disposers[0].reactivate!();
    release();
    await assert.rejects(pending, /smtp_purpose_unregistered/);
    assert.equal(host.sender.listQueue().length, 0);
    host.cleanup.push(disposers[0]);
    const receipt = await host.send({
        purpose,
        recipientEmail: "person@example.test",
        variables: {},
    });
    assert.ok(receipt.notificationId);
});

test("SMTP adapter owns its authenticated test route", async (testContext) => {
    const host = await fixture(testContext);
    let status = 0;
    const response = {
        writeHead: (code: number) => {
            status = code;
        },
        end: () => {},
    };
    assert.equal(
        await host.routes.at(-1)!(
            { method: "POST" } as never,
            response as never,
            new URL(
                "http://localhost/api/v1/gateways/notify/adapters/smtp/test",
            ),
        ),
        true,
    );
    assert.equal(status, 200);
    assert.equal(
        host.sender.listQueue()[0]?.purpose,
        "adapter:notify:smtp:test",
    );
    assert.equal(host.sender.listQueue()[0]?.status, "sent");
});

test("queued messages use recipient preferences and module factory options", async (testContext) => {
    const host = await fixture(testContext);
    host.capabilities.contribute(
        "notify:getAccountIdByEmail",
        async (email: string) =>
            email === "dark@example.test" ? "dark-user" : null,
    );
    host.capabilities.contribute("preferences:store", {
        get: async (id: string, key: string) => {
            assert.equal(id, "dark-user");
            assert.equal(key, "ui-preferences");
            return JSON.stringify({ mode: "dark" });
        },
    });
    const purpose = await runBootstrapScope(host.root, "module:example", () =>
        host.register(
            "report",
            () => ({ subject: "Report", body: "Summary" }),
            {
                factory: "digest",
                options: { brandName: "Example", heading: "Updates" },
            },
        ),
    );
    for (const recipientEmail of [
        "dark@example.test",
        "unknown@example.test",
    ]) {
        const receipt = await host.send({
            purpose,
            recipientEmail,
            variables: {},
        });
        await host.sender.waitForEmail(purpose, receipt.notificationId);
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(host.delivered.length, 2);
    assert.match(host.delivered[0], /#0a1628/);
    assert.match(host.delivered[1], /#e8eef9/);
    assert.match(host.delivered[0], /Example/);
    assert.match(host.delivered[0], /Updates/);
});

test("SMTP diagnostic delivery works while disabled and retains concealed credentials", async (testContext) => {
    const host = await fixture(testContext, true);
    host.sender.setDeliveryEnabled(false);
    host.capabilities.contribute("notify:isSenderEnabled", () => false);
    host.ctx.readJson = async () => ({
        to: "diagnostic@example.test",
        config: { password: "" },
    });
    let status = 0;
    await host.routes.at(-1)!(
        { method: "POST" } as never,
        {
            writeHead: (code: number) => {
                status = code;
            },
            end: () => {},
        } as never,
        new URL("http://localhost/api/v1/gateways/notify/adapters/smtp/test"),
    );
    assert.equal(status, 200);
    assert.ok(
        host.delivered
            .join("")
            .includes(
                "AUTH PLAIN " +
                    Buffer.from(
                        "\0review-user\0stored-review-password",
                    ).toString("base64"),
            ),
    );
    assert.equal(
        host.sender.getConfiguredSecretFields().includes("password"),
        true,
    );
    await assert.rejects(
        host.send({
            purpose: "adapter:notify:smtp:test",
            recipientEmail: "normal@example.test",
            variables: {},
        }),
        /smtp_sender_disabled/,
    );
});

test("SMTP owns normalized defaults, bounds and revocable policy availability", async (context) => {
    const host = await fixture(context);
    const policy = host.capabilities.require<() => { codeLength: number }>(
        "notify:emailDeliveryPolicy",
    );
    assert.equal(policy().codeLength, 6);
    for (const [input, expected] of [
        [4, 4],
        [10, 10],
        [12, 10],
        [0, 4],
        [8.5, 8],
        [Number.NaN, 6],
    ]) {
        const normalized = host.sender.normalizeConfig({ codeLength: input });
        assert.equal(normalized.codeLength, expected);
        host.sender.setConfig(normalized);
        assert.equal(policy().codeLength, expected);
    }
    host.capabilities.contribute("notify:isSenderEnabled", () => false);
    assert.throws(policy, /email_delivery_unavailable/);
    host.capabilities.contribute("notify:isSenderEnabled", () => true);
    host.sender.setConfig({ host: "" });
    assert.throws(policy, /email_delivery_unavailable/);
    host.sender.setConfig({ host: "synthetic.invalid" });
    for (const dispose of host.cleanup) await dispose();
    assert.throws(policy, /email_delivery_unavailable/);
});

test("versioned bounded delivery reuses the staged SMTP flow and reports final transport status", async (testContext) => {
    const host = await fixture(testContext);
    const contracts =
        host.root.requireCapability<CapabilityContracts>("system:contracts");
    assert.equal(
        contracts.describe("notify:deliverEmail")?.owner,
        "adapter:notify:smtp",
    );
    const deliver = contracts.resolve<
        import("../../../../gateways/notify/contracts/action-delivery.js").DeliverEmailAction
    >("notify:deliverEmail", 1);
    const purpose = await runBootstrapScope(
        host.root,
        "module:synthetic-bounded",
        () =>
            host.register("code", (variables) => ({
                subject: "Synthetic",
                body: variables.code,
            })),
        (dispose) => host.cleanup.push(dispose),
    );
    const stages: string[] = [];
    for (const stage of ["validate", "render", "enqueue"])
        host.root.flow.extend(
            "smtp:sendEmail",
            stage,
            { id: `bounded:${stage}`, order: 100 },
            () => {
                stages.push(stage);
            },
        );
    const controller = new AbortController();
    const delivery = await deliver({
        purpose,
        recipientEmail: "bounded@example.test",
        variables: { code: "123456" },
        signal: controller.signal,
        expiresAt: Date.now() + 300000,
    });
    assert.deepEqual(stages, ["validate", "render", "enqueue"]);
    assert.notEqual(delivery.receipt.status, "failed");
    assert.equal((await delivery.completion).status, "sent");
    const deferred = await deliver({
        purpose,
        recipientEmail: "bounded@example.test",
        variables: { code: "654321" },
        signal: controller.signal,
        expiresAt: Date.now() + 300000,
    });
    assert.equal(deferred.receipt.status, "waiting_rate_limit");
    controller.abort();
    assert.equal((await deferred.completion).error, "smtp_delivery_cancelled");
});

test("SMTP supplies email identity and routes through its bootstrap lifetime", async (testContext) => {
    const host = await fixture(testContext);
    const { capabilities, root } = host;
    const provision = capabilities.require<
        (accountId: string, emails: string[]) => Promise<void>
    >("notify:provisionUserEmails");
    const verify = capabilities.require<
        (accountId: string, email: string) => Promise<void>
    >("notify:upsertVerifiedPrimaryEmail");
    const [policy] = host.policies;
    assert.equal(policy.id, "email");
    assert.equal(policy.available(), true);
    await provision("ldap:learner", ["learner@example.test"]);
    assert.equal(await policy.validate({ accountId: "ldap:learner" }), false);
    await verify("ldap:learner", "learner@example.test");
    assert.equal(await policy.validate({ accountId: "ldap:learner" }), true);
    assert.deepEqual(host.operations, [
        "notify:smtp:email:add",
        "notify:smtp:email:verify",
    ]);
    assert.equal(host.providers[0].isEnabled?.(), true);

    const responseToAvailability = async (authorization?: string) => {
        let status = 0;
        let body = "";
        for (const route of host.routes) {
            if (
                await route(
                    createRequest({
                        method: "GET",
                        headers: { authorization },
                    }),
                    createResponse({
                        writeHead(code) {
                            status = code;
                        },
                        end(payload) {
                            body = payload;
                        },
                    }),
                    new URL("http://localhost/api/v1/notify/email-delivery"),
                )
            )
                break;
        }
        return { status, body };
    };
    assert.equal((await responseToAvailability()).status, 401);
    const authorization = `Bearer ${issueAccessToken("ldap:learner", "user", 60)}`;
    const response = await responseToAvailability(authorization);
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.body), { data: { available: true } });

    const constructRegistrationUi = () =>
        root.flow.run("constructRegistrationUi", { validationMode: "none" });
    assert.ok(
        (await constructRegistrationUi()).stageResults["compose-form"][0],
    );
    for (const dispose of [...host.cleanup].reverse()) await dispose();
    assert.equal(capabilities.has("notify:getPrimaryEmail"), false);
    assert.equal(root.hasCapability("notify:sendEmail"), false);
    assert.equal(host.providers[0].isEnabled?.(), false);
    assert.equal((await responseToAvailability(authorization)).status, 0);
    assert.deepEqual(
        (await constructRegistrationUi()).stageResults["compose-form"],
        [],
    );
    for (const dispose of host.cleanup) await dispose.reactivate?.();
    assert.equal(capabilities.has("notify:getPrimaryEmail"), true);
    assert.equal(root.hasCapability("notify:sendEmail"), true);
    assert.equal(host.providers[0].isEnabled?.(), true);
    assert.equal(await policy.validate({ accountId: "ldap:learner" }), true);
});

test("diagnostic retries return a wait time without queueing another test or blocking a different address", async (context) => {
    const host = await fixture(context);
    const route = host.routes.at(-1)!;
    const send = async (recipient: string) => {
        host.ctx.readJson = async () => ({ to: recipient });
        let status = 0;
        let headers: Record<string, string> = {};
        let payload = "";
        await route(
            { method: "POST" } as never,
            {
                writeHead(code: number, values: Record<string, string>) {
                    status = code;
                    headers = values;
                },
                end(body: string) {
                    payload = body;
                },
            } as never,
            new URL(
                "http://localhost/api/v1/gateways/notify/adapters/smtp/test",
            ),
        );
        return { status, headers, body: JSON.parse(payload) };
    };
    const first = await send("a@example.test");
    assert.equal(first.status, 200);
    assert.equal(first.headers["RateLimit-Reset"], "15");
    const retry = await send(" A@EXAMPLE.TEST ");
    assert.equal(retry.status, 429);
    assert.equal(retry.body.error.code, "rate_limited");
    assert.ok(Number(retry.headers["Retry-After"]) > 0);
    assert.equal(
        Number(retry.headers["Retry-After"]),
        retry.body.error.retryAfterSeconds,
    );
    assert.equal((await send("b@example.test")).status, 200);
    assert.equal(host.delivered.length, 2);
    assert.deepEqual(
        host.sender.listQueue().map((item) => item.status),
        ["sent", "sent"],
    );
});

test("interactive email actions report a real delivery and reject a duplicate before enqueue", async (context) => {
    const host = await fixture(context);
    const purpose = await runBootstrapScope(host.root, "module:example", () =>
        host.register("code", (variables) => ({
            subject: "Code",
            body: variables.code,
        })),
    );
    const request = {
        purpose,
        interactive: true,
        recipientEmail: "person@example.test",
        variables: { code: "123456" },
    };
    const receipt = await host.send(request);
    assert.equal(receipt.status, "sent");
    assert.equal(receipt.cooldownSeconds, 15);
    await assert.rejects(
        host.send({ ...request, variables: { code: "987654" } }),
        { message: "email_rate_limited" },
    );
    assert.equal(host.sender.listQueue().length, 1);
    assert.equal(host.delivered.length, 1);
});

test("interactive requests reserve the recipient before rendering and release it on failure", async (context) => {
    const host = await fixture(context);
    const started = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    let renders = 0;
    const purpose = await runBootstrapScope(host.root, "module:example", () =>
        host.register("held", async () => {
            if (++renders === 1) {
                started.resolve();
                await gate.promise;
                throw new Error("render_failed");
            }
            return { subject: "Code", body: "Retry" };
        }),
    );
    const request = {
        purpose,
        interactive: true,
        recipientEmail: "person@example.test",
        variables: {},
    };
    const first = assert.rejects(host.send(request), /render_failed/);
    await started.promise;
    try {
        await assert.rejects(
            host.send({ ...request, recipientEmail: " PERSON@EXAMPLE.TEST " }),
            { message: "email_rate_limited", retryAfterSeconds: 1 },
        );
        assert.equal(renders, 1);
    } finally {
        gate.resolve();
        await first;
    }
    assert.equal((await host.send(request)).status, "sent");
    assert.equal(host.delivered.length, 1);
});

test("an administrator can poll a delayed SMTP test without repeating the configuration", async (context) => {
    const host = await fixture(context);
    const route = host.routes.at(-1)!;
    const auth = createAuthContext();
    host.capabilities.contribute("auth:getAuthClaims", auth.getAuthClaims);
    const token = issueAccessToken("admin", "admin", 60);
    const other = issueAccessToken("other", "admin", 60);
    const gate = Promise.withResolvers<void>();
    let sends = 0;
    host.sender.test = async (recipient) => {
        assert.equal(recipient, "test@example.test");
        sends++;
        await gate.promise;
    };
    const request = async (
        body: Record<string, unknown>,
        credential = token,
    ) => {
        host.ctx.readJson = async () => body;
        let payload = "";
        const res = createResponse({
            writeHead() {},
            end(data: string) {
                payload = data;
            },
        });
        await route(
            createRequest({
                method: "POST",
                headers: {
                    prefer: "respond-async",
                    authorization: "Bearer " + credential,
                },
            }),
            res,
            new URL(
                "http://localhost/api/v1/gateways/notify/adapters/smtp/test",
            ),
        );
        return { status: res.statusCode, ...JSON.parse(payload) };
    };
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const pending = request({
        to: "test@example.test",
        config: { password: "private" },
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    context.mock.timers.tick(10000);
    const first = await pending;
    assert.equal(first.status, 202);
    assert.deepEqual(Object.keys(first.data), ["operationId"]);
    assert.equal((await request(first.data, other)).status, 404);
    gate.resolve();
    assert.equal((await request(first.data)).data.sent, true);
    assert.equal(sends, 1);
});
