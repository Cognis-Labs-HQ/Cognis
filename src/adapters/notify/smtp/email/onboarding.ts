import { requireBootstrapScope, type Ctx } from "@cognis/core";

const ADD_EMAIL = "notify:smtp:email:add";
const VERIFY_EMAIL = "notify:smtp:email:verify";
export const EMAIL_VALIDATION_MODE = "email";

import {
    EmailVerificationError,
    type EmailVerification,
} from "./email-verification.js";

interface OnboardingContext {
    accountId: string;
    assertCurrent(): Promise<void>;
}

export interface OnboardingOperations {
    registerOperation(operation: {
        id: string;
        available?: () => boolean | Promise<boolean>;
        execute(context: OnboardingContext, input: unknown): Promise<unknown>;
    }): void;
}

function readInput(input: unknown, keys: string[]): Record<string, string> {
    if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        Object.keys(input).length !== keys.length ||
        keys.some((key) => !Object.hasOwn(input, key))
    )
        throw { status: 400, code: "invalid_email_verification_request" };
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(input)) {
        if (typeof value !== "string" || !value.trim())
            throw { status: 400, code: "invalid_email_verification_request" };
        result[key] = value;
    }
    return result;
}

export function registerEmailOnboarding(
    onboarding: OnboardingOperations,
    verification: EmailVerification,
    deliveryAvailable: () => boolean,
    ownerAvailable: () => boolean,
): void {
    const execute = async (operation: () => Promise<unknown>) => {
        try {
            return await operation();
        } catch (error) {
            if (error instanceof EmailVerificationError)
                throw { status: error.status, code: error.code };
            throw error;
        }
    };
    onboarding.registerOperation({
        id: ADD_EMAIL,
        available: () => ownerAvailable() && deliveryAvailable(),
        async execute(context, input) {
            const body = readInput(input, ["email"]);
            return execute(() =>
                verification.add(
                    context.accountId,
                    body.email,
                    context.assertCurrent,
                ),
            );
        },
    });
    onboarding.registerOperation({
        id: VERIFY_EMAIL,
        available: ownerAvailable,
        async execute(context, input) {
            const body = readInput(input, ["email", "code"]);
            return execute(() =>
                verification.verify(
                    context.accountId,
                    body.email,
                    body.code,
                    context.assertCurrent,
                ),
            );
        },
    });
}

/** SMTP contributes its verification interaction to registration. */
export function contributeEmailRegistration(
    root: Ctx,
    resolveAssetUrl: (url: string) => string,
    isAvailable: () => boolean,
): void {
    const flowId = "constructRegistrationUi";
    const stageId = "compose-form";
    const hookId = "notify:smtp:registrationEmail";
    if (!root.flow.exists(flowId)) return;
    const scope = requireBootstrapScope(root);
    const activate = () => {
        if (
            !root.flow.extend(
                flowId,
                stageId,
                { id: hookId, order: -100 },
                ({ input }) => {
                    const requiresVerification =
                        (input as { validationMode?: string })
                            .validationMode === EMAIL_VALIDATION_MODE;
                    if (!isAvailable()) {
                        if (requiresVerification)
                            throw new Error(
                                "registration_verification_unavailable",
                            );
                        return null;
                    }
                    const scriptUrl =
                        "/static/adapters/notify/smtp/registration-verification.js";
                    return {
                        integrations: [
                            {
                                id: "notify:registration-email",
                                scriptUrl: resolveAssetUrl(scriptUrl),
                                stringsBaseUrl:
                                    "/static/adapters/notify/smtp/languages",
                                onboardingOperations: [ADD_EMAIL, VERIFY_EMAIL],
                                requiresVerification,
                            },
                        ],
                    };
                },
            )
        )
            throw new Error("smtp_registration_hook_unavailable");
    };
    activate();
    const dispose = () => {
        root.removeFlowStageHook(flowId, stageId, hookId);
    };
    dispose.reactivate = activate;
    scope.registerDisposer(dispose);
}
