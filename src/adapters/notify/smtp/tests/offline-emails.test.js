import { requestDelivery } from "../../../../ui/reuse/delivery-request.js";
import test from "node:test";
import assert from "node:assert/strict";
import { isEmailDeliveryAvailable } from "../ui/email-delivery.js";
import { loadTestModule } from "../../../../tooling/reuse/test-module.ts";
import { createOfflineClientFixture } from "../../../../tooling/reuse/offline-client-fixture.js";

function clientFor(fixture) {
    return loadTestModule(
        new URL("../ui/email-client.js", import.meta.url),
        {
            "/static/reuse/delivery-request.js": { requestDelivery },
            ...fixture.imports,
            "./email-delivery.js": {
                isEmailDeliveryAvailable: async () => true,
            },
            "/static/reuse/trusted-domains.js": {
                loadTrustedDomains: async () => ["example.org"],
            },
        },
        fixture.globals,
    );
}
const root = "/api/v1/notify/users/learner/emails";

test("email settings prepare without a visit, project queued changes and replay in order", async (context) => {
    const requests = [];
    let emails = [
        { email: "first@example.org", primary: true, verified: true },
        { email: "other@example.org", primary: false, verified: true },
    ];
    const fixture = createOfflineClientFixture(async (path, options = {}) => {
        requests.push({ path, method: options.method ?? "GET" });
        if (!options.method || options.method === "GET")
            return Response.json({ data: emails });
        if (options.method === "POST")
            emails.push({
                email: JSON.parse(options.body).email,
                primary: false,
                verified: false,
            });
        if (options.method === "PUT")
            emails = emails.map((entry) => ({
                ...entry,
                primary: path.includes(encodeURIComponent(entry.email)),
            }));
        if (options.method === "DELETE")
            emails = emails.filter(
                (entry) => !path.endsWith(encodeURIComponent(entry.email)),
            );
        return Response.json({ data: { updated: true } });
    });
    context.after(() => fixture.controller.abort());
    const client = clientFor(fixture);
    client.mountProvider(fixture.ctx);
    fixture.ctx.extendFlow(
        "authenticate-session",
        "resolve-session",
        { id: "test:emailSession" },
        () => ({ authenticated: true }),
    );
    await fixture.ctx.runFlow("authenticate-session", {});
    for (let i = 0; i < 30 && !requests.length; i++)
        await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    fixture.disconnect();
    assert.deepEqual(await client.emailTrustedDomains(), ["example.org"]);
    assert.equal(
        (await (await client.emailRequest(root)).json()).data.length,
        2,
    );
    const before = requests.length;
    await client.emailRequest(root, {
        method: "POST",
        body: JSON.stringify({ email: "new@example.org" }),
    });
    await client.emailRequest(root + "/other%40example.org/primary", {
        method: "PUT",
    });
    await client.emailRequest(root + "/first%40example.org", {
        method: "DELETE",
    });
    const pending = (await (await client.emailRequest(root)).json()).data;
    assert.deepEqual(
        pending.map(({ email }) => email),
        ["other@example.org", "new@example.org"],
    );
    assert.equal(pending[0].primary, true);
    assert.equal(pending[1].verified, false);
    assert.equal(requests.length, before);
    await assert.rejects(
        client.emailRequest(root + "/new%40example.org/verify", {
            method: "POST",
            body: '{"code":"123456"}',
        }),
        /offline_operation_unavailable/,
    );
    assert.equal((await fixture.outbox.pending("notify.emails")).length, 3);
    fixture.reconnect();
    assert.equal((await fixture.outbox.flush()).sent, 3);
    assert.deepEqual(
        requests
            .slice(before)
            .filter(({ method }) => method !== "GET")
            .map(({ method }) => method),
        ["POST", "PUT", "DELETE"],
    );
    fixture.disconnect();
    assert.deepEqual(
        (await (await client.emailRequest(root)).json()).data.map(
            ({ email }) => email,
        ),
        ["other@example.org", "new@example.org"],
    );
    fixture.changeAccount("another");
    await assert.rejects(client.emailRequest(root), /email_account_mismatch/);
    await assert.rejects(
        client.emailRequest("/api/v1/notify/users/another/emails"),
        /offline_read_unavailable/,
    );
});

test("Notify's scoped administration methods own email discovery, resend and SMTP availability and stop on disposal", async (context) => {
    const requests = [];
    const fixture = createOfflineClientFixture(async (path, options = {}) => {
        requests.push({ path, method: options.method ?? "GET" });
        return Response.json({
            data: [
                { email: "other@example.org", primary: true, verified: false },
            ],
        });
    });
    context.after(() => fixture.controller.abort());
    clientFor(fixture).mountProvider(fixture.ctx);
    const client = fixture.ctx.capabilities.get("notify:emailClient");
    assert.equal(await client.emailAvailable(), true);
    const emails = await client.listUserEmails({ accountId: "other" });
    assert.equal(emails[0].email, "other@example.org");
    assert.equal(
        (
            await client.resendUserEmail({
                accountId: "other",
                email: emails[0].email,
            })
        ).status,
        200,
    );
    assert.deepEqual(requests, [
        { path: "/api/v1/notify/users/other/emails", method: "GET" },
        {
            path: "/api/v1/notify/users/other/emails/other%40example.org/resend",
            method: "POST",
        },
    ]);
    assert.equal((await fixture.outbox.pending("notify.emails")).length, 0);
    fixture.disconnect();
    await assert.rejects(
        client.resendUserEmail({ accountId: "other", email: emails[0].email }),
        /offline_operation_unavailable/,
    );
    assert.equal(requests.length, 2);
    fixture.controller.abort();
    await assert.rejects(client.listUserEmails({ accountId: "other" }), {
        name: "AbortError",
    });
    await assert.rejects(client.emailAvailable(), { name: "AbortError" });
    assert.equal(requests.length, 2);
});

test("an unavailable email provider does not block the rest of the page", async () => {
    for (const status of [404, 503]) {
        const available = await isEmailDeliveryAvailable(
            async () => new Response(null, { status }),
        );
        assert.equal(available, false);
    }
});

test("online verification polls before snapshot refresh and preserves cooldown headers", async (context) => {
    const calls = [];
    const fixture = createOfflineClientFixture(async (path, options = {}) => {
        if (!options.method || options.method === "GET") {
            calls.push("refresh");
            return Response.json({ data: [] });
        }
        assert.equal(options.headers.prefer, "respond-async");
        const body = options.body ? JSON.parse(options.body) : {};
        calls.push(body);
        if (!body.operationId)
            return Response.json(
                { data: { operationId: "handle" } },
                { status: 202 },
            );
        if (path.endsWith("/resend"))
            return Response.json(
                { error: { code: "rate_limited" } },
                { status: 429, headers: { "Retry-After": "9" } },
            );
        return Response.json(
            { data: { pendingVerification: true, watchToken: "token" } },
            { status: 201, headers: { "RateLimit-Reset": "15" } },
        );
    });
    context.after(() => fixture.controller.abort());
    const client = clientFor(fixture);
    client.mountProvider(fixture.ctx);
    const email = "person@example.test";
    const added = await client.emailRequest(root, {
        method: "POST",
        body: JSON.stringify({ email }),
    });
    assert.equal(added.status, 201);
    assert.equal(added.headers.get("RateLimit-Reset"), "15");
    assert.equal((await added.json()).data.watchToken, "token");
    const retry = await client.emailRequest(
        root + "/" + encodeURIComponent(email) + "/resend",
        { method: "POST" },
    );
    assert.equal(retry.status, 429);
    assert.equal(retry.headers.get("Retry-After"), "9");
    assert.deepEqual(calls, [
        { email },
        { operationId: "handle" },
        "refresh",
        {},
        { operationId: "handle" },
    ]);
    assert.equal((await fixture.outbox.pending("notify.emails")).length, 0);
});

for (const origin of ["settings", "users", "provider"]) {
    test(`resend polling stops on ${origin} disposal`, async (context) => {
        const lifetime = new AbortController();
        let posts = 0;
        const fixture = createOfflineClientFixture(
            async (path, options = {}) => {
                if (options.method !== "POST")
                    return Response.json({ data: [] });
                posts++;
                if (posts > 1) throw new Error("unexpected_continuation");
                (origin === "provider" ? fixture.controller : lifetime).abort();
                return Response.json(
                    { data: { operationId: "fixture" } },
                    { status: 202 },
                );
            },
        );
        context.after(() => fixture.controller.abort());
        const module = clientFor(fixture);
        module.mountProvider(fixture.ctx);
        const client = fixture.ctx.capabilities.get("notify:emailClient");
        const signal = lifetime.signal;
        await assert.rejects(
            origin === "users"
                ? client.resendUserEmail({
                      accountId: "other",
                      email: "other@example.org",
                      signal,
                  })
                : module.emailRequest(root + "/person%40example.org/resend", {
                      method: "POST",
                      signal,
                  }),
            { name: "AbortError" },
        );
        assert.equal(posts, 1);
    });
}
