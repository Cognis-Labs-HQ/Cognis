import type { IncomingMessage } from "node:http";
import {
    registerBootstrapFlow,
    type CapabilityContracts,
    type Ctx,
} from "@cognis/core";
import type { GatewayBootstrapContext } from "../../shared.js";
import type { CoreShareGateway } from "../gateway/index.js";
import type { LiveAccountTarget } from "../gateway/live-account-access.js";
import {
    resolveShareGuestId,
    resolveShareGuestSessionId,
} from "../reuse/share-guest.js";

interface GuestClaims {
    sub: string;
    role: "user";
    providerId: string;
    purpose: "share";
    setupPending: boolean;
}

/** Verifies guest credentials and rechecks their current grant on every admission. */
export function registerGuestCredentialAccess(
    ctx: GatewayBootstrapContext,
    gateway: CoreShareGateway,
): void {
    const root = ctx.capabilities.require<Ctx>("system:ctx");
    root.requireCapability<CapabilityContracts>("system:contracts").define(
        "share:getGuestProfileForSubject",
        {
            version: 1,
            kind: "function",
            description:
                "Look up display metadata for a stored Share guest subject.",
        },
    );
    ctx.capabilities.contribute(
        "share:getGuestProfileForSubject",
        gateway.getGuestProfileForSubject.bind(gateway),
    );
    const verify = ctx.capabilities.require<{
        (req: IncomingMessage, purpose: "share"): GuestClaims | null;
        (
            req: IncomingMessage,
            purpose: "session",
        ): { sub: string; purpose: "session"; setupPending: boolean } | null;
    }>("auth:readCredentialClaims");
    root.requireCapability<CapabilityContracts>("system:contracts").define(
        "share:getGuestClaims",
        {
            version: 1,
            kind: "function",
            description:
                "Verify a guest credential against its live Share grant. Resource consumers must additionally authorize their target capability.",
        },
    );
    const flow = registerBootstrapFlow(root, {
        id: "share:authenticateGuest",
        stages: ["classifyCredential", "validateGrant"],
    });
    flow.extend(
        "classifyCredential",
        { id: "share:classifyGuestCredential" },
        ({ input, data }) => {
            const claims = input as GuestClaims | null;
            if (
                claims?.purpose === "share" &&
                claims.role === "user" &&
                !claims.setupPending
            ) {
                data.claims = claims;
            }
        },
    );
    flow.extend(
        "validateGrant",
        { id: "share:validateGuestGrant" },
        async ({ data }) => {
            const claims = data.claims as GuestClaims | undefined;
            if (!claims) return;
            data.claims = null;
            const shareId = resolveShareGuestId(claims);
            const guestId = resolveShareGuestSessionId(claims);
            if (!shareId || !guestId) return;
            const record = await gateway.getTokenById(shareId);
            if (
                !record ||
                gateway.isTokenExpired(record) ||
                !record.grantedCapabilities.length
            )
                return;
            if (
                record.accessControls.recipients.some(
                    (recipient) => recipient.type === "user",
                )
            )
                return;
            const profile = await gateway.getGuestProfile(guestId);
            if (
                !profile ||
                profile.shareId !== shareId ||
                !Number.isFinite(Date.parse(profile.expiresAt)) ||
                Date.parse(profile.expiresAt) <= Date.now()
            )
                return;
            data.claims = claims;
        },
    );
    async function authenticate(
        req: IncomingMessage,
    ): Promise<GuestClaims | null> {
        const claims = verify(req, "share");
        const result = await root.flow.run("share:authenticateGuest", claims);
        return (result.data.claims as GuestClaims | null) ?? null;
    }

    ctx.capabilities.contribute("share:getGuestClaims", authenticate);
    root.requireCapability<CapabilityContracts>("system:contracts").define(
        "share:liveAccount",
        {
            version: 1,
            kind: "function",
            description:
                "Verify a current account credential and a recently resolved direct live Share grant.",
        },
    );
    ctx.capabilities.contribute(
        "share:liveAccount",
        async (request: IncomingMessage, target: LiveAccountTarget) => {
            const claims = verify(request, "session");
            if (!claims || claims.purpose !== "session" || claims.setupPending)
                return { authorized: false };
            const authorized = await gateway.authorizeLiveAccount(
                claims.sub,
                target,
            );
            return authorized
                ? { authorized: true, accountId: claims.sub }
                : { authorized: false };
        },
    );

    root.requireCapability<CapabilityContracts>("system:contracts").define(
        "share:liveGuest",
        {
            version: 1,
            kind: "function",
            description:
                "Admit a verified guest to a live resource and bind subsequent requests to that credential.",
        },
    );
    ctx.capabilities.contribute(
        "share:liveGuest",
        async (
            req: IncomingMessage,
            target: {
                resourceType: string;
                resourceId: string;
                requiredCapability: string;
            },
        ) => {
            if (
                !target?.resourceType?.trim() ||
                !target.resourceId?.trim() ||
                !target.requiredCapability?.trim()
            )
                return null;
            const claims = await authenticate(req);
            if (!claims) return null;
            const record = await gateway.getTokenById(
                resolveShareGuestId(claims),
            );
            if (
                !record ||
                gateway.isTokenExpired(record) ||
                record.resourceType !== target.resourceType ||
                record.resourceId !== target.resourceId ||
                !record.grantedCapabilities.includes(
                    target.requiredCapability,
                ) ||
                record.accessControls.recipients.some(
                    (recipient) => recipient.type === "user",
                )
            )
                return null;
            // Only the resource owner retains this verifier, for the lifetime of one admitted seat.
            const subject = claims.sub;
            return {
                subject,
                matches(request: IncomingMessage) {
                    const current = verify(request, "share");
                    return (
                        current?.sub === subject &&
                        current.purpose === "share" &&
                        current.role === "user" &&
                        !current.setupPending
                    );
                },
            };
        },
    );
}
