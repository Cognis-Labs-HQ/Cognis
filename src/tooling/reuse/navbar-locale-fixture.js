import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { loadTestModule } from "./test-module.ts";

export function mountNavbar(
    context,
    moduleUrl,
    languages,
    imports,
    globals = {},
) {
    const { window } = new JSDOM(
        '<button class="avatar-button"></button><ul id="profile-dropdown"><li><a id="profile-logout"></a></li></ul>',
    );
    context.after(() => window.close());
    let locale = "en";
    const { document, HTMLUListElement } = window;
    const provider = loadTestModule(
        moduleUrl,
        {
            "/static/reuse/ui-ctx.js": {
                uiCtx: { capabilities: { contribute() {} } },
            },
            "/static/reuse/i18n.js": {
                applyStaticTranslations() {},
                async createI18n() {
                    const source = readFileSync(
                        new URL(locale + "/strings.xml", languages),
                        "utf8",
                    );
                    const catalog = new window.DOMParser().parseFromString(
                        source,
                        "application/xml",
                    );
                    return {
                        translate: (key) =>
                            catalog.querySelector(`string[name="${key}"]`)
                                .textContent,
                    };
                },
            },
            ...imports,
        },
        {
            window,
            document,
            HTMLUListElement,
            AbortController: window.AbortController,
            ...globals,
        },
    );
    const controller = new window.AbortController();
    context.after(() => controller.abort());
    const mounted = provider.mountProvider?.({
        signal: controller.signal,
        capabilities: { contribute() {}, get() {} },
    });
    return {
        document,
        async refresh(language) {
            await mounted;
            if (language) {
                locale = language;
                window.dispatchEvent(new window.Event("cognis:navbar-refresh"));
            }
            await new Promise((resolve) => setImmediate(resolve));
        },
    };
}
