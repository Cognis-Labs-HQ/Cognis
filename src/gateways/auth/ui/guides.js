export const guides = [
    {
        owner: "auth.security.tutorials",
        definitions: [
            {
                id: "security",
                page: "/settings",
                titleKey: "gateway.auth.tutorial.security.title",
                steps: [
                    {
                        highlightNext: true,
                        id: "password-changes",
                        selector: "#auth-security-reset-panel",
                        titleKey:
                            "gateway.auth.tutorial.security.password.changes.title",
                        bodyKey:
                            "gateway.auth.tutorial.security.password.changes.body",
                    },
                    {
                        highlightNext: true,
                        id: "session-duration",
                        selector: "#settings-login-session-timeout",
                        titleKey:
                            "gateway.auth.tutorial.security.session.duration.title",
                        bodyKey:
                            "gateway.auth.tutorial.security.session.duration.body",
                    },
                ],
                scope: "#auth-security-reset-panel",
            },
        ],
    },
];

export const loginContinuationGuide = {
    owner: "auth.login.tutorials",
    allowGuest: true,
    definitions: [
        {
            id: "continuation",
            page: "/login",
            scope: "#login-form",
            titleKey: "gateway.auth.tutorial.login.continuation.title",
            steps: [
                {
                    id: "overview",
                    selector: "#login-continuation-help",
                    highlightNext: true,
                    titleKey: "gateway.auth.tutorial.login.continuation.title",
                    bodyKey:
                        "gateway.auth.tutorial.login.continuation.overview",
                },
                {
                    id: "retry",
                    selector: "#login-continuation-retry",
                    when: ({ targetAvailable }) => targetAvailable,
                    highlightNext: true,
                    titleKey: "ui.reuse.retry",
                    bodyKey: "gateway.auth.tutorial.login.continuation.retry",
                },
                {
                    id: "cancel",
                    selector: "#login-continuation-cancel",
                    when: ({ targetAvailable }) => targetAvailable,
                    highlightNext: true,
                    titleKey: "ui.reuse.cancel",
                    bodyKey: "gateway.auth.tutorial.login.continuation.cancel",
                },
            ],
        },
    ],
};
