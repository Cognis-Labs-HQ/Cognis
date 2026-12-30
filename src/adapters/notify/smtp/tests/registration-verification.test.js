import assert from "node:assert/strict";
import test from "node:test";
import { loadTestModule } from "../../../../tooling/reuse/test-module.ts";
import {
    addOnboardingEmail,
    verifyOnboardingEmail,
} from "../ui/onboarding-client.js";

function fixture({
    addResult = {},
    rejectCode = false,
    choice = "verify",
} = {}) {
    const notifications = [];
    const operations = [];
    let prompts = 0;
    let verificationAttempts = 0;
    const { completeRegistration } = loadTestModule(
        new URL("../ui/registration-verification.js", import.meta.url),
        {
            "/static/reuse/escape-html.js": { escapeHtml: String },
            "/static/reuse/toast.js": {
                showToast: (message) => notifications.push(message),
            },
            "/static/reuse/popup.js": {
                openPopup: async (options) => {
                    prompts++;
                    options.onOpen({
                        querySelector: () => ({ value: "1234567" }),
                    });
                    return choice;
                },
            },
            "./onboarding-client.js": {
                addOnboardingEmail,
                verifyOnboardingEmail,
            },
        },
    );
    return {
        operations,
        notifications,
        prompts: () => prompts,
        run: (input = {}) =>
            completeRegistration({
                values: { email: "Synthetic@Example.test" },
                i18n: { translate: (key) => key },
                async executeOnboarding(operation, values) {
                    operations.push([operation, values]);
                    if (operation === "notify:smtp:email:add") return addResult;
                    if (verificationAttempts++ === 0 && rejectCode)
                        throw Object.assign(new Error("invalid_code"), {
                            code: "invalid_code",
                        });
                    return { verified: true };
                },
                ...input,
            }),
    };
}

test("Notify retries an invalid verification code and accepts the configured length", async () => {
    const host = fixture({ rejectCode: true });
    assert.equal(await host.run(), true);
    assert.equal(host.prompts(), 2);
    assert.equal(host.notifications.length, 1);
    assert.deepEqual(host.operations, [
        ["notify:smtp:email:add", { email: "synthetic@example.test" }],
        [
            "notify:smtp:email:verify",
            { email: "synthetic@example.test", code: "1234567" },
        ],
        [
            "notify:smtp:email:verify",
            { email: "synthetic@example.test", code: "1234567" },
        ],
    ]);
});

test("Notify handles invite, dismissal, and unavailable delivery through its interaction", async () => {
    const invite = fixture();
    await invite.run({ invite: true });
    assert.deepEqual(invite.operations, []);
    const dismissed = fixture({ choice: "cancel" });
    assert.equal(await dismissed.run(), false);
    assert.equal(dismissed.operations.length, 1);
    const failed = fixture({ addResult: { verificationEmailFailed: true } });
    await assert.rejects(failed.run(), /email_delivery_failed/);
    assert.equal(failed.prompts(), 0);
});
