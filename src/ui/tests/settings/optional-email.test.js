import * as countdown from "../../../ui/reuse/button-countdown.js";
import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import { escapeHtml } from "../../reuse/escape-html.js";

for (const notifyState of ["absent", "failed", "available", "unmounted"]) {
    test(`Settings account actions remain bound with Notify ${notifyState}`, async () => {
        const listeners = new Map(),
            requests = [],
            popups = [],
            toasts = [];
        class Element {
            constructor(dataset = {}) {
                this.dataset = dataset;
            }
        }
        class Input extends Element {
            constructor() {
                super();
                this.value = "confirmation-password";
            }
        }
        const section = { hidden: false };
        const root = {
            addEventListener: (type, handler) => listeners.set(type, handler),
            querySelector: (selector) =>
                selector === "#email-list"
                    ? {
                          closest: () => section,
                          innerHTML: "",
                      }
                    : null,
        };
        const emailClient =
            notifyState === "absent"
                ? null
                : {
                      request: async () => {
                          if (notifyState === "failed")
                              throw new Error("email_transport_unavailable");
                          return Response.json({ data: [] });
                      },
                  };
        const { initializeGeneralPreferences: initializeGeneralPreferences } =
            loadTestModule(
                new URL("../../app/settings/general-prefs.js", import.meta.url),
                {
                    "../../reuse/button-countdown.js": countdown,
                    "../../reuse/capabilities.js": createDiagnosticFixture(),
                    "../../reuse/escape-html.js": { escapeHtml },
                    "../../reuse/ui-ctx.js": {
                        uiCtx: { capabilities: { get: () => emailClient } },
                    },
                    "../../reuse/offline-state.js": { isOffline: () => false },
                    "../../reuse/api-client.js": {
                        apiFetch: async (path, options) => {
                            requests.push({
                                path,
                                body: JSON.parse(options.body),
                            });
                            return Response.json({ data: {} });
                        },
                    },
                    "../../reuse/popup.js": {
                        openPopup: async (options) => {
                            popups.push(options);
                        },
                    },
                    "../../reuse/validation-url.js": {
                        watchToken: () =>
                            assert.fail("no verification requested"),
                    },
                    "../../reuse/toast.js": {
                        showToast: (...args) => toasts.push(args),
                    },
                    "../../reuse/trusted-domains.js": {
                        matchesTrustedDomain: () => true,
                    },
                },
                {
                    HTMLElement: Element,
                    HTMLInputElement: Input,
                    window: { location: { replace() {} } },
                },
            );
        const lifetime = new AbortController();
        const preferences = initializeGeneralPreferences(root, {
            signal: lifetime.signal,
            i18n: { translate: (key) => key },
            username: "learner",
        });
        if (notifyState === "failed")
            await assert.rejects(
                preferences.init(),
                /email_transport_unavailable/,
            );
        else await preferences.init();
        assert.equal(section.hidden, notifyState === "absent");
        if (notifyState === "unmounted") {
            emailClient.trustedDomains = async () => [];
            let called = false;
            emailClient.request = async (path, options) => {
                called = true;
                assert.match(path, /\/resend$/);
                assert.equal(options.signal, lifetime.signal);
                // Simulate a response already being decoded as the page unmounts.
                return {
                    ok: true,
                    status: 200,
                    json: async () => {
                        lifetime.abort();
                        return { data: { watchToken: "fixture" } };
                    },
                };
            };
            await listeners.get("click")({
                target: new Element({
                    resendVerification: "learner@example.org",
                }),
            });
            assert.equal(called, true);
            assert.equal(lifetime.signal.aborted, true);
            assert.equal(popups.length, 0);
            assert.equal(toasts.length, 0);
            return;
        }
        for (const action of ["archive", "deactivate", "delete"]) {
            await listeners.get("click")({
                target: new Element({ accountAction: action }),
            });
            const popup = popups.at(-1);
            assert.ok(popup, `confirmation for ${action}`);
            await popup.onAction("confirm", {
                querySelector: () => new Input(),
            });
            assert.equal(
                requests.at(-1).path,
                "/api/v1/auth/account-lifecycle",
            );
            assert.equal(requests.at(-1).body.action, action);
            assert.equal(toasts.at(-1)[0], "ui.app.settings.danger_completed");
        }
        assert.equal(requests.length, 3);
    });
}
