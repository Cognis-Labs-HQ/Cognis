import type { NotificationDeliveryReceipt } from "../../../gateways/notify/contracts/sender.js";
import type { EmailDelivery } from "../../../gateways/notify/contracts/action-delivery.js";

export type DeliveryReceipt = NotificationDeliveryReceipt;
export type VerificationDelivery = EmailDelivery;

export interface SmtpTfaAdapterContext {
    canSendVerificationEmail?: () => boolean;
    getEmailDeliveryPolicy?: () =>
        { minimumIntervalMs: number; codeLength: number } | undefined;
    deliverVerificationEmail?: (
        recipient: string,
        code: string,
        lifetime: { signal: AbortSignal; expiresAt: number },
        scope: "login" | "setup",
    ) => Promise<VerificationDelivery>;
    getPrimaryEmail?: (accountId: string) => Promise<string | null>;
    log?: (
        level: string,
        message: string,
        metadata?: Record<string, unknown>,
    ) => void;
}
