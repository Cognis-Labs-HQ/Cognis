import assert from "node:assert/strict";
import test from "node:test";
import {
    createButtonCooldowns,
    responseCooldownSeconds,
    startButtonCountdown,
} from "../reuse/button-countdown.js";

function clock(context) {
    context.mock.timers.enable({ apis: ["Date", "setInterval"], now: 1000 });
    return context.mock.timers;
}

test("countdown restores its label on expiry, cancellation and replacement", (context) => {
    const time = clock(context);
    const button = { textContent: "Send", disabled: false };
    const cancel = startButtonCountdown(button, 3);
    assert.deepEqual(button, { textContent: "Send (3s)", disabled: true });
    time.tick(1000);
    assert.equal(button.textContent, "Send (2s)");
    const controller = new AbortController();
    startButtonCountdown(button, 4, { signal: controller.signal });
    cancel();
    time.tick(2000);
    assert.deepEqual(button, { textContent: "Send (2s)", disabled: true });
    controller.abort();
    assert.deepEqual(button, { textContent: "Send", disabled: false });
    startButtonCountdown(button, 1);
    time.tick(1000);
    assert.deepEqual(button, { textContent: "Send", disabled: false });
});

test("a send locks immediately, survives rerender, and only cools down its recipient", async (context) => {
    const time = clock(context);
    const sends = createButtonCooldowns();
    const button = { textContent: "Test" };
    const replacement = { textContent: "Test" };
    let release;
    const first = sends.run(
        button,
        "one",
        () =>
            new Promise((resolve) => {
                release = resolve;
            }),
    );
    assert.ok(button.disabled);
    await sends.run(button, "one", () => assert.fail("duplicate request"));
    sends.bind(replacement, "one");
    sends.bind(button, "two");
    assert.equal(button.disabled, false);
    assert.ok(replacement.disabled);
    release(new Response(null, { headers: { "RateLimit-Reset": "15" } }));
    await first;
    assert.equal(replacement.textContent, "Test (15s)");
    assert.equal(button.disabled, false);
    time.tick(9000);
    sends.bind(button, "one");
    assert.equal(button.textContent, "Test (6s)");
    time.tick(6000);
    assert.equal(button.disabled, false);
    assert.equal(replacement.disabled, false);
});

test("a server retry delays only the requested interval and transport failures unlock", async (context) => {
    const time = clock(context);
    const sends = createButtonCooldowns();
    const button = { textContent: "Resend" };
    await sends.run(
        button,
        "user",
        async () =>
            new Response(null, {
                status: 429,
                headers: { "Retry-After": "2" },
            }),
    );
    assert.equal(button.textContent, "Resend (2s)");
    time.tick(2000);
    await assert.rejects(
        sends.run(button, "user", async () => {
            throw new Error("offline");
        }),
        /offline/,
    );
    assert.deepEqual(button, { textContent: "Resend", disabled: false });
});

test("server headers determine the cooldown, including Retry-After dates with clock skew", () => {
    assert.equal(responseCooldownSeconds(new Response()), 0);
    assert.equal(
        responseCooldownSeconds(
            new Response(null, { headers: { "RateLimit-Reset": "27" } }),
        ),
        27,
    );
    const headers = {
        Date: "Wed, 21 Oct 2015 07:28:00 GMT",
        "Retry-After": "Wed, 21 Oct 2015 07:28:09 GMT",
    };
    assert.equal(
        responseCooldownSeconds(new Response(null, { status: 429, headers })),
        9,
    );
    assert.equal(
        responseCooldownSeconds(new Response(null, { status: 400, headers })),
        0,
    );
});
