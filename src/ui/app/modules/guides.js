// Bind even a slow settings request to the guide branch that opened it.
const settingsGroups = new WeakMap();

function ownSettings({ target, groupSignal }) {
    settingsGroups.set(target, groupSignal);
    groupSignal.addEventListener("abort", () => settingsGroups.delete(target), {
        once: true,
    });
}

export function settingsSignal(button, pageSignal) {
    const group = settingsGroups.get(button);
    return group ? AbortSignal.any([group, pageSignal]) : pageSignal;
}

export const guides = [
    {
        owner: "ui.marketplace",
        definitions: [
            {
                id: "browse",
                page: "/administration/modules",
                titleKey: "ui.tutorial.marketplace.browse.title",
                steps: [
                    {
                        highlightNext: true,
                        id: "discovery-and-sources",
                        selector: ".module-store-toolbar",
                        titleKey:
                            "ui.tutorial.marketplace.browse.discovery.and.sources.title",
                        bodyKey:
                            "ui.tutorial.marketplace.browse.discovery.and.sources.body",
                    },
                    {
                        highlightNext: true,
                        id: "module-details",
                        when: ({ targetAvailable }) => targetAvailable,
                        selector: ".module-store-card",
                        targetMatch: "first",
                        titleKey:
                            "ui.tutorial.marketplace.browse.module.details.title",
                        bodyKey:
                            "ui.tutorial.marketplace.browse.module.details.body",
                    },
                    {
                        highlightNext: true,
                        id: "install-and-update",
                        when: ({ targetAvailable }) => targetAvailable,
                        selector:
                            ".module-store-card-actions>button:not(:disabled):not([data-module-recheck])",
                        targetMatch: "first",
                        titleKey:
                            "ui.tutorial.marketplace.browse.install.and.update.title",
                        bodyKey:
                            "ui.tutorial.marketplace.browse.install.and.update.body",
                    },
                    {
                        highlightNext: true,
                        id: "recent-operations",
                        selector: "[data-module-history]",
                        when: ({ targetAvailable }) => targetAvailable,
                        titleKey:
                            "ui.tutorial.marketplace.browse.history.title",
                        bodyKey: "ui.tutorial.marketplace.browse.history.body",
                    },
                    {
                        highlightNext: true,
                        id: "check-state",
                        when: ({ targetAvailable }) => targetAvailable,
                        selector: "[data-module-recheck]:not(:disabled)",
                        targetMatch: "first",
                        titleKey: "ui.tutorial.marketplace.check.state.title",
                        bodyKey: "ui.tutorial.marketplace.check.state.body",
                    },
                    {
                        highlightNext: true,
                        id: "review-source",
                        interaction: "target",
                        group: "marketplace-settings",
                        popup: "[data-marketplace-settings]",
                        enter: ownSettings,
                        advance: { event: "click" },
                        selector: "#module-marketplace-settings",
                        titleKey:
                            "ui.tutorial.marketplace.browse.review.source.title",
                        bodyKey:
                            "ui.tutorial.marketplace.browse.review.source.body",
                    },
                    {
                        highlightNext: true,
                        id: "schedule-checks",
                        selector: "[data-form-builder-field=checkHours]",
                        portal: "[data-marketplace-settings]",
                        popup: "[data-marketplace-settings]",
                        layer: "overlay",
                        group: "marketplace-settings",
                        dependsOn: ["review-source"],
                        missing: { timeoutMs: 15000, action: "skip" },
                        titleKey:
                            "ui.tutorial.marketplace.browse.schedule.checks.title",
                        bodyKey:
                            "ui.tutorial.marketplace.browse.schedule.checks.body",
                    },
                    {
                        highlightNext: true,
                        id: "schedule-updates",
                        selector: "[data-form-builder-field=applyHours]",
                        portal: "[data-marketplace-settings]",
                        popup: "[data-marketplace-settings]",
                        layer: "overlay",
                        group: "marketplace-settings",
                        dependsOn: ["review-source"],
                        titleKey:
                            "ui.tutorial.marketplace.browse.schedule.updates.title",
                        bodyKey:
                            "ui.tutorial.marketplace.browse.schedule.updates.body",
                    },
                    {
                        highlightNext: true,
                        id: "schedule-exclusions",
                        selector: "[data-form-builder-field^=exclude-]",
                        portal: "[data-marketplace-settings]",
                        popup: "[data-marketplace-settings]",
                        layer: "overlay",
                        group: "marketplace-settings",
                        dependsOn: ["review-source"],
                        targetMatch: "first",
                        when: ({ targetAvailable }) => targetAvailable,
                        titleKey:
                            "ui.tutorial.marketplace.browse.schedule.exclusions.title",
                        bodyKey:
                            "ui.tutorial.marketplace.browse.schedule.exclusions.body",
                    },
                ],
                scope: ".module-store-results:has(.module-store-grid)",
            },
            {
                id: "details",
                page: ({ pathname }) =>
                    /^\/administration\/modules(?:\/|$)/.test(pathname),
                scope: ".module-detail",
                titleKey: "ui.tutorial.marketplace.details.title",
                steps: [
                    {
                        highlightNext: true,
                        id: "review-release",
                        selector: ".module-detail-release",
                        titleKey:
                            "ui.tutorial.marketplace.details.review.release.title",
                        bodyKey:
                            "ui.tutorial.marketplace.details.review.release.body",
                    },
                    {
                        highlightNext: true,
                        id: "configure-module",
                        when: ({ targetAvailable }) => targetAvailable,
                        selector: "[data-module-preferences]",
                        titleKey:
                            "ui.tutorial.marketplace.details.configure.module.title",
                        bodyKey:
                            "ui.tutorial.marketplace.details.configure.module.body",
                    },
                    {
                        highlightNext: true,
                        id: "check-state",
                        when: ({ targetAvailable }) => targetAvailable,
                        selector: "[data-module-recheck]:not(:disabled)",
                        targetMatch: "first",
                        titleKey: "ui.tutorial.marketplace.check.state.title",
                        bodyKey: "ui.tutorial.marketplace.check.state.body",
                    },
                    {
                        highlightNext: true,
                        id: "manage-lifecycle",
                        when: ({ targetAvailable }) => targetAvailable,
                        selector: "[data-module-menu]",
                        titleKey:
                            "ui.tutorial.marketplace.details.manage.lifecycle.title",
                        bodyKey:
                            "ui.tutorial.marketplace.details.manage.lifecycle.body",
                    },
                ],
            },
        ],
        minRole: "admin",
    },
];
