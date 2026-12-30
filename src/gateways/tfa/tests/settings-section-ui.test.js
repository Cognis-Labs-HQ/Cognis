import { insertPreferredMethodId } from "../ui/method-order.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "../../../../../");
const SOURCE = readFileSync(
    resolve(ROOT, "src/gateways/tfa/ui/settings-section.js"),
    "utf8",
);

test("tfa settings render recovery codes as a separate section", () => {
    assert.match(
        SOURCE,
        /<section class="components-section settings-auth-recovery-codes">[\s\S]*id="settings-recovery-codes-btn"/,
    );
    assert.match(SOURCE, /id="settings-recovery-codes-toggle-btn"/);
    assert.match(SOURCE, /id="settings-recovery-codes-table"/);
    assert.match(
        SOURCE,
        /content-grid--two-column[\s\S]*id="available-tfa-methods"[\s\S]*id="preferred-tfa-methods"/,
    );
    assert.match(SOURCE, /class="language-table"/);
    assert.match(SOURCE, /class="drag-handle"/);
    assert.match(SOURCE, /components-section-heading/);
    assert.match(SOURCE, /components-section-body/);
    assert.match(SOURCE, /structured-content__text/);
});

test("tfa settings drag and drop uses dirty tracker", () => {
    assert.match(SOURCE, /drop-target-before/);
    assert.match(SOURCE, /drop-target-after/);
    assert.match(SOURCE, /insertPreferredMethodId/);
    assert.match(SOURCE, /pendingPreferredIds/);
    assert.match(SOURCE, /isDirtyTfa/);
    for (const targetIsAfter of [false, true]) {
        const ordered = insertPreferredMethodId({
            preferredMethodIds: ["first", "second", "third"],
            methodId: "third",
            targetRow: { getAttribute: () => "first" },
            targetIsAfter,
        });
        assert.deepEqual(
            ordered,
            targetIsAfter
                ? ["first", "third", "second"]
                : ["third", "first", "second"],
        );
    }
    assert.doesNotMatch(
        SOURCE,
        /showToast\(\s*i18n\.translate\("gateway\.tfa\.settings\.method_moved_available"\)/,
    );
});

test("tfa settings require password confirmation before removing enabled methods", () => {
    assert.match(SOURCE, /createRepromptGuard\(\{ i18n \}\)/);
    assert.match(
        SOURCE,
        /const removesEnabledMethod = \[\.\.\.currentEnabledIds\]\.some\([\s\S]*?if \(removesEnabledMethod\) \{[\s\S]*?reprompt\.runWithReprompt/,
    );
    assert.match(SOURCE, /if \(!confirmed\) return;/);
});

test("tfa required setup popup is guarded against duplicate concurrent flows", () => {
    assert.match(SOURCE, /let requiredSetupPromptActive = false;/);
    assert.match(
        SOURCE,
        /if \(signal\?\.aborted \|\| enforcingTfaSetup \|\| requiredSetupPromptActive\)\s*return;/,
    );
    assert.match(SOURCE, /requiredSetupPromptActive = true;/);
    assert.match(SOURCE, /requiredSetupPromptActive = false;/);
});

test("tfa setup maps smtp setup failures to user-facing toast messages", () => {
    assert.match(
        SOURCE,
        /email_delivery_unavailable:\s*"ui\.app\.settings\.emails_verify_unavailable"/,
    );
    assert.match(
        SOURCE,
        /primary_email_required:\s*"ui\.app\.settings\.notif_email_required_body"/,
    );
    assert.match(
        SOURCE,
        /primary_email_address_not_verified:\s*"ui\.app\.settings\.notif_email_required_body"/,
    );
    assert.match(
        SOURCE,
        /invalid_verification_code:\s*"ui\.app\.login\.tfa\.error_invalid"/,
    );
    assert.match(
        SOURCE,
        /tfa_method_enable_failed:\s*"gateway\.tfa\.settings\.setup_failed"/,
    );
    assert.match(
        SOURCE,
        /tfa_preferences_not_confirmed:\s*"gateway\.tfa\.settings\.setup_failed"/,
    );
    assert.match(
        SOURCE,
        /showToast\(resolveTranslatedTfaErrorMessage\(setup\?\.errorMessage\),/,
    );
    assert.match(
        SOURCE,
        /variant: resolveTfaErrorToastVariant\(setup\?\.errorMessage\)/,
    );
    assert.match(
        SOURCE,
        /const warningCodes = new Set\(\[\s*"primary_email_required",\s*"primary_email_address_not_verified",/,
    );
});

test("tfa setup success toast relies on the success variant icon", () => {
    assert.match(
        SOURCE,
        /showToast\(\s*i18n\.translate\("gateway\.tfa\.settings\.setup_success"\),\s*\{\s*variant: "success",/,
    );
    assert.doesNotMatch(
        SOURCE,
        /`\\u2713 \$\{i18n\.translate\("gateway\.tfa\.settings\.setup_success"\)\}`/,
    );
});

test("configured method popup uses non-secret prompt when no QR data exists", () => {
    assert.match(
        SOURCE,
        /gateway\.tfa\.settings\.method_manage_prompt_no_secret/,
    );
    assert.match(SOURCE, /qrImage\.src \|\| manualSecret/);
});

test("tfa activation only enables methods that were previously configured", () => {
    assert.match(SOURCE, /if \(method\?\.configuredAt\)/);
    assert.match(SOURCE, /return enableMethod\(method\.id\);/);
    assert.match(SOURCE, /return runTfaSetupFlow\(method\.id, button\);/);
});

test("tfa save removes failed activation methods from preferred targets", () => {
    assert.match(SOURCE, /for \(const id of \[\.\.\.workingPreferredIds\]\)/);
    assert.match(
        SOURCE,
        /const activated = await activateMethod\(method\);\s*if \(!activated\)/,
    );
    assert.match(
        SOURCE,
        /const preferredIndex =\s*workingPreferredIds\.indexOf\(id\);/,
    );
    assert.match(SOURCE, /workingPreferredIds\.splice\(preferredIndex,\s*1\)/);
    assert.doesNotMatch(SOURCE, /tfa_method_setup_incomplete/);
});

test("available TFA rows use configuration-aware activation", () => {
    assert.match(SOURCE, /const method = getAllUniqueMethods\(\)\.find/);
    assert.match(
        SOURCE,
        /const activated = await activateMethod\(method, control\);\s*if \(!activated\) return;/,
    );
});

test("tfa setup conceals manual secrets behind reusable visibility toggles", () => {
    assert.match(
        SOURCE,
        /from "\/static\/reuse\/secret-visibility-toggle\.js"/,
    );
    assert.match(SOURCE, /renderSecretVisibilityField/);
    assert.match(SOURCE, /bindSecretVisibilityToggles\(\{ root: overlay \}\)/);
    assert.match(SOURCE, /gateway\.tfa\.settings\.manual_secret_toggle/);
    assert.doesNotMatch(SOURCE, /<code class="settings-tfa-setup-code">/);
});
