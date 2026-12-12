import {
    snapshotRegistrationDescriptor,
    registrationCompletionCallback,
} from "./integrations.js";

function cancelled() {
    const error = new Error("registration_cancelled");
    error.code = "registration_cancelled";
    return error;
}

export function createRegistrationCompletion({
    checkAccount,
    createAccount,
    createClient,
    integrations,
    signal,
    reportCleanupError,
}) {
    let configurationError;
    const completionIntegrations = [];
    for (const integration of integrations) {
        try {
            const descriptor = snapshotRegistrationDescriptor(
                integration.descriptor ?? {},
            );
            completionIntegrations.push({
                descriptor,
                prepare: integration.module.prepareRegistration,
                complete: registrationCompletionCallback(
                    descriptor,
                    integration.module,
                ),
                i18n: integration.i18n,
            });
        } catch (error) {
            configurationError = error;
        }
    }
    const interactionLifetime = new AbortController();
    let running = false;
    let accountCreated = false;
    let disposed = signal?.aborted === true;
    let client;
    let acceptingOperations = false;
    const assertCurrent = () => {
        if (disposed || signal?.aborted) throw cancelled();
    };
    const dispose = () => {
        disposed = true;
        interactionLifetime.abort();
        if (client) client.complete().catch(reportCleanupError);
    };
    signal?.addEventListener("abort", dispose, { once: true });
    return {
        dispose,
        isCurrent: () => !disposed && !signal?.aborted,
        async run({ account, values, invite }) {
            if (running || accountCreated) return { outcome: "busy" };
            assertCurrent();
            if (configurationError) throw configurationError;
            running = true;
            try {
                if (checkAccount) {
                    await checkAccount(account, interactionLifetime.signal);
                    assertCurrent();
                }
                const preparedIntegrations = [];
                for (const integration of completionIntegrations) {
                    const prepared = await integration.prepare?.({
                        values,
                        invite,
                        signal: interactionLifetime.signal,
                        i18n: integration.i18n,
                        descriptor: integration.descriptor,
                    });
                    assertCurrent();
                    if (prepared === false) return { outcome: "cancelled" };
                    preparedIntegrations.push({ ...integration, prepared });
                }
                const registration = await createAccount(account);
                accountCreated = true;
                client = createClient(registration.verifyToken);
                assertCurrent();
                acceptingOperations = true;
                for (const integration of preparedIntegrations) {
                    if (!integration.complete) continue;
                    const allowedOperations =
                        integration.descriptor.onboardingOperations;
                    const outcome = await integration.complete({
                        prepared: integration.prepared,
                        values,
                        invite,
                        signal: interactionLifetime.signal,
                        i18n: integration.i18n,
                        descriptor: integration.descriptor,
                        executeOnboarding: async (operation, input) => {
                            assertCurrent();
                            if (!acceptingOperations)
                                throw new Error("onboarding_closed");
                            if (!allowedOperations.includes(operation))
                                throw new Error(
                                    "registration_operation_not_declared",
                                );
                            if (
                                !registration.onboardingOperations?.includes(
                                    operation,
                                )
                            )
                                throw new Error(
                                    "registration_operation_unavailable",
                                );
                            const { execute: executeOnboarding } = client;
                            const result = await executeOnboarding(
                                operation,
                                input,
                            );
                            assertCurrent();
                            return result;
                        },
                    });
                    if (outcome === false) throw cancelled();
                    assertCurrent();
                }
                acceptingOperations = false;
                await client.complete();
                assertCurrent();
                return { outcome: "completed" };
            } catch (failure) {
                acceptingOperations = false;
                const error =
                    failure instanceof Error
                        ? failure
                        : new Error("registration_failed");
                accountCreated ||= error.accountCreated === true;
                if (client) {
                    try {
                        await client.complete();
                    } catch (cleanupError) {
                        reportCleanupError(cleanupError);
                        cleanupError.accountCreated = accountCreated;
                        throw cleanupError;
                    }
                }
                error.accountCreated = accountCreated;
                throw error;
            } finally {
                acceptingOperations = false;
                running = false;
            }
        },
    };
}
