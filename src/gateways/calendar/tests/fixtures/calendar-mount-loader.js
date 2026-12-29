import * as calendarCategories from "../../ui/search-categories.js";
import { createDiagnosticFixture } from "../../../../tooling/reuse/diagnostic-fixture.ts";
import { guides } from "../../ui/app/guides.js";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

export async function loadCalendarMount({ hold, signal }) {
    const reached = [];
    const renderBoundary = new Error("calendar_render_boundary");
    const unexpected = () => {
        throw new Error("unexpected calendar dependency");
    };
    const contracts = {
        "/static/reuse/capabilities.js": createDiagnosticFixture(),
        "./guides.js": { guides },
        "../calendar-view-controls.js": {
            renderCalendarViewSwitcher: unexpected,
            renderCalendarNavigation: unexpected,
            mountCalendarViewControls: unexpected,
        },
        "../calendar-event-preview.js": {
            mountCalendarEventPreviews: unexpected,
        },
        "../offline-client.js": { calendarFetch: unexpected },
        "/static/reuse/offline-state.js": { isOffline: () => false },
        "/static/reuse/i18n.js": {
            createI18n: async () => {
                reached.push("locale");
                await hold("locale");
                return { translate: (key) => key };
            },
            applyDocumentTitle: () => reached.push("title"),
        },
        "/static/reuse/page-composer/index.js": {
            createPageComposer: unexpected,
        },
        "/static/reuse/search-util/popup.js": {
            registerSearchIndex: () => {
                reached.push("render");
                throw renderBoundary;
            },
        },
        "/static/reuse/timestamp.js": { formatDateTime: unexpected },
        "/static/reuse/toast.js": { showToast: () => reached.push("toast") },
        "/static/reuse/popup.js": { openPopup: unexpected },
        "/static/reuse/escape-html.js": { escapeHtml: unexpected },
        "/static/reuse/form-builder.js": { createFormBuilder: unexpected },
        "/static/reuse/ui-ctx.js": {
            uiCtx: { capabilities: { get: () => undefined } },
        },
        "./popup-manager.js": {
            createCalendarPopupManager: () => {
                reached.push("render");
                throw renderBoundary;
            },
        },
        "../share-renderer.js": { mount: unexpected },
        "../search-categories.js": calendarCategories,
        "../calendar-ui-helpers.js": {
            parseCalendarSelection: () => null,
            parseEventSelection: () => null,
            CALENDAR_VIEWS: ["month"],
            fetchCalendarState: async () => {
                reached.push("calendars");
                await hold("calendars");
                return { calendars: [{ id: "fixture-calendar" }], meta: {} };
            },
            setEventStatusOptions: () => reached.push("statuses"),
            fetchEvents: async () => {
                reached.push("events");
                await hold("events");
                return [];
            },
            fetchInvitations: async () => {
                reached.push("invitations");
                await hold("invitations");
                return [];
            },
        },
    };
    const context = vm.createContext({
        Date,
        Map,
        Set,
        console,
        window: {
            matchMedia: () => ({ matches: false, addEventListener() {} }),
            localStorage: { getItem: () => null },
            clearTimeout: () => reached.push("clearTimer"),
        },
    });
    const module = new vm.SourceTextModule(
        await readFile(
            new URL("../../ui/app/index.js", import.meta.url),
            "utf8",
        ),
        { context },
    );
    await module.link((specifier) => {
        const contract = contracts[specifier];
        if (!contract) throw new Error(`unexpected module: ${specifier}`);
        return new vm.SyntheticModule(
            Object.keys(contract),
            function () {
                for (const [name, value] of Object.entries(contract))
                    this.setExport(name, value);
            },
            { context },
        );
    });
    await module.evaluate();
    return {
        run: () => module.namespace.mount({}, { signal }),
        reached,
        renderBoundary,
    };
}
