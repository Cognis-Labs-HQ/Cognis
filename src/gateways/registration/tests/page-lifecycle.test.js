import test from "node:test";
import assert from "node:assert/strict";
import { mountRegistrationPage } from "./reuse/registration-page.js";

async function settleUntil(predicate) {
    for (let attempt = 0; attempt < 50 && !predicate(); attempt++)
        await new Promise((resolve) => setImmediate(resolve));
    assert.equal(predicate(), true);
}

test("actual register mount closes its verification popup and revokes on navigation", async () => {
    const host = await mountRegistrationPage();
    assert.deepEqual(host.stringCatalogs, [
        "/fixture/account-catalog",
        "/static/gateways/registration/languages",
    ]);
    const running = host.form.handlers.submit({ preventDefault() {} });
    await settleUntil(() => host.popups.length === 1);
    assert.equal(host.popups[0].signal.aborted, false);
    host.controller.abort();
    await running;
    assert.equal(host.popups[0].closed, true);
    assert.equal(host.popups[0].signal.aborted, true);
    assert.deepEqual(
        host.onboardingCalls.map(({ operation, credential }) => [
            operation,
            credential,
        ]),
        [["verification-fixture:begin", "synthetic-only"]],
    );
    assert.deepEqual(
        new Set(host.completedCredentials),
        new Set(["synthetic-only"]),
    );
    assert.equal(host.timers.length, 0);
});

test("actual register mount blocks submission after declared field factory failure", async () => {
    const host = await mountRegistrationPage({ fieldFailure: true });
    await host.form.handlers.submit?.({ preventDefault() {} });
    assert.deepEqual(host.accountCreations, []);
    assert.ok(
        host.toasts.some(
            ([message]) => message === "ui.app.register.error.form_unavailable",
        ),
    );
    host.controller.abort();
});

for (const descriptor of [
    { id: "consent", scriptUrl: "", onboardingOperations: ["consent:record"] },
    {
        id: "",
        scriptUrl: "synthetic:consent",
        onboardingOperations: ["consent:record"],
    },
    {
        id: "consent",
        scriptUrl: null,
        onboardingOperations: ["consent:record"],
    },
    {
        id: 42,
        scriptUrl: "synthetic:consent",
        onboardingOperations: ["consent:record"],
    },
]) {
    test(`actual configuration response with malformed declared provider blocks signup (${JSON.stringify(descriptor)})`, async () => {
        const host = await mountRegistrationPage({
            registrationDescriptors: [descriptor],
        });
        await host.form.handlers.submit?.({ preventDefault() {} });
        assert.deepEqual(host.accountCreations, []);
        assert.ok(
            host.toasts.some(
                ([message]) =>
                    message === "ui.app.register.error.form_unavailable",
            ),
        );
        host.controller.abort();
    });
}

test("a taken username produces a specific toast before account creation or onboarding", async () => {
    const host = await mountRegistrationPage({
        usernameError: "username_taken",
    });
    await host.form.handlers.submit({ preventDefault() {} });
    assert.deepEqual(host.accountCreations, []);
    assert.deepEqual(host.popups, []);
    assert.equal(
        host.toasts.at(-1)?.[0],
        "ui.app.register.error.username_taken",
    );
    host.controller.abort();
});
