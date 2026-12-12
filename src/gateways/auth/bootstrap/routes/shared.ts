import type { IncomingMessage, ServerResponse } from "node:http";

export interface AuthRouteLogMetadata {
    component: string;
    method: string;
    path: string;
    [key: string]: unknown;
}

export type AuthGatewayRouteHandler = (
    req: IncomingMessage,
    res: ServerResponse,
    url: URL,
    logMetadata: AuthRouteLogMetadata,
) => Promise<boolean>;

export interface LoginFlowSessionResult {
    outcome: string;
    emailRequired?: boolean;
    authorizationFailureReason?: string;
    pendingAccountCreation?: {
        providerId: string;
        session: {
            accountId: string;
            provider: string;
            externalUserId?: string;
            email?: string;
            displayName?: string;
            role?: string;
        };
    };
    accountId?: string;
    displayName?: string;
    provider?: string;
    providerId?: string;
    role?: string;
    isFounder?: boolean;
    token?: string;
    ttlSeconds?: number | null;
    loginAttemptId?: string;
    loginIntegrationId?: string;
    loginContinuationMarker?: string;
    methods?: unknown[];
    userValidationMode?: string;
    requiredUserValidation?: unknown;
}
