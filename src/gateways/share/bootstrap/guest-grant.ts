import { createHash } from "node:crypto";
import type { GatewayBootstrapContext } from "../../shared.js";
import {
    getFirstMatchingStageResult,
    getFirstStageResult,
} from "../../../api/reuse/flow-helpers.js";
import type { CoreShareGateway } from "../gateway/index.js";
import { resolveShareAccessResult } from "./access-resolution.js";
import { loadShareContent } from "./load-content.js";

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
                passwordRequired?: boolean;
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
            const shareId = tokenResult.tokenRecord?.id;
            if (!shareId) return { issued: false, reason: "invalid_token" };
            const viewer =
                accessResult?.directAccess === true ? "account" : "guest";
            const { requirementResponses } = stageCtx.input as {
                requirementResponses?: Readonly<Record<string, unknown>>;
            };
            const result = await loadShareContent(
                input.ctx.flow,
                {
                    shareId,
                    viewer,
                    responses: requirementResponses ?? Object.freeze({}),
                },
                async () => {
                    if (tokenResult.passwordRequired)
                        return { issued: false, reason: "password_required" };
                    if (viewer === "account")
                        return { issued: false, reason: "direct_access" };
                    if (!issueAccessToken)
                        return {
                            issued: false,
                            reason: "auth_issue_unavailable",
                        };
                    const now = Date.now();
                    const expiresAt = String(
                        tokenResult.tokenRecord?.expiresAt ?? "",
                    );
                    const expiresAtMs = expiresAt
                        ? Date.parse(expiresAt)
                        : Number.NaN;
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
                    const guestProfile = await input.gateway.createGuestProfile(
                        {
                            shareId,
                            ttlSeconds: boundedTtlSeconds,
                        },
                    );
                    const guestAccessToken = issueAccessToken(
                        `share:${shareId}:${guestProfile.guestId}`,
                        "user",
                        boundedTtlSeconds,
                        {
                            providerId: "share",
                            purpose: "share",
                        },
                    );
                    const guestKeyringAccountId = `share:${shareId}:${guestProfile.guestId}`;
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
                    return { issued: true };
                },
                input.ctx.log,
            );
            return "value" in result
                ? result.value
                : { issued: false, ...result };
        },
    );
}
