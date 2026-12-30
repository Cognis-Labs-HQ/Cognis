import type { GatewayBootstrapContext } from "../../shared.js";

import type {
    RegisterNotificationAction,
    SendEmailAction,
} from "../../notify/contracts/action-delivery.js";

/** Auth owns login-link content; completion waits for optional notification providers. */
export async function completeBootstrap(
    ctx: GatewayBootstrapContext,
): Promise<void> {
    const register = ctx.capabilities.get<RegisterNotificationAction>(
        "notify:registerEmailPurpose",
    );
    if (!register) return;
    const purpose = await register("loginLink", (variables) => ({
        subject: variables.subject,
        body: variables.body,
        actionUrl: variables.loginUrl,
        actionLabel: variables.actionLabel || undefined,
    }));
    ctx.capabilities.contribute(
        "auth:sendLoginLinkEmail",
        async (
            recipient: string,
            loginUrl: string,
            options?: {
                subject?: string;
                body?: string;
                actionLabel?: string;
            },
        ) => {
            const send =
                ctx.capabilities.get<SendEmailAction>("notify:sendEmail");
            if (!send) throw new Error("email_delivery_unavailable");
            await send({
                purpose,
                recipientEmail: recipient,
                variables: {
                    loginUrl,
                    subject: options?.subject ?? "",
                    body: options?.body ?? "",
                    actionLabel: options?.actionLabel ?? "",
                },
            });
        },
    );
    ctx.capabilities.get<(id: string, label: string) => void>(
        "notify:registerCategory",
    )?.("security", "ui.app.admin.security.title");
}
