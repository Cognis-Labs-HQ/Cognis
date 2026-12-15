import { deliveryRetrySeconds } from "../../../../gateways/reuse/delivery-retry.js";
import {
    MIN_VERIFICATION_CODE_LENGTH,
    MAX_VERIFICATION_CODE_LENGTH,
} from "../../../../gateways/reuse/verification-codes.js";
import { emailVerificationKey } from "./email-verification-key.js";
import type { NotificationUserEmailStore } from "./store.js";
import type { TfaCodeService } from "../../../../gateways/reuse/tfa-code.js";
import type { VerifyTokenService } from "../../../../api/reuse/verify-token.js";
import type { BootstrapLog } from "@cognis/core";

export interface EmailVerificationDelivery {
    purpose?: string;
    canSendVerificationEmail(): boolean;
    sendEmail(input: {
        purpose: string;
        recipientEmail: string;
        variables: Record<string, string>;
    }): Promise<unknown>;
}

export class EmailVerificationError extends Error {
    constructor(
        readonly status: 400 | 409 | 422 | 429 | 503,
        readonly code: string,
        message: string,
        readonly retryAfterSeconds?: number,
    ) {
        super(message);
    }
}

export function resolveEmailCodeLength(
    read?: () => number | undefined,
    log?: BootstrapLog,
): number {
    let length: number | undefined;
    try {
        length = read?.();
    } catch (error) {
        log?.("error", "smtp_email_delivery_policy_unavailable", {
            component: "notify-smtp",
            operation: "resolveEmailCodeLength",
            errorName: error instanceof Error ? error.name : "UnknownError",
        });
    }
    if (
        !Number.isInteger(length) ||
        length! < MIN_VERIFICATION_CODE_LENGTH ||
        length! > MAX_VERIFICATION_CODE_LENGTH
    ) {
        throw new EmailVerificationError(
            503,
            "email_delivery_unavailable",
            "Email verification is not available. Contact your administrator.",
        );
    }
    return length!;
}

export function createEmailVerification(
    store: NotificationUserEmailStore,
    codes: TfaCodeService,
    links: VerifyTokenService,
    delivery: EmailVerificationDelivery,
    externalHost?: string,
    codeLength?: () => number | undefined,
    log?: BootstrapLog,
) {
    async function sendChallenge(
        accountId: string,
        email: string,
        purpose: string,
        length = resolveEmailCodeLength(codeLength, log),
    ) {
        const key = emailVerificationKey(accountId, email);
        const code = codes.issueOrGet(key, 15 * 60 * 1000, length);
        const watchToken = links.issueOrGet(key);
        const verifyUrl = externalHost
            ? `${externalHost}/verify-email?token=${watchToken}`
            : "";
        await delivery.sendEmail({
            purpose,
            recipientEmail: email,
            variables: { code, verifyUrl },
        });
        return watchToken;
    }
    return {
        async sendForProvisionedAddress(accountId: string, email: string) {
            const purpose = delivery.purpose;
            if (!purpose || !delivery.canSendVerificationEmail()) return;
            try {
                await sendChallenge(accountId, email, purpose);
            } catch (error) {
                const retry = deliveryRetrySeconds(error);
                if (!retry) throw error;
                log?.("info", "smtp_verification_already_requested", {
                    component: "notify-smtp",
                    operation: "provisionUserEmails",
                    retryAfterSeconds: retry,
                });
            }
        },
        async add(
            accountId: string,
            address: string,
            assertCurrent: () => Promise<void> = async () => {},
        ) {
            const email = address.trim().toLowerCase();
            if (!email)
                throw new EmailVerificationError(
                    400,
                    "bad_request",
                    "email is required",
                );
            const emails = await store.getUserEmails(accountId);
            if (emails.some((entry) => entry.email === email && entry.verified))
                throw new EmailVerificationError(
                    409,
                    "already_verified",
                    "This email address is already verified.",
                );
            if (await store.isEmailRegisteredByOtherUser(email, accountId))
                throw new EmailVerificationError(
                    409,
                    "email_taken",
                    "This email address is already registered by another user.",
                );
            const purpose = delivery.purpose;
            if (!purpose || !delivery.canSendVerificationEmail())
                throw new EmailVerificationError(
                    503,
                    "email_delivery_unavailable",
                    "Email verification is not available. Contact your administrator.",
                );
            const length = resolveEmailCodeLength(codeLength, log);
            await assertCurrent();
            await store.addUserEmail(accountId, email);
            await assertCurrent();
            let watchToken: string | undefined;
            let verificationEmailFailed = false;
            try {
                watchToken = await sendChallenge(
                    accountId,
                    email,
                    purpose,
                    length,
                );
            } catch (error) {
                log?.("error", "verification_email_delivery_failed", {
                    component: "notify-smtp",
                    operation: "sendVerificationEmail",
                    accountId,
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                });
                if (
                    error instanceof Error &&
                    error.message === "email_rate_limited"
                )
                    throw new EmailVerificationError(
                        429,
                        "rate_limited",
                        "Verification email sent too recently. Please wait before requesting another.",
                        deliveryRetrySeconds(error),
                    );
                verificationEmailFailed = true;
            }
            await assertCurrent();
            log?.("info", "smtp_email_verification_requested", {
                component: "notify-smtp",
                operation: "addVerificationEmail",
                accountId,
                verificationEmailFailed,
            });
            return verificationEmailFailed
                ? {
                      added: true,
                      pendingVerification: true,
                      verificationEmailFailed: true,
                  }
                : { added: true, pendingVerification: true, watchToken };
        },
        async verify(
            accountId: string,
            address: string,
            code: string,
            assertCurrent: () => Promise<void> = async () => {},
        ) {
            const email = address.trim().toLowerCase();
            await assertCurrent();
            if (
                !codes.verify(
                    emailVerificationKey(accountId, email),
                    code.trim(),
                )
            )
                throw new EmailVerificationError(
                    422,
                    "invalid_code",
                    "Invalid or expired verification code",
                );
            await assertCurrent();
            await store.verifyUserEmail(accountId, email);
            await assertCurrent();
            log?.("info", "smtp_email_verified", {
                component: "notify-smtp",
                operation: "verifyEmail",
                accountId,
            });
            return { verified: true };
        },
    };
}

export type EmailVerification = ReturnType<typeof createEmailVerification>;
