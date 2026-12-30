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

const openGuide = 'document.querySelector("#login-continuation-help").click()';
const nextStep =
    "document.querySelector('.tutorial-actions [data-action=next]').click()";

async function assertGuideStep(browser, target, message) {
    await browser.waitFor(`(() => {
        const spotlight = document.querySelector(".tutorial-spotlight:not([hidden])")?.getBoundingClientRect();
        const target = document.querySelector(${JSON.stringify(target)})?.getBoundingClientRect();
        return document.querySelector(".tutorial-body")?.textContent.includes(${JSON.stringify(message)}) &&
            spotlight?.width > 0 && target?.width > 0 &&
            Math.abs(spotlight.x + spotlight.width / 2 - target.x - target.width / 2) < 10 &&
            Math.abs(spotlight.y + spotlight.height / 2 - target.y - target.height / 2) < 10;
    })()`);
}

test(
    "frameless Login scrolls only when needed and guests can replay its conditional guide",
    { skip: !executable, timeout: 60000 },
    async (context) => {
        const server = await serveLoginFixture({
            apiResponses: {
                "/api/v1/auth/registration-config": {
                    data: { registrationsEnabled: true },
                },
                "/api/v1/auth/login-ui": {
                    data: {
                        methods: [
                            {
                                id: "local",
                                name: "Local",
                                credential: true,
                                forgotPassword: true,
                            },
                            {
                                id: "example-sso",
                                name: "Example SSO",
                                loginButton: {
                                    iconUrl:
                                        "/static/assets/icons/cognis-icon.png",
                                    label: "Sign in with Example",
                                },
                            },
                        ],
                    },
                },
            },
        });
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

        await browser.waitFor(
            'Boolean(document.querySelector("#login-request-link"))',
        );
        await browser.evaluate(openGuide);
        await assertGuideStep(
            browser,
            "#login-username",
            "Enter the username and password",
        );
        await browser.evaluate(nextStep);
        await assertGuideStep(
            browser,
            "#login-request-link",
            "Request a password recovery link",
        );
        await browser.evaluate(nextStep);
        await assertGuideStep(
            browser,
            "#login-signup-callout",
            "create a Cognis account",
        );
        await browser.evaluate(nextStep);
        await assertGuideStep(browser, "#sso-buttons", "sign-in provider");
        await browser.evaluate(nextStep);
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

for (const expires of [false, true])
    test(
        expires
            ? "retrying an expired verification restores credentials and SSO after partial presentation"
            : "local sign-in recovers a pending email verification after an incompatible provider load",
        { skip: !executable, timeout: 60000 },
        async (context) => {
            let submitted = false;
            let expired = false;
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
                                ? expires
                                    ? "/partial-prompt.js"
                                    : "/static/reuse/escape-html.js"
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
                                        ...(expires
                                            ? [
                                                  {
                                                      id: "fixture-sso",
                                                      name: "Fixture SSO",
                                                      loginButton: {
                                                          label: "Fixture SSO",
                                                          iconUrl:
                                                              "/static/assets/reuse/check.svg",
                                                      },
                                                  },
                                              ]
                                            : []),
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
                        if (request.method === "DELETE") {
                            response.statusCode = 503;
                            response.end();
                            return true;
                        }
                        response.end(
                            JSON.stringify({
                                data: submitted && !expired ? pending : null,
                            }),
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
            if (expires) {
                assert.equal(
                    await browser.evaluate(
                        'document.querySelector("#login-credential-fields").hidden && document.querySelector("#sso-buttons").hidden',
                    ),
                    true,
                );
            }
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
            if (!expires) {
                await browser.evaluate(openGuide);
                await assertGuideStep(
                    browser,
                    "#login-continuation-retry",
                    "Use Retry",
                );
                await browser.evaluate(nextStep);
                await assertGuideStep(
                    browser,
                    "#login-continuation-cancel",
                    "Use Cancel",
                );
                await browser.evaluate(nextStep);
                await browser.waitFor(
                    '!document.querySelector(".tutorial-actions")',
                );
            }
            expired = expires;
            await browser.evaluate(
                'document.querySelector("#login-continuation-retry").click()',
            );
            if (expires) {
                await browser.waitFor(
                    'document.querySelector("#login-form-submit").checkVisibility() && document.querySelector("#login-username").checkVisibility() && document.querySelector("#login-password").checkVisibility() && document.querySelector("#sso-buttons button")?.checkVisibility()',
                );
                assert.equal(
                    await browser.evaluate(
                        'document.querySelector("#login-continuation-cancel").hidden',
                    ),
                    true,
                );
                assert.equal(
                    await browser.evaluate(
                        'document.querySelector("#login-assurance-fields").hidden',
                    ),
                    true,
                );
                return;
            }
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
            for (const width of [1440, 463, 245]) {
                await browser.resize(width, 720);
                const placement = await browser.evaluate(`(() => {
                    const panel = document.querySelector(".auth-panel").getBoundingClientRect();
                    const help = document.querySelector("#login-continuation-help");
                    const cancel = document.querySelector("#login-continuation-cancel");
                    const icon = help.querySelector(".tutorial-help-icon");
                    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
                    const expectedSize = matchMedia("(max-width: 640px), (any-pointer: coarse)").matches ? 44 : rem * 1.5;
                    const bounds = help.getBoundingClientRect();
                    return {
                        topRight: Math.abs(bounds.top - panel.top - rem / 2) <= 1 &&
                            Math.abs(panel.right - bounds.right - rem / 2) <= 1,
                        size: [bounds.width, bounds.height],
                        expectedSize,
                        icon: getComputedStyle(icon).maskImage,
                        label: help.getAttribute("aria-label"),
                        cancelVisible: cancel.parentElement.classList.contains("auth-continuation-actions") &&
                            cancel.checkVisibility(),
                    };
                })()`);
                assert.equal(
                    placement.topRight,
                    true,
                    JSON.stringify(placement),
                );
                assert.deepEqual(placement.size, [
                    placement.expectedSize,
                    placement.expectedSize,
                ]);
                assert.match(placement.icon, /tutorial-help\.svg/);
                assert.equal(placement.label, "Sign-in help");
                assert.equal(placement.cancelVisible, true);
            }

            await browser.resize(463, 720);
            await browser.evaluate(openGuide);
            await assertGuideStep(
                browser,
                "#login-assurance-fields",
                "Enter the code from the selected verification method",
            );
            await browser.evaluate(nextStep);
            await assertGuideStep(
                browser,
                "#login-continuation-cancel",
                "Use Cancel",
            );
            await browser.evaluate(nextStep);
            await browser.waitFor(
                '!document.querySelector(".tutorial-actions")',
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
                    ({ pathname }) => !pathname.endsWith("/tfa/login/resend"),
                ),
            );
            assert.equal(
                await browser.evaluate(
                    'document.querySelector("#login-tfa-code").required',
                ),
                true,
            );
            await browser.evaluate(
                'document.querySelector("#login-continuation-cancel").click()',
            );
            await browser.waitFor(
                `document.body.textContent.includes("Couldn’t cancel sign-in. Select Cancel again to retry.")`,
            );
            assert.equal(
                await browser.evaluate(`(() => {
                    const code = document.querySelector("#login-tfa-code");
                    const cancel = document.querySelector("#login-continuation-cancel");
                    return code.checkVisibility() && !code.disabled && code.required &&
                        cancel.checkVisibility() && !cancel.disabled &&
                        !document.querySelector("#login-continuation-retry").checkVisibility();
                })()`),
                true,
            );
            assert.equal(
                server.requests.filter(
                    ({ method, pathname }) =>
                        method === "DELETE" &&
                        pathname === "/api/v1/auth/login-attempt",
                ).length,
                1,
            );
            // A fresh visit after server expiry should restore credential entry.
            expired = true;
            await browser.command("Page.navigate", { url: server.url });
            await browser.waitFor("window.fixtureReady === true");
            await browser.waitFor(
                'document.querySelector("#login-username").checkVisibility()',
            );
            const valid = await browser.evaluate(`(() => {
                document.querySelector("#login-username").value = "fixture-account";
                document.querySelector("#login-password").value = "fixture-password";
                const form = document.querySelector("#login-form");
                const valid = form.checkValidity();
                form.requestSubmit();
                return valid;
            })()`);
            assert.equal(valid, true);
            await browser.waitFor(
                'document.querySelector("#login-tfa-code")?.checkVisibility()',
            );
            assert.equal(
                server.requests.filter(
                    ({ method, pathname }) =>
                        method === "POST" && pathname === "/api/v1/auth/login",
                ).length,
                2,
            );
        },
    );
