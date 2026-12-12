import type { RouteHandler } from "../../../api/reuse/route-registry.js";
import {
    CTX_CAPABILITY,
    registerBootstrapFlow,
    type Ctx,
    type LocalAccountStore,
} from "@cognis/core";
import { readJson, type GatewayBootstrapContext } from "../../shared.js";
import type { CoreRegistrationGateway } from "../gateway.js";

export const REGISTRATION_PREFLIGHT_FLOW = "registration:checkAccount";

const statusByError = new Map([
    ["registrations_disabled", 403],
    ["invalid_token", 400],
    ["inviter_not_found", 409],
    ["username_required", 400],
    ["username_invalid", 400],
    ["username_too_long", 400],
    ["username_not_lowercase", 400],
    ["username_taken", 409],
]);

type PreflightInput = { username: string; token?: unknown };

function firstRejection(results: unknown[] = []): string | undefined {
    return results.find(
        (result): result is string =>
            typeof result === "string" && Boolean(result),
    );
}

export function registerRegistrationPreflight({
    ctx,
    gateway,
    accountStore,
    isGatewayEnabled,
}: {
    ctx: Pick<GatewayBootstrapContext, "capabilities" | "flow" | "log">;
    gateway: Pick<
        CoreRegistrationGateway,
        "isInviteEnabled" | "isPublicEnabled" | "resolveInvite"
    >;
    accountStore: Pick<LocalAccountStore, "exists">;
    isGatewayEnabled: () => boolean;
}): RouteHandler {
    const root = ctx.capabilities.require<Ctx>(CTX_CAPABILITY);
    const preflight = registerBootstrapFlow(root, {
        id: REGISTRATION_PREFLIGHT_FLOW,
        stages: ["authorizeRegistration", "validateUsername"],
    });
    preflight.extend(
        "authorizeRegistration",
        { id: "registration:checkSignupPolicy" },
        async ({ input }) => {
            const { token } = input as PreflightInput;
            if (!isGatewayEnabled()) return "registrations_disabled";
            if (token === undefined)
                return gateway.isPublicEnabled()
                    ? null
                    : "registrations_disabled";
            if (!gateway.isInviteEnabled() || typeof token !== "string")
                return "invalid_token";
            const invite = await gateway.resolveInvite(token);
            if (!invite) return "invalid_token";
            return (await accountStore.exists(invite.inviterAccountId))
                ? null
                : "inviter_not_found";
        },
    );
    preflight.extend(
        "validateUsername",
        { id: "registration:checkUsernameAvailability" },
        ({ input, stageResults }) => {
            if (firstRejection(stageResults.authorizeRegistration)) return null;
            return ctx.capabilities.require<
                (username: string) => Promise<string | null>
            >("auth:checkRegistrationUsername")(
                (input as PreflightInput).username,
            );
        },
    );

    return async (request, response, url) => {
        if (
            url.pathname !== "/api/v1/registration/check" ||
            request.method !== "POST"
        )
            return false;
        const { username, token } = await readJson(request, { maxBytes: 2048 });
        let code;
        try {
            const { stageResults } = await ctx.flow.run(
                REGISTRATION_PREFLIGHT_FLOW,
                {
                    username:
                        typeof username === "string" ? username.trim() : "",
                    token,
                } satisfies PreflightInput,
            );
            code =
                firstRejection(stageResults.authorizeRegistration) ??
                firstRejection(stageResults.validateUsername);
        } catch (error) {
            ctx.log?.("error", "registration_username_check_failed", {
                component: "registration-gateway",
                operation: "checkRegistrationUsername",
                errorName: error instanceof Error ? error.name : "Error",
            });
            code = "username_check_unavailable";
        }
        const status = code ? (statusByError.get(code) ?? 503) : 204;
        response.writeHead(status, {
            "cache-control": "no-store",
            ...(code ? { "content-type": "application/json" } : {}),
        });
        response.end(
            code
                ? JSON.stringify({
                      error: {
                          code:
                              status === 503
                                  ? "username_check_unavailable"
                                  : code,
                      },
                  })
                : undefined,
        );
        return true;
    };
}
