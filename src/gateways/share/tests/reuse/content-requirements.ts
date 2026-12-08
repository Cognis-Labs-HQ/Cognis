import assert from "node:assert/strict";
import type { Ctx } from "@cognis/core";
import type { RouteRegistry } from "../../../../api/reuse/route-registry.js";
import {
    dispatchRoute,
    RequestRecorder,
    ResponseRecorder,
} from "../../../../api/tests/reuse/route-test-helpers.js";

export async function exerciseContentRequirements(
    routeRegistry: RouteRegistry,
    flowCtx: Ctx,
    publicToken: string,
): Promise<ResponseRecorder> {
    const resolveUrl = new URL(
        `http://localhost/api/v1/share/resolve/${encodeURIComponent(publicToken)}`,
    );
    const resolveGuest = async (
        requirementResponses?: Record<string, unknown>,
    ) => {
        const response = new ResponseRecorder();
        await dispatchRoute(
            routeRegistry,
            new RequestRecorder(
                requirementResponses
                    ? {
                          method: "POST",
                          body: JSON.stringify({ requirementResponses }),
                      }
                    : { method: "GET" },
            ),
            response,
            resolveUrl,
        );
        return response;
    };
    const unguarded = await resolveGuest();
    assert.equal(unguarded.statusCode, 200);

    let answer = "current";
    const id = "fixture:requestCheck";
    flowCtx.flow.extend(
        "share:loadContent",
        "checkRequirements",
        { id },
        ({ input }) => {
            const request = input as {
                viewer: string;
                responses?: Record<string, unknown>;
            };
            if (request.viewer === "account") return { status: "allowed" };
            if (!answer) throw new Error("fixture_check_unavailable");
            return request.responses?.[id] === answer
                ? { status: "allowed" }
                : {
                      status: "required",
                      requirement: { id, challenge: { attempt: answer } },
                  };
        },
    );

    const pending = await resolveGuest();
    assert.equal(pending.statusCode, 409);
    assert.equal(pending.headers["cache-control"], "no-store");
    assert.deepEqual(JSON.parse(pending.payload), {
        error: { code: "share_requirements_pending" },
        data: { requirements: [{ id, challenge: { attempt: "current" } }] },
    });
    answer = "changed";
    const stale = await resolveGuest({ [id]: "current" });
    assert.equal(stale.statusCode, 409);
    assert.equal(
        JSON.parse(stale.payload).data.requirements[0].challenge.attempt,
        answer,
    );
    const resolved = await resolveGuest({ [id]: answer });
    assert.equal(resolved.statusCode, 200);

    answer = "";
    const unavailable = await resolveGuest({ [id]: "changed" });
    assert.equal(unavailable.statusCode, 503);
    assert.deepEqual(JSON.parse(unavailable.payload), {
        error: { code: "share_requirements_unavailable" },
    });
    answer = "changed";
    return resolved;
}
