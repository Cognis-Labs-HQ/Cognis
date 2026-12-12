import assert from "node:assert/strict";
import test from "node:test";
import {
    CapabilityStore,
    createCtx,
    GatewayRegistry,
    runBootstrapScope,
} from "@cognis/core";
import { RouteRegistry } from "../../../../api/reuse/route-registry.js";
import {
    InMemoryVerifyTokenStore,
    VerifyTokenService,
} from "../../../../api/reuse/verify-token.js";
import {
    InMemoryTfaStore,
    TfaCodeService,
} from "../../../../gateways/reuse/tfa-code.js";
import { createEmailVerification } from "../email/email-verification.js";
import {
    contributeEmailRegistration,
    registerEmailOnboarding,
} from "../email/onboarding.js";
import { SmtpEmailStore } from "../email/store.js";
import { NotificationTestDatabase } from "../../../../api/tests/reuse/notification-test-database.js";

interface Operation {
    id: string;
    available?: () => boolean | Promise<boolean>;
    execute(
        context: {
            accountId: string;
            assertCurrent(): Promise<void>;
        },
        input: unknown,
    ): Promise<unknown>;
}

async function fixture() {
    const system = createCtx();
    const capabilities = new CapabilityStore();
    const operations = new Map<string, Operation>();
    capabilities.contribute("auth:onboarding", {
        registerOperation(operation: Operation) {
            assert.equal(operations.has(operation.id), false);
            operations.set(operation.id, operation);
        },
    });
    capabilities.contribute("system:ctx", system);
    const database = new NotificationTestDatabase();
    capabilities.contribute("db:executor", database);
    const store = new SmtpEmailStore(database);
    await store.ensureSchema();
    const sent: Array<{
        recipientEmail: string;
        variables: Record<string, string>;
    }> = [];
    let deliver = true;
    let policy: (() => number | undefined) | undefined = () => 6;
    let sendError: Error | undefined;
    let current = true;
    let checks = 0;
    let afterCheck: (() => void) | undefined;
    const context = {
        capabilities,
        gatewayRegistry: new GatewayRegistry(),
        routeRegistry: new RouteRegistry(),
        flow: system.flow,
        adaptersRoot: "/unused",
    };
    const codes = new TfaCodeService(new InMemoryTfaStore());
    const service = createEmailVerification(
        store,
        codes,
        new VerifyTokenService(new InMemoryVerifyTokenStore()),
        {
            purpose: "notify:verification",
            canSendVerificationEmail: () => deliver,
            async sendEmail(input) {
                if (sendError) throw sendError;
                sent.push(input);
            },
        },
        undefined,
        () => policy?.(),
    );
    await runBootstrapScope(system, "adapter:notify:smtp", async () =>
        registerEmailOnboarding(
            capabilities.require("auth:onboarding"),
            service,
            () => deliver,
            () => true,
        ),
    );
    const call = async (id: string, input: unknown, accountId = "u_alice") => {
        const operation = operations.get(id);
        assert.ok(operation);
        return operation.execute(
            {
                accountId,
                async assertCurrent() {
                    checks++;
                    if (!current) throw new Error("onboarding_unauthorized");
                    afterCheck?.();
                },
            },
            input,
        );
    };
    return {
        store,
        sent,
        call,
        context,
        system,
        operations,
        setPolicy: (read: typeof policy) => {
            policy = read;
        },
        unavailable: () => {
            deliver = false;
        },
        rejectDelivery: (error: Error) => {
            sendError = error;
        },
        revoke: () => {
            current = false;
        },
        revokeAfterCheck: (target: number) => {
            afterCheck = () => {
                if (checks === target) current = false;
            };
        },
    };
}

test("SMTP registers executable self-only add and verify operations", async () => {
    const host = await fixture();
    assert.deepEqual(
        [...host.operations.keys()],
        ["notify:smtp:email:add", "notify:smtp:email:verify"],
    );
    await host.call("notify:smtp:email:add", { email: " Alice@Example.com " });
    assert.equal(host.sent[0].recipientEmail, "alice@example.com");
    assert.equal(
        (await host.store.getUserEmails("u_alice"))[0].verified,
        false,
    );
    assert.equal((await host.store.getUserEmails("u_bob")).length, 0);
    const code = host.sent[0].variables.code;
    await assert.rejects(
        host.call(
            "notify:smtp:email:verify",
            { email: "alice@example.com", code },
            "u_bob",
        ),
        { status: 422, code: "invalid_code" },
    );
    assert.deepEqual(
        await host.call("notify:smtp:email:verify", {
            email: "alice@example.com",
            code,
        }),
        { verified: true },
    );
    assert.equal((await host.store.getUserEmails("u_alice"))[0].verified, true);
    await assert.rejects(
        host.call("notify:smtp:email:verify", {
            email: "alice@example.com",
            code,
        }),
        { status: 422, code: "invalid_code" },
    );
});

test("onboarding rejects subject injection and malformed payloads before effects", async () => {
    const host = await fixture();
    for (const input of [
        null,
        [],
        {},
        { email: 4 },
        { email: " " },
        { email: "a@example.com", accountId: "u_bob" },
        { email: "a@example.com", primary: true },
    ]) {
        await assert.rejects(host.call("notify:smtp:email:add", input), {
            status: 400,
            code: "invalid_email_verification_request",
        });
    }
    assert.equal(host.sent.length, 0);
    assert.deepEqual(await host.store.getUserEmails("u_alice"), []);
});

test("onboarding preserves delivery availability, conflicts and retry code cooldown", async () => {
    const host = await fixture();
    await host.store.upsertVerifiedPrimaryEmail("u_bob", "taken@example.com");
    await assert.rejects(
        host.call("notify:smtp:email:add", { email: "taken@example.com" }),
        { status: 409, code: "email_taken" },
    );
    await host.call("notify:smtp:email:add", { email: "a@example.com" });
    const code = host.sent[0].variables.code;
    host.rejectDelivery(new Error("email_rate_limited"));
    await assert.rejects(
        host.call("notify:smtp:email:add", { email: "a@example.com" }),
        { status: 429, code: "rate_limited" },
    );
    await host.call("notify:smtp:email:verify", {
        email: "a@example.com",
        code,
    });
    await assert.rejects(
        host.call("notify:smtp:email:add", { email: "a@example.com" }),
        { status: 409, code: "already_verified" },
    );
    host.unavailable();
    assert.equal(
        await host.operations.get("notify:smtp:email:add")?.available?.(),
        false,
    );
    await assert.rejects(
        host.call("notify:smtp:email:add", { email: "b@example.com" }),
        { status: 503, code: "email_delivery_unavailable" },
    );
    assert.equal((await host.store.getUserEmails("u_alice")).length, 1);
});

test("revocation before add prevents persistence and delivery", async () => {
    const host = await fixture();
    host.revoke();
    await assert.rejects(
        host.call("notify:smtp:email:add", { email: "a@example.com" }),
        /onboarding_unauthorized/,
    );
    assert.equal(host.sent.length, 0);
    assert.deepEqual(await host.store.getUserEmails("u_alice"), []);
});

test("revocation after address persistence prevents code delivery and reports failure", async () => {
    const host = await fixture();
    host.revokeAfterCheck(1);
    await assert.rejects(
        host.call("notify:smtp:email:add", { email: "a@example.com" }),
        /onboarding_unauthorized/,
    );
    assert.equal(host.sent.length, 0);
    assert.equal((await host.store.getUserEmails("u_alice")).length, 1);
});

test("revocation before verification prevents consuming the code or verifying email", async () => {
    const host = await fixture();
    await host.call("notify:smtp:email:add", { email: "a@example.com" });
    host.revoke();
    await assert.rejects(
        host.call("notify:smtp:email:verify", {
            email: "a@example.com",
            code: host.sent[0].variables.code,
        }),
        /onboarding_unauthorized/,
    );
    assert.equal(
        (await host.store.getUserEmails("u_alice"))[0].verified,
        false,
    );
});

test("delivery failure reports persisted pending address without claiming an email was sent", async () => {
    const host = await fixture();
    host.rejectDelivery(new Error("synthetic_delivery_failure"));
    assert.deepEqual(
        await host.call("notify:smtp:email:add", { email: "a@example.com" }),
        {
            added: true,
            pendingVerification: true,
            verificationEmailFailed: true,
        },
    );
    assert.equal(
        (await host.store.getUserEmails("u_alice"))[0].verified,
        false,
    );
});

test("registration UI contributions follow SMTP bootstrap and delivery availability", async () => {
    const root = createCtx();
    root.registerFlow({
        id: "constructRegistrationUi",
        stages: ["compose-form"],
    });
    let available = true;
    const disposers: Array<() => void | Promise<void>> = [];
    await runBootstrapScope(
        root,
        "adapter:notify:smtp",
        async () =>
            contributeEmailRegistration(
                root,
                (url) => url,
                () => available,
            ),
        (dispose) => disposers.push(dispose),
    );
    const contributed = await root.flow.run("constructRegistrationUi", {
        validationMode: "email",
    });
    const integration = (
        contributed.stageResults["compose-form"][0] as {
            integrations: Array<{ onboardingOperations: string[] }>;
        }
    ).integrations[0];
    assert.deepEqual(integration.onboardingOperations, [
        "notify:smtp:email:add",
        "notify:smtp:email:verify",
    ]);
    available = false;
    await assert.rejects(
        root.flow.run("constructRegistrationUi", { validationMode: "email" }),
        /registration_verification_unavailable/,
    );
    const optional = await root.flow.run("constructRegistrationUi", {
        validationMode: "none",
    });
    assert.deepEqual(optional.stageResults["compose-form"].filter(Boolean), []);
    for (const dispose of disposers.reverse()) await dispose();
    const unloaded = await root.flow.run("constructRegistrationUi", {
        validationMode: "none",
    });
    assert.deepEqual(unloaded.stageResults["compose-form"].filter(Boolean), []);
});

test("SMTP onboarding reads current owner policy and preserves issued verification codes", async () => {
    const host = await fixture();
    for (const length of [6, 4, 10, 8]) {
        host.setPolicy(() => length);
        const email = `verify-${length}@example.test`;
        await host.call("notify:smtp:email:add", { email });
        const code = host.sent.at(-1)!.variables.code;
        assert.match(code, new RegExp(`^\\d{${length}}$`));
        host.setPolicy(() => 4);
        await host.call("notify:smtp:email:add", { email });
        assert.equal(host.sent.at(-1)!.variables.code, code);
        assert.deepEqual(
            await host.call("notify:smtp:email:verify", { email, code }),
            { verified: true },
        );
    }
});

test("SMTP onboarding rejects missing, invalid or unavailable owner policies", async () => {
    const host = await fixture();
    for (const read of [
        undefined,
        () => 0,
        () => {
            throw new Error("email_delivery_unavailable");
        },
    ]) {
        host.setPolicy(read);
        await assert.rejects(
            host.call("notify:smtp:email:add", {
                email: "pending@example.test",
            }),
            {
                code: "email_delivery_unavailable",
            },
        );
    }
    assert.equal(host.sent.length, 0);
});
