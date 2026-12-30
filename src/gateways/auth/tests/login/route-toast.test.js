import "./static-contracts.js";
import assert from "node:assert/strict";
import test from "node:test";
const {
    createLoginReasonNotifier,
    createRouteScopedToast,
    showLoginReasonToast,
} = await import("../../ui/login-page/client-loaders.js");

test("login route toasts dismiss when navigation aborts the page", () => {
    const controller = new AbortController();
    const calls = [];
    const showToast = createRouteScopedToast((message, options) => {
        const call = { message, options, dismissed: false };
        calls.push(call);
        return () => {
            call.dismissed = true;
        };
    }, controller.signal);

    const dismiss = showLoginReasonToast({
        reason: "session_expired",
        i18n: { translate: (key) => key },
        showToast,
    });

    assert.equal(typeof dismiss, "function");
    assert.equal(calls[0].options.permanent, true);
    assert.equal(calls[0].dismissed, false);
    controller.abort();
    assert.equal(calls[0].dismissed, true);
});

test("login reason notifier only shows a permanent reason once", () => {
    let count = 0;
    const notify = createLoginReasonNotifier({
        reason: "session_expired",
        i18n: { translate: (key) => key },
        showToast: () => {
            count += 1;
            return () => undefined;
        },
    });

    assert.equal(notify(), true);
    assert.equal(notify(), false);
    assert.equal(count, 1);
});

test("login reason helper skips unknown reasons", () => {
    const result = showLoginReasonToast({
        reason: "unknown",
        i18n: { translate: (key) => key },
        showToast: () => assert.fail("unexpected toast"),
    });

    assert.equal(result, null);
});

test("login reason helper reports SSO callback failures", () => {
    let message = "";
    showLoginReasonToast({
        reason: "sso_callback_failed",
        i18n: { translate: (key) => key },
        showToast: (value) => {
            message = value;
            return () => undefined;
        },
    });

    assert.equal(message, "ui.app.login.reason.sso_callback_failed");
});

for (const reason of ["session_unavailable", "tfa_unavailable"]) {
    test(`login reason translates ${reason}`, () => {
        let message;
        showLoginReasonToast({
            reason,
            i18n: { translate: (key) => `translated:${key}` },
            showToast: (value) => {
                message = value;
            },
        });
        assert.equal(message, "translated:ui.app.login.error.generic");
    });
}

test("a changed timeout explains the invalidated session at login", () => {
    let toast;
    showLoginReasonToast({
        reason: "session_timeout_changed",
        i18n: { translate: (key) => key },
        showToast: (message, options) => {
            toast = { message, ...options };
        },
    });
    assert.deepEqual(toast, {
        message: "ui.app.login.reason.session_timeout_changed",
        variant: "error",
        permanent: true,
    });
});
