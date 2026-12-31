import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { createDeliveryFixture } from "./fixtures/delivery.js";

test("sole method waits for actual transport outcome and returns only a current failure proof", async () => {
    const fixture = createDeliveryFixture();
    const first = fixture.begin(true);
    await nextTurn();
    fixture.deliveries[0].complete(
        "failed",
        "synthetic_transport_failure",
        true,
    );
    const failure = await first;
    assert.equal(failure.ready, false);
    assert.equal(failure.isCurrentDeliveryFailure?.(), true);
    const second = fixture.begin(true);
    await nextTurn();
    assert.equal(failure.isCurrentDeliveryFailure?.(), false);
    fixture.deliveries[1].complete("sent");
    assert.equal((await second).deliveryStatus, "sent");
    const third = fixture.begin(true);
    await nextTurn();
    fixture.deliveries[2].complete(
        "failed",
        "synthetic_transport_failure",
        true,
    );
    assert.equal((await third).isCurrentDeliveryFailure, undefined);
});

for (const scenario of [
    "cancelled",
    "expired",
    "uncategorized",
    "rejected",
    "admission",
] as const)
    test(`non-transport ${scenario} never authorizes a delivery fallback`, async () => {
        const fixture = createDeliveryFixture();
        if (scenario === "admission") fixture.state.failAdmission = true;
        const pending = fixture.begin(true);
        await nextTurn();
        if (scenario === "rejected") fixture.deliveries[0].reject();
        else if (scenario !== "admission")
            fixture.deliveries[0].complete("failed", scenario);
        const result = await pending;
        assert.equal(result.ready, false);
        assert.equal(result.isCurrentDeliveryFailure, undefined);
    });

test("alternate factor availability keeps admission nonblocking and does not permit fail-open", async () => {
    const fixture = createDeliveryFixture();
    const result = await fixture.begin();
    assert.equal(result.ready, true);
    assert.equal(result.deliveryStatus, "queued");
    fixture.deliveries[0].complete(
        "failed",
        "synthetic_transport_failure",
        true,
    );
    await nextTurn();
    assert.equal(result.isCurrentDeliveryFailure, undefined);
});

test("failed replacement admission cannot bypass a still-live older email challenge", async () => {
    const fixture = createDeliveryFixture();
    assert.equal((await fixture.begin()).ready, true);
    fixture.state.status = "failed";
    fixture.state.transportFailure = true;
    const replacement = await fixture.begin(true);
    assert.equal(replacement.ready, false);
    assert.equal(replacement.isCurrentDeliveryFailure, undefined);
    fixture.deliveries[0].complete("sent");
    assert.equal(
        (await fixture.verify(fixture.deliveries[0].code)).verified,
        true,
    );
});
