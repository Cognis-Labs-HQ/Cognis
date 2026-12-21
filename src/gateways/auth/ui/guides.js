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

const credentialForm = "#login-form:has(#login-form-submit:not([hidden]))";

export const loginContinuationGuide = {
    owner: "auth.login.tutorials",
    allowGuest: true,
    definitions: [
        {
            id: "continuation",
            page: "/login",
            scope: ".auth-panel",
            titleKey: "gateway.auth.tutorial.login.continuation.title",
            steps: [
                {
                    id: "overview",
                    selector: `${credentialForm} #login-username`,
                    when: ({ targetAvailable }) => targetAvailable,
                    highlightNext: true,
                    titleKey: "ui.app.login.form.username",
                    bodyKey:
                        "gateway.auth.tutorial.login.continuation.overview",
                },
                {
                    id: "password.recovery",
                    selector: `${credentialForm} #login-request-link`,
                    when: ({ targetAvailable }) => targetAvailable,
                    highlightNext: true,
                    titleKey: "ui.app.login.login_link.action",
                    bodyKey:
                        "gateway.auth.tutorial.login.continuation.recovery",
                },
                {
                    id: "verification",
                    selector: "#login-assurance-fields",
                    when: ({ targetAvailable }) => targetAvailable,
                    highlightNext: true,
                    titleKey:
                        "gateway.auth.tutorial.login.continuation.verification.title",
                    bodyKey:
                        "gateway.auth.tutorial.login.continuation.verification.body",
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
                {
                    id: "registration",
                    selector:
                        "#login-signup-callout:not([hidden]):has(a[href])",
                    when: ({ targetAvailable }) => targetAvailable,
                    highlightNext: true,
                    titleKey: "gateway.auth.tutorial.login.registration.title",
                    bodyKey: "gateway.auth.tutorial.login.registration.body",
                },
                {
                    id: "sso",
                    selector:
                        "#sso-buttons:not([hidden]):has(> button:not([hidden]))",
                    when: ({ targetAvailable }) => targetAvailable,
                    highlightNext: true,
                    titleKey: "gateway.auth.tutorial.login.sso.title",
                    bodyKey: "gateway.auth.tutorial.login.sso.body",
                },
            ],
        },
    ],
};
