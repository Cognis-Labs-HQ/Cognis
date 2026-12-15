import { createOperationPoller } from "../../reuse/operation-poller.js";
import type { CoreShareGateway } from "../gateway/index.js";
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
export async function deliverShareEmails({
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
}) {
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
        return {
            status: retry ? 429 : 502,
            headers: deliveryHeaders(retry, true),
            body: {
                error: {
                    code: retry ? "rate_limited" : "send_failed",
                    failedRecipients,
                },
            },
        };
    }
    return {
        status: 200,
        headers: deliveryHeaders(cooldown),
        body: { data: { sent } },
    };
}

type Share = Parameters<CoreShareGateway["serializeRecord"]>[0];

export function createShareEmailHandler(input: {
    gateway: Pick<CoreShareGateway, "getCapability" | "serializeRecord">;
    emailPurpose?: string;
    log?: BootstrapLog;
}) {
    const log = input.log;
    async function start(
        accountId: string,
        shareId: string,
        shareRecord: Share,
        body: Record<string, unknown>,
    ) {
        const serializedShare =
            await input.gateway.serializeRecord(shareRecord);

        const recipients = Array.from(
            new Set(
                (Array.isArray(body.recipients) ? body.recipients : [])
                    .map((recipient) =>
                        String(recipient ?? "")
                            .trim()
                            .toLowerCase(),
                    )
                    .filter((recipient) =>
                        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient),
                    ),
            ),
        ).slice(0, 20);
        if (recipients.length === 0) {
            return {
                status: 400,
                headers: deliveryHeaders(),
                body: {
                    error: {
                        code: "bad_request",
                        message: "Recipients are required.",
                    },
                },
            };
        }
        const sendEmail =
            input.gateway.getCapability<SendEmailAction>("notify:sendEmail");
        const { emailPurpose } = input;
        if (!sendEmail || !emailPurpose) {
            return {
                status: 503,
                headers: deliveryHeaders(),
                body: {
                    error: {
                        code: "unavailable",
                        message: "Share email is unavailable.",
                    },
                },
            };
        }
        const shareUrl = String(serializedShare.shareUrl ?? "");
        const metadata =
            serializedShare.metadata &&
            typeof serializedShare.metadata === "object"
                ? (serializedShare.metadata as Record<string, unknown>)
                : {};
        const profileStore = input.gateway.getCapability<{
            getProfile?: (accountId: string) => Promise<{
                displayName?: string | null;
                handle?: string | null;
            } | null>;
        }>("social:profileStore");
        const senderProfile = await profileStore?.getProfile?.(accountId);
        const senderName = String(
            senderProfile?.displayName ?? senderProfile?.handle ?? accountId,
        ).trim();
        const resourceName = String(
            metadata.resourceName ??
                serializedShare.label ??
                serializedShare.resourceId ??
                "shared item",
        ).trim();
        const resourceTypeLabel = String(
            metadata.resourceTypeLabel ??
                serializedShare.resourceType ??
                "item",
        ).trim();
        return deliverShareEmails({
            sendEmail,
            recipients,
            shareId,
            purpose: emailPurpose,
            variables: {
                url: shareUrl,
                senderName,
                resourceName,
                resourceTypeLabel,
            },
            log,
        });
    }

    const poll = createOperationPoller<Awaited<ReturnType<typeof start>>>(
        "share_delivery_not_found",
    );
    return async (
        res: ServerResponse,
        accountId: string,
        shareId: string,
        shareRecord: Share,
        body: Record<string, unknown>,
    ) => {
        const begin = () => start(accountId, shareId, shareRecord, body);
        try {
            const result =
                body.poll === true || body.operationId !== undefined
                    ? await poll(
                          { accountId, shareId },
                          body.operationId,
                          begin,
                      )
                    : await begin();
            if ("operationId" in result) {
                res.writeHead(202, deliveryHeaders());
                res.end(JSON.stringify({ data: result }));
                return;
            }
            res.writeHead(result.status, result.headers);
            res.end(JSON.stringify(result.body));
        } catch (error) {
            if (
                !(error instanceof Error) ||
                error.message !== "share_delivery_not_found"
            )
                throw error;
            log?.("error", "share_email_operation_unavailable", {
                component: "share-gateway",
                operation: "poll_share_email",
                shareId,
                accountId,
                failure: "operation_not_found",
            });
            res.writeHead(404, deliveryHeaders());
            res.end(
                JSON.stringify({ error: { code: "share_delivery_not_found" } }),
            );
        }
    };
}
