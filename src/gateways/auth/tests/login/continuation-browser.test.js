import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
    findChromium,
    launchChromium,
} from "../../../../ui/tests/integration/chromium.js";
import { serveBrowserFixture } from "../../../../ui/tests/integration/fixture-server.js";

import { assertDocumentScrollbar } from "../../../../ui/tests/integration/reuse/document-scrollbar.js";

const executable = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

function serveLoginFixture({ apiResponses = {}, apiHandler } = {}) {
    return serveBrowserFixture(
        fileURLToPath(
            new URL("../fixtures/login-continuation", import.meta.url),
        ),
        {
            staticRoots: {
                "/static/gateways/auth/": fileURLToPath(
                    new URL("../../ui/", import.meta.url),
                ),
                "/static/gateways/tfa/": fileURLToPath(
                    new URL("../../../tfa/ui/", import.meta.url),
                ),
                "/static/adapters/auth/keyring/": fileURLToPath(
                    new URL(
                        "../../../../adapters/auth/keyring/ui/",
                        import.meta.url,
                    ),
                ),
                "/static/adapters/tfa/smtp/": fileURLToPath(
                    new URL("../../../../adapters/tfa/smtp/", import.meta.url),
                ),
            },
            apiHandler,
            apiResponses: {
                "/api/v1/ui/auth-footer-plugins": { data: [] },
                "/api/v1/ui/auth-typing-messages": { data: [] },
                "/api/v1/auth/login-ui": { data: { methods: [] } },
                "/api/v1/auth/login-attempt": { data: null },
                ...apiResponses,
            },
        },
    );
}

test(
    "frameless Login scrolls only when needed and guests can replay its conditional guide",
    { skip: !executable, timeout: 60000 },
    async (context) => {
        const server = await serveLoginFixture();
        context.after(() => server.close());
        const browser = await launchChromium(executable);
        context.after(() => browser.close());
        await browser.resize(1440, 900);
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor(
            "window.fixtureReady === true && Boolean(document.querySelector('#login-continuation-help'))",
        );
        await assertDocumentScrollbar(browser, { fits: true });
        await browser.resize(360, 240);
        const dark = await assertDocumentScrollbar(browser, { fits: false });
        await browser.evaluate('document.body.dataset.theme = "light"');
        const light = await assertDocumentScrollbar(browser, { fits: false });
        assert.notEqual(light.color, dark.color);
        await browser.resize(1440, 900);

        await browser.resize(463, 720);
        for (const theme of ["dark", "light"]) {
            const buttons = await browser.callFunction(
                `function(theme) {
                    document.body.dataset.theme = theme;
                    return Object.fromEntries(["form-submit", "continuation-help", "continuation-retry", "continuation-cancel"].map((name) => {
                        const button = document.querySelector("#login-" + name);
                        const style = getComputedStyle(button);
                        return [name, { display: style.display, background: style.backgroundImage, width: button.getBoundingClientRect().width }];
                    }));
                }`,
                [theme],
            );
            assert.match(buttons["form-submit"].background, /linear-gradient/);
            assert.equal(buttons["continuation-help"].background, "none");
            assert.ok(
                buttons["continuation-help"].width <
                    buttons["form-submit"].width,
            );
            assert.equal(buttons["continuation-retry"].display, "none");
            assert.equal(buttons["continuation-cancel"].display, "none");
        }
        await browser.resize(1440, 900);

        const open =
            'document.querySelector("#login-continuation-help").click()';
        const next =
            "document.querySelector('.tutorial-actions [data-action=\"next\"]').click()";
        const bodyIncludes = (content) =>
            `document.querySelector(".tutorial-body")?.textContent.includes(${JSON.stringify(content)})`;
        await browser.evaluate(open);
        await browser.waitFor(
            bodyIncludes("continue verification on this page"),
        );
        await browser.evaluate(next);
        await browser.waitFor('!document.querySelector(".tutorial-actions")');

        await browser.evaluate(`for (const id of ["login-continuation-retry", "login-continuation-cancel"]) {
            document.getElementById(id).hidden = false;
        }`);
        assert.deepEqual(
            await browser.evaluate(`["retry", "cancel"].map((action) => {
                const button = document.getElementById("login-continuation-" + action);
                return [button.checkVisibility(), getComputedStyle(button).backgroundImage];
            })`),
            [
                [true, "none"],
                [true, "none"],
            ],
        );
        await browser.evaluate(open);
        await browser.waitFor(
            bodyIncludes("continue verification on this page"),
        );
        await browser.evaluate(next);
        await browser.waitFor(bodyIncludes("Use Retry"));
        await browser.evaluate(next);
        await browser.waitFor(bodyIncludes("Use Cancel"));
        await browser.evaluate(next);
        await browser.waitFor('!document.querySelector(".tutorial-actions")');
        assert.ok(
            server.requests.every(
                ({ pathname }) => pathname !== "/api/v1/tutorials/completions",
            ),
        );
        assert.deepEqual(
            await browser.evaluate(`(async () => {
            const { uiCtx } = await import("/static/reuse/ui-ctx.js");
            const registered = () => ["resume", "cancel"].map(action => uiCtx.flowExists("auth:loginContinuation:" + action));
            const before = registered();
            window.dispatchEvent(new Event("cognis:route-will-change"));
            return [before, registered()];
        })()`),
            [
                [true, true],
                [false, false],
            ],
        );
    },
);

test(
    "local sign-in recovers a pending email verification after an incompatible provider load",
    { skip: !executable, timeout: 60000 },
    async (context) => {
        let submitted = false;
        let catalogReads = 0;
        const pending = {
            loginIntegrationId: "tfa",
            loginUrl: "/login",
            loginAttemptId: "login_attempt_aaaaaaaaaaaaaaaaaaaaaaaa",
            methods: [
                {
                    id: "smtp",
                    name: "Email",
                    stringsBaseUrl: "/static/adapters/tfa/smtp/languages",
                    loginUi: {
                        placeholderKey:
                            "ui.app.login.tfa.code_placeholder_smtp",
                        supportsResend: true,
                        challengeOnSelect: true,
                    },
                    challenge: {
                        resendAvailableAt: new Date(
                            Date.now() + 60_000,
                        ).toISOString(),
                    },
                },
            ],
        };
        const server = await serveLoginFixture({
            apiHandler(request, response, { pathname }) {
                if (pathname === "/api/v1/auth/login-ui") {
                    const scriptUrl =
                        ++catalogReads === 1
                            ? "/static/reuse/escape-html.js"
                            : "/static/gateways/tfa/login-flow.js";
                    response.end(
                        JSON.stringify({
                            data: {
                                methods: [
                                    {
                                        id: "local",
                                        name: "Local",
                                        credential: true,
                                    },
                                ],
                                integrations: [{ id: "tfa", scriptUrl }],
                            },
                        }),
                    );
                    return true;
                }
                if (
                    pathname === "/api/v1/auth/login" &&
                    request.method === "POST"
                ) {
                    submitted = true;
                    response.end(JSON.stringify({ data: pending }));
                    return true;
                }
                if (pathname === "/api/v1/auth/login-attempt") {
                    response.end(
                        JSON.stringify({ data: submitted ? pending : null }),
                    );
                    return true;
                }
                return false;
            },
        });
        context.after(() => server.close());
        const browser = await launchChromium(executable);
        context.after(() => browser.close());
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("window.fixtureReady === true");
        await browser.evaluate(`(() => {
            document.querySelector("#login-username").value = "fixture-account";
            document.querySelector("#login-password").value = "fixture-password";
            document.querySelector("#login-form").requestSubmit();
        })()`);
        await browser.waitFor(
            '!document.querySelector("#login-continuation-retry").hidden',
        );
        assert.equal(
            await browser.evaluate(
                'document.querySelector("#login-form-submit").checkVisibility()',
            ),
            false,
        );
        assert.match(
            await browser.evaluate("document.body.textContent"),
            /Sign-in verification couldn’t load/,
        );
        await browser.evaluate(
            'document.querySelector("#login-continuation-retry").click()',
        );
        await browser.waitFor(
            'Boolean(document.querySelector("#login-tfa-code")?.checkVisibility())',
        );
        assert.equal(
            await browser.evaluate(
                'document.querySelector("#login-form-submit").checkVisibility()',
            ),
            true,
        );
        assert.equal(
            await browser.evaluate(
                'document.querySelector("#login-continuation-retry").checkVisibility()',
            ),
            false,
        );
        assert.equal(catalogReads, 2);
        assert.equal(
            server.requests.filter(
                ({ method, pathname }) =>
                    method === "POST" && pathname === "/api/v1/auth/login",
            ).length,
            1,
        );
        assert.ok(
            server.requests.every(
                ({ pathname }) => pathname !== "/api/v1/tfa/login/resend",
            ),
        );
    },
);
