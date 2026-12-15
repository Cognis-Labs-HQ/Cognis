import type { Ctx } from "@cognis/core";
import { resolveExternalBaseUrl } from "../../../../api/reuse/url-parts.js";
import type { RouteContext } from "../../../../api/reuse/route-context.js";
import {
    InMemoryVerifyTokenStore,
    VerifyTokenService,
} from "../../../../api/reuse/verify-token.js";
import type { DatabaseExecutor } from "../../../../gateways/db/reuse/db-executor.js";
import type {
    RegisterNotificationAction,
    SendEmailAction,
} from "../../../../gateways/notify/contracts/action-delivery.js";
import type { NotifyAdapterBootstrapCtx } from "../../../../gateways/notify/contracts/sender.js";
import {
    InMemoryTfaStore,
    TfaCodeService,
} from "../../../../gateways/reuse/tfa-code.js";
import { contributeEmailCapability } from "../email-capabilities.js";
import type { SmtpNotificationSender } from "../notification-sender.js";
import { createEmailVerification } from "./email-verification.js";
import {
    contributeEmailRegistration,
    EMAIL_VALIDATION_MODE,
    registerEmailOnboarding,
    type OnboardingOperations,
} from "./onboarding.js";
import { SmtpEmailStore } from "./store.js";
import { createUserEmailRoutes } from "./user-email-routes.js";
import { serveHtmlPage } from "./verify-page.js";
import { fileURLToPath } from "node:url";

const staticBase = "/static/adapters/notify/smtp";

export async function bootstrapEmailIdentity(
    ctx: NotifyAdapterBootstrapCtx,
    sender: Pick<SmtpNotificationSender, "setPrimaryEmailResolver">,
): Promise<void> {
    const { capabilities } = ctx;
    const store = new SmtpEmailStore(
        capabilities.require<DatabaseExecutor>("db:executor"),
    );
    await store.ensureSchema();
    const getPrimaryEmail = (accountId: string) =>
        store.getPrimaryEmail(accountId);
    sender.setPrimaryEmailResolver(getPrimaryEmail);

    const purpose = await capabilities.require<RegisterNotificationAction>(
        "notify:registerEmailPurpose",
    )("emailVerification", (variables) => ({
        subject: "Verify your Cognis email address",
        body: `Your verification code is ${variables.code}.`,
        actionUrl: variables.verifyUrl || undefined,
        actionLabel: variables.verifyUrl ? "Verify email" : undefined,
    }));
    const isActive = () =>
        ctx.isGatewayActive() &&
        capabilities.get("notify:getPrimaryEmail") === getPrimaryEmail;
    const emailAvailable = () =>
        isActive() &&
        capabilities.get<() => boolean>("notify:emailAvailable")?.() === true;
    const send = capabilities.require<SendEmailAction>("notify:sendEmail");
    const emailDelivery = {
        purpose,
        canSendVerificationEmail: emailAvailable,
        sendEmail: (input: Parameters<SendEmailAction>[0]) =>
            send({ ...input, interactive: true }),
    };
    const codes = new TfaCodeService(new InMemoryTfaStore());
    const links = new VerifyTokenService(new InMemoryVerifyTokenStore());
    const externalHost = resolveExternalBaseUrl() || undefined;
    const codeLength = () =>
        capabilities.get<() => { codeLength?: number }>(
            "notify:emailDeliveryPolicy",
        )?.().codeLength;
    const verification = createEmailVerification(
        store,
        codes,
        links,
        emailDelivery,
        externalHost,
        codeLength,
        ctx.log,
    );

    contributeEmailCapability(ctx, "notify:getPrimaryEmail", getPrimaryEmail);
    contributeEmailCapability(
        ctx,
        "notify:getAccountIdByEmail",
        (email: string) => store.getAccountIdByEmail(email),
    );
    contributeEmailCapability(
        ctx,
        "notify:isEmailRegistered",
        (email: string) => store.isEmailRegistered(email),
    );
    contributeEmailCapability(
        ctx,
        "notify:hasVerifiedEmail",
        (accountId: string) => store.hasVerifiedEmail(accountId),
    );
    contributeEmailCapability(
        ctx,
        "notify:upsertVerifiedPrimaryEmail",
        (accountId: string, email: string) =>
            store.upsertVerifiedPrimaryEmail(accountId, email),
    );
    contributeEmailCapability(
        ctx,
        "notify:provisionUserEmails",
        async (
            accountId: string,
            listedEmails: string[],
            options?: { sendPrimaryVerification?: boolean },
        ) => {
            const emails = new Set(
                listedEmails
                    .map((email) => email.trim().toLowerCase())
                    .filter(Boolean),
            );
            let primaryEmail: string | undefined;
            for (const email of emails) {
                if (await store.isEmailRegisteredByOtherUser(email, accountId))
                    continue;
                await store.addUserEmail(accountId, email);
                primaryEmail ??= email;
            }
            if (!primaryEmail) return;
            await store.setPrimaryEmail(accountId, primaryEmail);
            if (options?.sendPrimaryVerification && emailAvailable()) {
                const primaryIsVerified =
                    (await store.getPrimaryEmail(accountId)) === primaryEmail;
                if (!primaryIsVerified)
                    await verification.sendForProvisionedAddress(
                        accountId,
                        primaryEmail,
                    );
            }
        },
    );

    const onboarding =
        capabilities.get<OnboardingOperations>("auth:onboarding");
    if (onboarding) {
        registerEmailOnboarding(
            onboarding,
            verification,
            emailAvailable,
            isActive,
        );
        contributeEmailRegistration(
            capabilities.require<Ctx>("system:ctx"),
            ctx.resolveAssetUrl,
            emailAvailable,
        );
    }
    capabilities
        .get<{ register(mode: unknown): void }>("auth:userValidationModes")
        ?.register({
            id: EMAIL_VALIDATION_MODE,
            labelKey: "gateway.notify.validation.email",
            stringsBaseUrl: `${staticBase}/languages`,
            requiredFields: ["email"],
            registrationCleanupDelayMs: 5 * 60 * 1000,
            available: emailAvailable,
            validate: async ({ accountId }: { accountId: string }) =>
                (await getPrimaryEmail(accountId)) !== null,
            integration: {
                scriptUrl: `${staticBase}/login-required-email-flow.js`,
            },
        });

    const routeContext = capabilities.get<RouteContext>("auth:routeContext");
    if (routeContext) {
        const userEmailRoutes = createUserEmailRoutes(
            store,
            codes,
            links,
            emailDelivery,
            externalHost,
            routeContext,
            codeLength,
            verification,
            ctx.log,
        );
        ctx.registerRoute(
            async (req, res, url) =>
                isActive() && userEmailRoutes(req, res, url),
        );
        ctx.registerRoute(async (req, res, url) => {
            if (!isActive()) return false;
            if (
                req.method === "GET" &&
                url.pathname === "/api/v1/notify/email-delivery"
            ) {
                if (!routeContext.requireAuth(req, res, "user")) return true;
                res.writeHead(200, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({ data: { available: emailAvailable() } }),
                );
                return true;
            }
            if (req.method !== "GET" || url.pathname !== "/verify-email")
                return false;
            await serveHtmlPage(
                res,
                fileURLToPath(
                    new URL("../ui/verify-email.html", import.meta.url),
                ),
            );
            return true;
        });
    }

    ctx.registerAdapterStaticDirectory(
        "smtp",
        fileURLToPath(new URL("../ui/", import.meta.url)),
    );
    ctx.registerCapabilityProvider({
        scriptUrl: `${staticBase}/email-client.js`,
        providesCapabilities: ["notify:emailClient"],
        isEnabled: isActive,
    });
}
