import assert from "node:assert/strict";
import type { Ctx } from "@cognis/core";
import type { RouteRegistry } from "../../../../api/reuse/route-registry.js";
import {
    dispatchRoute,
    RequestRecorder,
    ResponseRecorder,
} from "../../../../api/tests/reuse/route-test-helpers.js";

export async function exerciseGuestConsent(
    routeRegistry: RouteRegistry,
    flowCtx: Ctx,
    publicToken: string,
): Promise<ResponseRecorder> {
    const resolveUrl = new URL(
        `http://localhost/api/v1/share/resolve/${encodeURIComponent(publicToken)}`,
    );
    const resolveGuest = async (acceptedConsentRevision?: string) => {
        const response = new ResponseRecorder();
        await dispatchRoute(
            routeRegistry,
            new RequestRecorder(
                acceptedConsentRevision
                    ? {
                          method: "POST",
                          body: JSON.stringify({ acceptedConsentRevision }),
                      }
                    : { method: "GET" },
            ),
            response,
            resolveUrl,
        );
        return response;
    };
    const initialChallenge = await resolveGuest();
    assert.equal(initialChallenge.statusCode, 409);
    assert.equal(initialChallenge.headers["cache-control"], "no-store");
    const initialBody = JSON.parse(initialChallenge.payload);
    assert.equal(initialBody.error.code, "guest_consent_required");
    assert.deepEqual(Object.keys(initialBody.data), ["consent"]);
    assert.deepEqual(initialBody.data.consent.documents, []);

    let documentVersion = "terms-one";
    flowCtx.flow.extend(
        "share:loadGuestConsentDocuments",
        "collect",
        { id: "test:published-guest-terms" },
        () => [
            {
                path: "/terms-of-service",
                version: documentVersion,
                titleKey: "test.terms.title",
                stringsBaseUrl: "/static/modules/fixture/languages",
            },
        ],
    );
    const consentResponse = await resolveGuest(
        initialBody.data.consent.revision,
    );
    assert.equal(consentResponse.statusCode, 409);
    const { consent } = JSON.parse(consentResponse.payload).data;
    assert.equal(consent.documents[0].version, "terms-one");
    documentVersion = "terms-two";
    const staleResponse = await resolveGuest(consent.revision);
    assert.equal(staleResponse.statusCode, 409);
    const currentConsent = JSON.parse(staleResponse.payload).data.consent;
    assert.notEqual(currentConsent.revision, consent.revision);
    const resolveResponse = await resolveGuest(currentConsent.revision);
    assert.equal(resolveResponse.statusCode, 200);

    documentVersion = "";
    const unavailable = await resolveGuest(currentConsent.revision);
    assert.equal(unavailable.statusCode, 503);
    assert.equal(
        JSON.parse(unavailable.payload).error.code,
        "guest_consent_unavailable",
    );
    documentVersion = "terms-two";
    return resolveResponse;
}
