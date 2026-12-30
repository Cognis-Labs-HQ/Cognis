import test from "node:test";
import assert from "node:assert/strict";
import { bindComponentToggle } from "../../app/administration/reuse/component-status.js";
import { Control, localizedRows } from "./fixtures/rows.js";

function fixture(locale = "en") {
    const { i18n } = localizedRows(locale);
    const toggle = new Control();
    const notices = [];
    const logs = [];
    let refreshes = 0;
    const controls = {
        getState: () => ({
            i18n,
            gatewayById: new Map([["registration", { name: "Registration" }]]),
            moduleById: new Map([["example", { name: "Example module" }]]),
        }),
        showToast(message, options) {
            const notice = { message, ...options };
            notices.push(notice);
            return () => {
                notice.dismissed = true;
            };
        },
        log: (...args) => logs.push(args),
        reconcile: async () => {
            refreshes++;
        },
    };
    toggle.checked = true;
    return { toggle, controls, notices, logs, refreshes: () => refreshes };
}

test("slow changes lock the switch and dismiss progress on completion", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const host = fixture();
    const response = Promise.withResolvers();
    let requests = 0;
    host.controls.toggleModule = () => {
        requests++;
        return response.promise;
    };
    bindComponentToggle(host.toggle, host.controls, (status) =>
        status.toggleModule("example", "enable"),
    );
    const pending = host.toggle.fire("change");
    assert.equal(host.toggle.disabled, true);
    await host.toggle.fire("change");
    assert.equal(requests, 1);
    assert.deepEqual(host.notices, []);
    context.mock.timers.tick(500);
    assert.equal(host.notices[0].message, "Updating Example module…");
    response.resolve({ ok: true });
    await pending;
    assert.equal(host.toggle.disabled, false);
    assert.equal(host.toggle.checked, true);
    assert.equal(host.notices[0].dismissed, true);
    assert.deepEqual(host.notices[1], {
        message: "Example module enabled.",
        variant: "success",
    });
});

test("a failed dependency stops activation, restores the switch and logs only safe context", async () => {
    const host = fixture();
    host.controls.toggleGateway = async () => {
        throw new TypeError("private transport details");
    };
    let activated = false;
    bindComponentToggle(host.toggle, host.controls, async (status) => {
        await status.toggleGateway("registration", "enable");
        activated = true;
    });
    await host.toggle.fire("change");
    assert.equal(activated, false);
    assert.equal(host.toggle.checked, false);
    assert.equal(host.toggle.disabled, false);
    assert.equal(host.refreshes(), 1);
    assert.deepEqual(host.notices, [
        { message: "Could not enable Registration.", variant: "error" },
    ]);
    assert.equal(host.logs[0][1], "administration_component_status_failed");
    assert.doesNotMatch(JSON.stringify(host.logs), /private transport/);
});

for (const locale of ["en", "de", "id", "ja"]) {
    test(
        locale +
            " reports successful dependencies separately from a rejected adapter change",
        async () => {
            const host = fixture(locale);
            host.controls.toggleGateway = async () => ({ ok: true });
            host.controls.toggleAdapter = async () => ({
                ok: false,
                status: 403,
            });
            bindComponentToggle(host.toggle, host.controls, async (status) => {
                await status.toggleGateway("registration", "enable");
                await status.toggleAdapter("registration", "public", "enable", {
                    name: "Public Registration",
                });
            });
            await host.toggle.fire("change");
            assert.deepEqual(
                host.notices.map((notice) => notice.variant),
                ["success", "error"],
            );
            assert.match(host.notices[0].message, /Registration/);
            assert.match(host.notices[1].message, /Public Registration/);
            assert.equal(host.logs[0][2].status, 403);
            assert.equal(host.refreshes(), 1);
        },
    );
}
