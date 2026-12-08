import { createHash } from "node:crypto";
import type { GatewayBootstrapContext } from "../../shared.js";
import {
    getFirstMatchingStageResult,
    getFirstStageResult,
} from "../../../api/reuse/flow-helpers.js";
import type { CoreShareGateway } from "../gateway/index.js";
import { resolveShareAccessResult } from "./access-resolution.js";
import {
    loadGuestConsent,
    type GuestConsentChallenge,
} from "./guest-consent.js";

const MAX_GUEST_TOKEN_TTL_SECONDS = 4 * 60 * 60;

export function registerShareGuestGrant(input: {
    ctx: GatewayBootstrapContext;
    gateway: CoreShareGateway;
}): void {
    const issueAccessToken = input.ctx.capabilities.get<
        (
            subject: string,
            role: "user" | "teacher" | "moderator" | "admin" | "owner",
            ttlSeconds: number | null,
            options?: {
                providerId?: string;
                purpose?: "session" | "password-reset" | "share";
            },
        ) => string
    >("auth:issueAccessToken");

    input.ctx.flow.extend(
        "resolve-share-token",
        "issue-guest-token",
        { id: "share-gateway:issue-guest-token" },
        async (stageCtx) => {
            const tokenResult = getFirstStageResult(
                stageCtx.stageResults,
                "validate-token",
            ) as {
                valid?: boolean;
                tokenRecord?: {
                    id?: string;
                    expiresAt?: string;
                };
                reason?: string;
            } | null;
            const resourceResult = getFirstMatchingStageResult(
                stageCtx.stageResults,
                "resolve-resource",
                (result) =>
                    Boolean((result as { resolved?: boolean })?.resolved),
            ) as {
                resolved?: boolean;
            } | null;
            const accessResult = resolveShareAccessResult(
                stageCtx.stageResults,
            );
            if (!tokenResult?.valid) {
                return {
                    issued: false,
                    reason: tokenResult?.reason ?? "invalid_token",
                };
            }
            if (!resourceResult?.resolved) {
                return { issued: false, reason: "resource_unavailable" };
            }
            if (accessResult && accessResult.allowed === false) {
                return { issued: false, reason: "forbidden" };
            }
            if (accessResult?.directAccess === true) {
                // Direct-access branch: owners and invited participants keep
                // their account identity, while visitors continue below to
                // the scoped guest-token branch.
                return { issued: false, reason: "direct_access" };
            }
            if (!issueAccessToken || !tokenResult.tokenRecord?.id) {
                return { issued: false, reason: "auth_issue_unavailable" };
            }
            let consent: GuestConsentChallenge;
            try {
                consent = await loadGuestConsent(
                    input.ctx.flow,
                    tokenResult.tokenRecord.id,
                );
            } catch (error) {
                const log = input.ctx.log;
                log?.("error", "share_guest_consent_unavailable", {
                    component: "share-gateway",
                    operation: "loadGuestConsent",
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                });
                return { issued: false, reason: "guest_consent_unavailable" };
            }
            const acceptedRevision = (
                stageCtx.input as {
                    acceptedConsentRevision?: unknown;
                }
            ).acceptedConsentRevision;
            if (acceptedRevision !== consent.revision) {
                return { issued: false, consent };
            }

            const now = Date.now();
            const expiresAt = String(tokenResult.tokenRecord.expiresAt ?? "");
            const expiresAtMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
            const ttlSeconds = Number.isFinite(expiresAtMs)
                ? Math.floor((expiresAtMs - now) / 1000)
                : MAX_GUEST_TOKEN_TTL_SECONDS;
            if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
                return { issued: false, reason: "expired" };
            }
            const boundedTtlSeconds = Math.min(
                MAX_GUEST_TOKEN_TTL_SECONDS,
                ttlSeconds,
            );
            const guestProfile = await input.gateway.createGuestProfile({
                shareId: tokenResult.tokenRecord.id,
                ttlSeconds: boundedTtlSeconds,
            });
            const guestAccessToken = issueAccessToken(
                `share:${tokenResult.tokenRecord.id}:${guestProfile.guestId}`,
                "user",
                boundedTtlSeconds,
                {
                    providerId: "share",
                    purpose: "share",
                },
            );
            const guestKeyringAccountId = `share:${tokenResult.tokenRecord.id}:${guestProfile.guestId}`;
            stageCtx.data.guestAccessToken = guestAccessToken;
            stageCtx.data.guestKeyring = {
                accountId: guestKeyringAccountId,
                passphrase: createHash("sha256")
                    .update(`guest-keyring:${guestAccessToken}`)
                    .digest("base64url"),
            };
            stageCtx.data.guestProfile = {
                displayName: guestProfile.displayName,
                avatarKey: guestProfile.avatarKey,
            };
            input.ctx.log?.("info", "share_guest_consent_accepted", {
                component: "share-gateway",
                operation: "issueGuestToken",
                shareId: tokenResult.tokenRecord.id,
                guestId: guestProfile.guestId,
                revision: consent.revision,
            });
            return { issued: true };
        },
    );
}
