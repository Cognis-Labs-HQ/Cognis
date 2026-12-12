import type { ServerResponse } from "node:http";
import type { BootstrapLog } from "../../shared.js";
import type { SendEmailAction } from "../../notify/contracts/action-delivery.js";
import {
    deliveryHeaders,
    deliveryRetrySeconds,
} from "../../reuse/delivery-retry.js";

// Only expose known failure categories. Provider messages and arbitrary
// error properties may contain addresses, credentials or message content.
function failureCategory(reason: unknown): string {
    if (!(reason instanceof Error)) return "unknown";
    const cause = reason.cause instanceof Error ? reason.cause : reason;
    const code = "code" in cause ? cause.code : undefined;
    switch (code) {
        case "ETIMEDOUT":
        case "ECONNRESET":
        case "ECONNREFUSED":
        case "ENOTFOUND":
        case "EAUTH":
        case "EENVELOPE":
            return code;
    }
    return reason.message === "email_delivery_unavailable"
        ? "delivery_unavailable"
        : "delivery_failed";
}

/** Report each failed recipient so retries do not resend successful shares. */
export async function deliverShareEmails(
    res: ServerResponse,
    {
        sendEmail,
        recipients,
        shareId,
        purpose,
        variables,
        log,
    }: {
        sendEmail: SendEmailAction;
        recipients: string[];
        shareId: string;
        purpose: string;
        variables: Record<string, string>;
        log?: BootstrapLog;
    },
) {
    const outcomes = await Promise.allSettled(
        recipients.map(async (recipientEmail) =>
            sendEmail({
                purpose,
                interactive: true,
                cooldownScope: shareId,
                recipientEmail,
                variables,
            }),
        ),
    );
    const failedRecipients: string[] = [];
    let retry = 0;
    let cooldown = 0;
    outcomes.forEach((result, index) => {
        if (result.status === "fulfilled") {
            cooldown = Math.max(cooldown, result.value?.cooldownSeconds ?? 0);
        } else {
            failedRecipients.push(recipients[index]);
            const retryAfterSeconds = deliveryRetrySeconds(result.reason);
            retry = Math.max(retry, retryAfterSeconds ?? 0);
            log?.("error", "share_email_delivery_failed", {
                component: "share-gateway",
                operation: "send_share_email",
                shareId,
                recipientIndex: index,
                failure: retryAfterSeconds
                    ? "rate_limited"
                    : failureCategory(result.reason),
                retryAfterSeconds,
            });
        }
    });
    const sent = recipients.length - failedRecipients.length;
    log?.("info", "Share email delivery completed.", {
        component: "share-gateway",
        operation: "send_share_email",
        shareId,
        sent,
        failedCount: failedRecipients.length,
    });
    if (failedRecipients.length) {
        res.writeHead(retry ? 429 : 502, deliveryHeaders(retry, true));
        res.end(
            JSON.stringify({
                error: {
                    code: retry ? "rate_limited" : "send_failed",
                    failedRecipients,
                },
            }),
        );
        return;
    }
    res.writeHead(200, deliveryHeaders(cooldown));
    res.end(JSON.stringify({ data: { sent } }));
}
