export function createAdminSection({ i18n }) {
    return {
        id: "fixture-rendered",
        label: i18n.t("ui.reuse.settings"),
        subComposerOptions: {
            allowCustomization: false,
            preferenceKey: "fixture-rendered",
            elements: [
                {
                    id: "fixture-content",
                    label: i18n.t("ui.reuse.settings"),
                    pinned: true,
                    render: () => "<div data-fixture-section></div>",
                },
            ],
        },
    };
}
