/**
 * Provider-neutral password confirmation popup orchestration.
 *
 * Public exports:
 *   createPasswordConfirmationGuard(options) — wraps sensitive actions in a
 *     password confirmation prompt backed by the supplied auth capability.
 *
 * Usage:
 *   const guard = createPasswordConfirmationGuard({
 *     i18n,
 *     confirmPasswordImpl,
 *     openPopupImpl,
 *     escapeHtmlImpl,
 *   });
 *   await guard.runWithReprompt(saveSecret, { alwaysPrompt: true });
 *
 * @param {{ i18n: { translate: (key: string) => string }, confirmPasswordImpl: (password?: string) => Promise<boolean>, openPopupImpl: Function, escapeHtmlImpl: (value: unknown) => string, createFormBuilderImpl: Function }} options
 * @returns {{ requestPasswordConfirmation: (config?: { title?: string, message?: string, alwaysPrompt?: boolean }) => Promise<{ password: string | null } | null>, runWithReprompt: (action: () => Promise<void> | void, config?: { title?: string, message?: string, alwaysPrompt?: boolean }) => Promise<boolean> }}
 */
export function createPasswordConfirmationGuard({
    i18n,
    confirmPasswordImpl,
    openPopupImpl,
    escapeHtmlImpl,
    createFormBuilderImpl,
}) {
    const createFormBuilder = createFormBuilderImpl;
    async function requestPasswordConfirmation(config = {}) {
        const title =
            config.title ?? i18n.translate("ui.reuse.reconfirm_action");
        const message =
            config.message ??
            i18n.translate("ui.reuse.sensitive_action_prompt");
        let inputElement = null;
        let warningElement = null;
        let isVerifying = false;

        if (config.alwaysPrompt !== true) {
            try {
                if (await confirmPasswordImpl()) {
                    return { password: null };
                }
            } catch {}
        }

        let confirmedPassword = null;
        const confirmationFormBuilder = createFormBuilder(
            { i18n, escapeHtml: escapeHtmlImpl },
            {
                formId: "reprompt-form",
                includeSubmitButton: false,
                fields: [],
                trustedContentHtml: `
          <p>${escapeHtmlImpl(message)}</p>
          <label class="stack">
            <span>${escapeHtmlImpl(i18n.translate("ui.reuse.enter_password_prompt"))}</span>
            <input id="reprompt-password" type="password" autocomplete="current-password" />
          </label>
          <p id="reprompt-warning" class="reprompt-warning" role="alert" aria-live="polite" hidden></p>
        `,
            },
        );
        const result = await openPopupImpl({
            title,
            body: () => confirmationFormBuilder.render(),
            actions: [
                {
                    id: "confirm",
                    label: i18n.translate("ui.reuse.confirm"),
                    variant: "confirm",
                },
                {
                    id: "cancel",
                    label: i18n.translate("ui.reuse.cancel"),
                    variant: "cancel",
                },
            ],
            onOpen: (overlay) => {
                inputElement = overlay.querySelector("#reprompt-password");
                warningElement = overlay.querySelector("#reprompt-warning");
                overlay
                    .querySelector("#reprompt-form")
                    ?.addEventListener("submit", (event) => {
                        event.preventDefault();
                    });
            },
            onAction: async (actionId) => {
                if (actionId !== "confirm") return true;
                if (!(inputElement instanceof HTMLInputElement)) return false;
                if (isVerifying || !inputElement.value) return false;

                const warnAndRefocus = () => {
                    if (warningElement instanceof HTMLElement) {
                        warningElement.textContent = i18n.translate(
                            "ui.reuse.incorrect_password",
                        );
                        warningElement.hidden = false;
                    }
                    inputElement.focus();
                    inputElement.select();
                };

                isVerifying = true;
                try {
                    if (!(await confirmPasswordImpl(inputElement.value))) {
                        warnAndRefocus();
                        return false;
                    }
                    confirmedPassword = inputElement.value;
                } catch {
                    warnAndRefocus();
                    return false;
                } finally {
                    isVerifying = false;
                }

                if (warningElement instanceof HTMLElement) {
                    warningElement.textContent = "";
                    warningElement.hidden = true;
                }
                return true;
            },
        });

        return result === "confirm" ? { password: confirmedPassword } : null;
    }

    async function runWithReprompt(action, config = {}) {
        const confirmation = await requestPasswordConfirmation(config);
        if (!confirmation) return false;
        await action();
        return true;
    }

    return { requestPasswordConfirmation, runWithReprompt };
}
