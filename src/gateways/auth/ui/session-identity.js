/**
 * Auth-owned, token-bound browser identity verification.
 * createSessionIdentityClient(apiFetch, getToken, log) exposes verify/get/clear.
 * Call verify inside authentication flows before interpreting an identity.
 */
export function createSessionIdentityClient(apiFetch, getToken, log) {
    const identities = new Map();
    const pending = new Map();
    let generation = 0;

    function get() {
        return identities.get(getToken()) ?? null;
    }

    function clear() {
        generation++;
        identities.clear();
        pending.clear();
    }

    async function verifyResult(token = getToken()) {
        if (!token) return null;
        if (pending.has(token)) return pending.get(token);
        const started = generation;
        const request = (async () => {
            await Promise.resolve();
            try {
                const response = await apiFetch(
                    "/api/v1/auth/session-identity",
                    {
                        accessToken: token,
                        suppressAccessDeniedEvent: true,
                    },
                );
                if (started !== generation) return null;
                if (!response.ok) {
                    if (response.status !== 401 && response.status !== 403)
                        throw new Error("session_identity_unavailable");
                    identities.delete(token);
                    let payload;
                    try {
                        payload = await response.json?.();
                    } catch (error) {
                        if (
                            started === generation &&
                            error?.name !== "AbortError"
                        )
                            void log?.(
                                "error",
                                "session_identity_denial_parse_failed",
                                {
                                    component: "auth-gateway",
                                    operation: "verifyResult",
                                    status: response.status,
                                    errorName: error?.name,
                                },
                            );
                    }
                    if (started !== generation) return null;
                    return {
                        identity: null,
                        reason:
                            response.status === 401 &&
                            payload?.error?.code === "session_timeout_changed"
                                ? "session_timeout_changed"
                                : "session_expired",
                    };
                }
                const identity = (await response.json())?.data;
                if (started !== generation) return null;
                if (
                    !identity ||
                    !["session", "share"].includes(identity.purpose) ||
                    typeof identity.sub !== "string" ||
                    !identity.sub ||
                    typeof identity.role !== "string"
                ) {
                    throw new Error("invalid_session_identity");
                }
                identities.delete(token);
                identities.set(token, Object.freeze({ ...identity }));
                while (identities.size > 2)
                    identities.delete(identities.keys().next().value);
                return { identity: identities.get(token) };
            } catch (error) {
                if (started === generation) identities.delete(token);
                throw error;
            } finally {
                if (pending.get(token) === request) pending.delete(token);
            }
        })();
        pending.set(token, request);
        return request;
    }

    async function verify(token = getToken()) {
        return (await verifyResult(token))?.identity ?? null;
    }

    return { verify, verifyResult, get, clear };
}
