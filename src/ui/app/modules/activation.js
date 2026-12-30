export { mountConfigurationLinks } from "./activation-guidance.js";
import { setModuleEnabled } from "./api.js";
import { enableModuleWithIntegrityAcknowledgement } from "./integrity.js";
import {
    assertRequiredModulePreferences,
    missingRequiredModulePreferenceKeys,
    openModulePreferences,
} from "./preferences.js";
import { presentActivationGuidance } from "./activation-guidance.js";

export function modulePreferenceLabels(i18n) {
    return {
        i18n,
        title: i18n.translate("ui.app.modules.preferences_title"),
        save: i18n.translate("ui.reuse.save"),
        cancel: i18n.translate("ui.reuse.cancel"),
        information: i18n.translate("ui.reuse.more_information"),
    };
}

export function enableModuleWithIntegrityCheck(moduleId, i18n) {
    return enableModuleWithIntegrityAcknowledgement(moduleId, {
        title: i18n.translate("ui.app.modules.integrity_title"),
        warning: i18n.translate("ui.app.modules.integrity_warning"),
        missingShasum: i18n.translate(
            "ui.app.modules.integrity_missing_shasum",
        ),
        missingFile: i18n.translate("ui.app.modules.integrity_missing_file"),
        mismatch: i18n.translate("ui.app.modules.integrity_mismatch"),
        expected: i18n.translate("ui.app.modules.integrity_expected"),
        actual: i18n.translate("ui.app.modules.integrity_actual"),
        acknowledge: i18n.translate("ui.app.modules.integrity_acknowledge"),
        cancel: i18n.translate("ui.reuse.cancel"),
    });
}

export async function activateModule(module, i18n, signal) {
    const requiredMessage = i18n.translate("ui.app.modules.config_required");
    const configRouteAvailable = await prepareRequiredModulePreferences(
        module,
        i18n,
        requiredMessage,
    );
    if (configRouteAvailable === null) return null;
    if (!configRouteAvailable) {
        const result = await enableModuleWithIntegrityCheck(module.id, i18n);
        if (!result) return null;
        try {
            const configuredAfterEnable = await assertRequiredModulePreferences(
                module,
                requiredMessage,
            );
            if (configuredAfterEnable) {
                await presentActivationGuidance(module, i18n, signal);
                return result;
            }
        } catch (configError) {
            if (configError.code !== "module_config_required") {
                await setModuleEnabled(module.id, false);
                throw configError;
            }
        }
        try {
            const savedValues = await openModulePreferences(
                module,
                modulePreferenceLabels(i18n),
            );
            if (!savedValues) {
                await setModuleEnabled(module.id, false);
                return null;
            }
            assertSavedRequiredPreferences(
                module,
                savedValues,
                requiredMessage,
            );
        } catch (setupError) {
            await setModuleEnabled(module.id, false);
            throw setupError;
        }
        await presentActivationGuidance(module, i18n, signal);
        return result;
    }
    const result = await enableModuleWithIntegrityCheck(module.id, i18n);
    if (result) await presentActivationGuidance(module, i18n, signal);
    return result;
}

async function prepareRequiredModulePreferences(module, i18n, message) {
    try {
        const available = await assertRequiredModulePreferences(
            module,
            message,
        );
        if (!available) return false;
        return true;
    } catch (error) {
        if (error.code !== "module_config_required") throw error;
        const savedValues = await openModulePreferences(
            module,
            modulePreferenceLabels(i18n),
        );
        if (!savedValues) return null;
        assertSavedRequiredPreferences(module, savedValues, message);
        return true;
    }
}

function assertSavedRequiredPreferences(module, values, message) {
    const missingKeys = missingRequiredModulePreferenceKeys(
        module.ui?.preferences ?? [],
        values,
    );
    if (!missingKeys.length) return;
    const validationError = new Error(message);
    validationError.code = "module_config_required";
    throw validationError;
}

export function dispatchLifecycleRefresh(
    module,
    action,
    refreshNavigation = true,
) {
    window.dispatchEvent(
        new CustomEvent("cognis:module-lifecycle-changed", {
            detail: {
                action,
                moduleId: module.id,
                moduleUuid: module.uuid,
                status: module.status ?? "available",
            },
        }),
    );
    if (!refreshNavigation) return;
    window.dispatchEvent(new Event("cognis:navbar-plugins-refresh"));
    window.dispatchEvent(new Event("cognis:navbar-refresh"));
}
