import { bindCapability } from "/static/reuse/capabilities.js";

const log = bindCapability("ui:log");

export function createLoginIntegrationLoader() {
    let configLoadPromise = null;

    function loadConfig() {
        if (!configLoadPromise) {
            configLoadPromise = fetch("/api/v1/auth/login-ui", {
                cache: "no-store",
            })
                .then(async (response) => {
                    if (!response.ok) {
                        throw new Error("login_ui_unavailable");
                    }
                    const payload = await response.json().catch(() => null);
                    const data = payload?.data ?? {};
                    return {
                        methods: Array.isArray(data.methods)
                            ? data.methods
                            : [],
                        integrations: Array.isArray(data.integrations)
                            ? data.integrations
                            : [],
                    };
                })
                .catch((error) => {
                    void log("error", "auth_login_integration_config_failed", {
                        component: "auth",
                        operation: "loadLoginIntegrationConfig",
                        errorName: error?.name,
                    });
                    return { methods: [], integrations: [] };
                });
        }
        return configLoadPromise;
    }

    async function loadClient(integrationId, createClient) {
        const pendingConfig = loadConfig();
        const config = await pendingConfig;
        const integration = config.integrations.find(
            (candidate) =>
                candidate?.id === integrationId &&
                typeof candidate.scriptUrl === "string" &&
                candidate.scriptUrl.trim().length > 0,
        );
        try {
            if (!integration) throw new Error("login_integration_unavailable");
            return await createClient(await import(integration.scriptUrl));
        } catch (error) {
            if (configLoadPromise === pendingConfig) configLoadPromise = null;
            void log("error", "auth_login_integration_load_failed", {
                component: "auth",
                operation: "loadLoginIntegration",
                errorName: error?.name,
            });
            return null;
        }
    }

    return { loadConfig, loadClient };
}
