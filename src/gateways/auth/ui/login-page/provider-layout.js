/** Fit credential choices to the available width while retaining the current provider. */
export function observeProviderLayout(
    toggleContainer,
    credentialProviders,
    providerInput,
    methodButtons,
    overflowButton,
    signal,
) {
    const fitCredentialProviderButtons = () => {
        const minimumButtonWidth = 96;
        const gap = 10;
        const availableSlots = Math.max(
            1,
            Math.floor(
                (toggleContainer.clientWidth + gap) /
                    (minimumButtonWidth + gap),
            ),
        );
        const needsOverflow = credentialProviders.length > availableSlots;
        const visibleIds = new Set(
            credentialProviders
                .slice(
                    0,
                    needsOverflow
                        ? Math.max(1, availableSlots - 1)
                        : credentialProviders.length,
                )
                .map((method) => method.id),
        );
        const selectedId = providerInput?.value;
        if (selectedId && !visibleIds.has(selectedId)) {
            const lastVisibleId = [...visibleIds].at(-1);
            if (lastVisibleId !== "local") visibleIds.delete(lastVisibleId);
            visibleIds.add(selectedId);
        }
        methodButtons.forEach((button, methodId) => {
            button.hidden = !visibleIds.has(methodId);
        });
        overflowButton.hidden = !needsOverflow;
    };
    fitCredentialProviderButtons();
    const observer = new ResizeObserver(fitCredentialProviderButtons);
    observer.observe(toggleContainer);
    signal?.addEventListener("abort", () => observer.disconnect(), {
        once: true,
    });
}
