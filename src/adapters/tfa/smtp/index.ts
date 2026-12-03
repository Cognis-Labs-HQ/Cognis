import {
    clampVerificationCodeLength,
    generateNumericVerificationCode,
} from "../../../gateways/reuse/verification-codes.js";

import type {
    RegisterNotificationAction,
    SendEmailAction,
} from "../../../gateways/notify/contracts/action-delivery.js";
import type { TfaAdapterBootstrapContext } from "../../../gateways/tfa/gateway.js";
import type { TfaMethodAdapter } from "../../../gateways/tfa/gateway.js";

const CODE_EXPIRY_MS = 15 * 60 * 1000;
const MAX_CODE_GENERATION_ATTEMPTS = 10;

interface SmtpTfaAdapterContext {
    canSendVerificationEmail?: () => boolean;
    getEmailDeliveryPolicy?: () =>
        | {
              minimumIntervalMs: number;
              codeLength: number;
          }
        | undefined;
    sendVerificationEmail?: (
        recipient: string,
        code: string,
        verifyUrl?: string,
        theme?: string,
    ) => Promise<void>;
    queueVerificationEmail?: (
        recipient: string,
        code: string,
        verifyUrl?: string,
        theme?: string,
    ) => Promise<{
        notificationId: string;
        status: "queued" | "waiting_rate_limit" | "sending" | "sent" | "failed";
        createdAt: string;
        updatedAt: string;
        availableAt?: string;
        error?: string;
        recipientEmail?: string;
    }>;
    getPrimaryEmail?: (accountId: string) => Promise<string | null>;
    log?: (
        level: string,
        message: string,
        metadata?: Record<string, unknown>,
    ) => void;
}

interface CodeChallenge {
    code: string;
    expiresAt: number;
}

function challengeKey(scope: "setup" | "login", accountId: string): string {
    return `${scope}:${accountId}`;
}

class SmtpTfaAdapter implements TfaMethodAdapter {
    readonly id = "smtp";
    readonly stringsBaseUrl = "/static/adapters/tfa/smtp/languages";
    readonly loginUi = {
        placeholderKey: "ui.app.login.tfa.code_placeholder_smtp",
        supportsResend: true,
        challengeOnSelect: true,
    };
    readonly name = "Email Code";

    private readonly challenges = new Map<string, CodeChallenge>();
    private readonly loginChallengeLastSentAt = new Map<string, number>();

    private get codeLength() {
        return clampVerificationCodeLength(
            this.context.getEmailDeliveryPolicy?.()?.codeLength,
        );
    }

    private get deliveryIntervalMs() {
        return Math.max(
            0,
            this.context.getEmailDeliveryPolicy?.()?.minimumIntervalMs ?? 0,
        );
    }

    constructor(private readonly context: SmtpTfaAdapterContext = {}) {}

    async bootstrap(ctx: TfaAdapterBootstrapContext): Promise<void> {
        this.context.getEmailDeliveryPolicy = () =>
            ctx.capabilities.get<
                () => { minimumIntervalMs: number; codeLength: number }
            >("notify:emailDeliveryPolicy")?.();
        const register = ctx.capabilities.get<RegisterNotificationAction>(
            "notify:registerEmailPurpose",
        );
        if (register) {
            const purpose = await register("loginCode", (variables) => ({
                subject: "Your Cognis verification code",
                body: `Your verification code is ${variables.code}.`,
            }));
            const send = async (
                recipient: string,
                code: string,
                _verifyUrl?: string,
                _theme?: string,
            ) => {
                const deliver =
                    ctx.capabilities.get<SendEmailAction>("notify:sendEmail");
                if (!deliver) throw new Error("email_delivery_unavailable");
                return deliver({
                    purpose,
                    recipientEmail: recipient,
                    variables: { code },
                });
            };
            this.context.canSendVerificationEmail = () =>
                ctx.capabilities.get<() => boolean>(
                    "notify:emailAvailable",
                )?.() === true;
            this.context.sendVerificationEmail = async (...args) => {
                await send(...args);
            };
            this.context.queueVerificationEmail = send;
        }
        this.context.getPrimaryEmail = async (accountId) =>
            (await ctx.capabilities.get<(id: string) => Promise<string | null>>(
                "notify:getPrimaryEmail",
            )?.(accountId)) ?? null;
        ctx.registerSyncTarget({ gatewayId: "notify", adapterId: "smtp" });
        const setEnabled = ctx.capabilities.get<
            (id: string, enabled: boolean) => Promise<void>
        >("notify:setSenderEnabled");
        if (setEnabled) {
            ctx.onEnabledChange("tfa:smtpSync", async (enabled) => {
                if (enabled) await setEnabled("smtp", true);
            });
            if (ctx.isEnabled()) await setEnabled("smtp", true);
        }
    }

    private assertEmailCodeAvailable(): void {
        if (typeof this.context.sendVerificationEmail !== "function") {
            throw new Error("email_delivery_unavailable");
        }
        if (this.context.canSendVerificationEmail?.() !== true) {
            throw new Error("email_delivery_unavailable");
        }
    }

    private getLiveChallenge(key: string): CodeChallenge | null {
        const challenge = this.challenges.get(key);
        if (!challenge) {
            return null;
        }
        if (Date.now() > challenge.expiresAt) {
            this.challenges.delete(key);
            return null;
        }
        return challenge;
    }

    private cleanupExpiredChallenges(): void {
        const now = Date.now();
        for (const [key, challenge] of this.challenges.entries()) {
            if (now > challenge.expiresAt) {
                this.challenges.delete(key);
            }
        }
    }

    private issueCode(key: string): string {
        this.cleanupExpiredChallenges();
        const existingCode = this.getLiveChallenge(key)?.code;
        let code = generateNumericVerificationCode(this.codeLength);
        let generationAttempts = 1;
        while (existingCode && code === existingCode) {
            if (generationAttempts >= MAX_CODE_GENERATION_ATTEMPTS) {
                throw new Error("smtp_code_generation_failed");
            }
            code = generateNumericVerificationCode(this.codeLength);
            generationAttempts += 1;
        }
        this.challenges.set(key, {
            code,
            expiresAt: Date.now() + CODE_EXPIRY_MS,
        });
        return code;
    }

    private rollbackChallenge(
        key: string,
        challenge: CodeChallenge | null,
    ): void {
        if (challenge) {
            this.challenges.set(key, challenge);
            return;
        }
        this.challenges.delete(key);
    }

    private verifyCode(key: string, code: string): boolean {
        const challenge = this.getLiveChallenge(key);
        if (!challenge || challenge.code !== code) {
            return false;
        }
        this.challenges.delete(key);
        return true;
    }

    private async sendCode(
        scope: "setup" | "login",
        input: {
            accountId: string;
            email: string;
        },
    ): Promise<void> {
        this.assertEmailCodeAvailable();
        const key = challengeKey(scope, input.accountId);
        const code = this.issueCode(key);
        await this.context.sendVerificationEmail?.(input.email, code);
    }

    private extractRetryMetadata(availableAt: string | undefined): {
        retryAfterSeconds?: number;
        resendAvailableAt?: string;
    } {
        if (typeof availableAt !== "string") {
            return {};
        }
        const resendAvailableAt = availableAt.trim();
        if (!resendAvailableAt) {
            return {};
        }
        const resendTimestamp = Date.parse(resendAvailableAt);
        if (!Number.isFinite(resendTimestamp)) {
            this.context.log?.(
                "warn",
                "Ignored invalid SMTP retry timestamp metadata.",
                {
                    component: "adapter-tfa-smtp",
                    operation: "parse_retry_metadata",
                    availableAt: resendAvailableAt,
                },
            );
            return {};
        }
        return {
            retryAfterSeconds: Math.max(
                Math.ceil((resendTimestamp - Date.now()) / 1000),
                0,
            ),
            resendAvailableAt,
        };
    }

    private buildCooldownMetadata(sentAtMs = Date.now()): {
        retryAfterSeconds: number;
        resendAvailableAt: string;
    } {
        return {
            retryAfterSeconds: Math.ceil(this.deliveryIntervalMs / 1000),
            resendAvailableAt: new Date(
                sentAtMs + this.deliveryIntervalMs,
            ).toISOString(),
        };
    }

    async beginSetup(input: {
        accountId: string;
        displayName: string;
        issuer: string;
    }): Promise<{
        pendingPayload: Record<string, unknown>;
        view: {
            prompt: string;
            fields: Array<{
                key: string;
                label: string;
                type: "text" | "number" | "password";
                inputMode: "numeric" | "text";
                maxLength: number;
            }>;
        };
    }> {
        this.assertEmailCodeAvailable();
        const primaryEmail = await this.context.getPrimaryEmail?.(
            input.accountId,
        );
        if (!primaryEmail) {
            throw new Error("primary_email_required");
        }
        await this.sendCode("setup", {
            accountId: input.accountId,
            email: primaryEmail,
        });
        return {
            pendingPayload: {
                email: primaryEmail,
            },
            view: {
                prompt: "adapter.tfa.smtp.setup_prompt",
                fields: [
                    {
                        key: "code",
                        label: "ui.app.login.tfa.code_label",
                        type: "text",
                        inputMode: "numeric",
                        maxLength: this.codeLength,
                    },
                ],
            },
        };
    }

    verifySetup(input: {
        accountId: string;
        pendingPayload: Record<string, unknown>;
        verification: Record<string, unknown>;
    }): Promise<{
        verified: boolean;
        state?: Record<string, unknown>;
        message?: string;
    }> {
        const code = String(input.verification.code ?? "").trim();
        const email = String(input.pendingPayload.email ?? "").trim();
        if (!code) {
            return Promise.resolve({
                verified: false,
                message: "code_required",
            });
        }
        if (!email) {
            return Promise.resolve({
                verified: false,
                message: "primary_email_required",
            });
        }
        const verified = this.verifyCode(
            challengeKey("setup", input.accountId),
            code,
        );
        if (!verified) {
            return Promise.resolve({
                verified: false,
                message: "invalid_verification_code",
            });
        }
        return Promise.resolve({
            verified: true,
            state: {
                email,
            },
        });
    }

    async beginLoginChallenge(input: {
        accountId: string;
        state: Record<string, unknown>;
    }): Promise<{
        ready: boolean;
        message?: string;
        retryAfterSeconds?: number;
        resendAvailableAt?: string;
    }> {
        const email = String(input.state.email ?? "").trim();
        if (!email) {
            return { ready: false, message: "primary_email_required" };
        }
        if (
            typeof this.context.sendVerificationEmail !== "function" &&
            typeof this.context.queueVerificationEmail !== "function"
        ) {
            return { ready: false, message: "email_delivery_unavailable" };
        }
        if (this.context.canSendVerificationEmail?.() !== true) {
            return { ready: false, message: "email_delivery_unavailable" };
        }
        try {
            if (typeof this.context.queueVerificationEmail === "function") {
                const challengeSentAt = Date.now();
                const key = challengeKey("login", input.accountId);
                const previousChallenge = this.getLiveChallenge(key);
                const code = this.issueCode(key);
                let queued;
                try {
                    queued = await this.context.queueVerificationEmail(
                        email,
                        code,
                    );
                } catch (error) {
                    this.rollbackChallenge(key, previousChallenge);
                    throw error;
                }
                if (
                    queued.status === "waiting_rate_limit" ||
                    queued.status === "failed"
                ) {
                    this.rollbackChallenge(key, previousChallenge);
                }
                if (queued.status === "waiting_rate_limit") {
                    const retryMetadata = this.extractRetryMetadata(
                        queued.availableAt,
                    );
                    return {
                        ready: true,
                        message: "email_rate_limited",
                        retryAfterSeconds: retryMetadata.retryAfterSeconds,
                        resendAvailableAt: retryMetadata.resendAvailableAt,
                    };
                }
                if (queued.status === "failed") {
                    this.context.log?.(
                        "error",
                        "Failed to queue SMTP TFA challenge code.",
                        {
                            component: "adapter-tfa-smtp",
                            operation: "queue_login_code",
                            accountId: input.accountId,
                            error: queued.error ?? "queue_delivery_failed",
                        },
                    );
                    return {
                        ready: false,
                        message: "email_delivery_unavailable",
                    };
                }
                this.loginChallengeLastSentAt.set(
                    input.accountId,
                    challengeSentAt,
                );
                return {
                    ready: true,
                    ...this.buildCooldownMetadata(challengeSentAt),
                };
            }
            const challengeSentAt = Date.now();
            await this.sendCode("login", {
                accountId: input.accountId,
                email,
            });
            this.loginChallengeLastSentAt.set(input.accountId, challengeSentAt);
            return {
                ready: true,
                ...this.buildCooldownMetadata(challengeSentAt),
            };
        } catch (error) {
            const errorMessage =
                error instanceof Error ? error.message : String(error);
            if (errorMessage === "email_rate_limited") {
                const now = Date.now();
                const lastSentAt =
                    this.loginChallengeLastSentAt.get(input.accountId) ?? now;
                const retryMs = Math.max(
                    this.deliveryIntervalMs - (now - lastSentAt),
                    0,
                );
                return {
                    ready: true,
                    message: "email_rate_limited",
                    retryAfterSeconds: Math.ceil(retryMs / 1000),
                    resendAvailableAt: new Date(now + retryMs).toISOString(),
                };
            }
            this.context.log?.(
                "error",
                "Failed to send SMTP TFA challenge code.",
                {
                    component: "adapter-tfa-smtp",
                    operation: "send_login_code",
                    accountId: input.accountId,
                    error: errorMessage,
                },
            );
            return { ready: false, message: "email_delivery_unavailable" };
        }
    }

    verifyLogin(input: {
        accountId: string;
        state: Record<string, unknown>;
        payload: Record<string, unknown>;
    }): Promise<{ verified: boolean; message?: string }> {
        const code = String(input.payload.code ?? "").trim();
        if (!code) {
            return Promise.resolve({
                verified: false,
                message: "code_required",
            });
        }
        const verified = this.verifyCode(
            challengeKey("login", input.accountId),
            code,
        );
        if (!verified) {
            return Promise.resolve({
                verified: false,
                message: "invalid_verification_code",
            });
        }
        return Promise.resolve({ verified: true });
    }

    async renderMethodDetails(input: {
        accountId: string;
        state: Record<string, unknown>;
        issuer: string;
    }): Promise<{ details: Record<string, string> } | null> {
        return { details: {} };
    }

    getConfigSchema() {
        return [];
    }

    getCodeLength(): number {
        return this.codeLength;
    }
}

export function createAdapter(
    context?: SmtpTfaAdapterContext,
): TfaMethodAdapter {
    return new SmtpTfaAdapter(context);
}
