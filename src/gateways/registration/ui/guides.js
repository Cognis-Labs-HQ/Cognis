export const guides = [
    {
        owner: "registration.administration.tutorials",
        definitions: [
            {
                id: "policy",
                page: "/administration",
                titleKey: "gateway.registration.tutorial.policy.title",
                steps: [
                    {
                        highlightNext: true,
                        id: "registration-access",
                        selector: "[data-registration-options]",
                        when: ({ targetAvailable }) => targetAvailable,
                        titleKey:
                            "gateway.registration.tutorial.policy.registration.access.title",
                        bodyKey:
                            "gateway.registration.tutorial.policy.registration.access.body",
                    },
                    {
                        highlightNext: true,
                        id: "invitation-permissions",
                        selector: "#registration-policy-form",
                        when: ({ targetAvailable }) => targetAvailable,
                        titleKey:
                            "gateway.registration.tutorial.policy.invitation.permissions.title",
                        bodyKey:
                            "gateway.registration.tutorial.policy.invitation.permissions.body",
                    },
                    {
                        highlightNext: true,
                        id: "apply-registration-rules",
                        selector: 'a[href="/invite"]',
                        targetMatch: "first",
                        titleKey:
                            "gateway.registration.tutorial.policy.apply.registration.rules.title",
                        bodyKey:
                            "gateway.registration.tutorial.policy.apply.registration.rules.body",
                    },
                ],
                scope: "#registration",
            },
        ],
        minRole: "admin",
    },
];
