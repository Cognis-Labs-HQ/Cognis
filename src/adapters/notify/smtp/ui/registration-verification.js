import { escapeHtml } from "/static/reuse/escape-html.js";
import { openPopup } from "/static/reuse/popup.js";
import { showToast } from "/static/reuse/toast.js";
import {
    addOnboardingEmail,
    verifyOnboardingEmail,
} from "./onboarding-client.js";

export function createRegistrationNotice({ i18n, invite, descriptor }) {
    if (!invite && descriptor.requiresVerification === true)
        return i18n.translate(
            "gateway.notify.registration.verification.notice",
        );
}

export async function completeRegistration({
    executeOnboarding,
    values,
    invite,
    i18n,
    signal,
}) {
    const email =
        typeof values.email === "string"
            ? values.email.trim().toLowerCase()
            : "";
    if (invite || !email) return;
    if (signal?.aborted) return false;
    const added = await addOnboardingEmail(executeOnboarding, email);
    if (added.verificationEmailFailed) throw new Error("email_delivery_failed");
    const label = i18n.translate("ui.app.settings.emails_verify_submit");
    while (!signal?.aborted) {
        let input;
        const action = await openPopup({
            signal,
            title: i18n.translate("ui.app.settings.emails_verify_title"),
            body: `<p>${escapeHtml(i18n.translate("gateway.notify.registration.verification.prompt").replace("{email}", () => email))}</p>
                <label class="stack">${escapeHtml(label)}
                    <input data-registration-verification-code type="text" inputmode="numeric" autocomplete="one-time-code">
                </label>`,
            actions: [{ id: "verify", label, variant: "confirm" }],
            onOpen: (overlay) => {
                input = overlay.querySelector(
                    "[data-registration-verification-code]",
                );
            },
        });
        const code = input?.value.trim();
        if (action !== "verify" || !code || signal?.aborted) return false;
        try {
            await verifyOnboardingEmail(executeOnboarding, email, code);
            return !signal?.aborted;
        } catch (error) {
            if (signal?.aborted) return false;
            if (error.code !== "invalid_code") throw error;
            showToast(i18n.translate("ui.app.settings.emails_verify_invalid"), {
                variant: "error",
            });
        }
    }
    return false;
}
