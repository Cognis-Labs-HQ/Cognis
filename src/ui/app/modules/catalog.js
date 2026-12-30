import { bindCapability } from "../../reuse/capabilities.js";
import { loadAuthenticatedModuleAssets } from "./assets.js";
import { localizeModulePresentation } from "../../reuse/presentation.js";

const log = bindCapability("ui:log");

async function prepareCatalog(modules, i18n, signal) {
    signal?.throwIfAborted();
    await loadAuthenticatedModuleAssets(modules, { signal });
    await Promise.all(
        modules.map(async (module) => {
            try {
                await localizeModulePresentation(module, i18n);
                delete module.presentationError;
            } catch (error) {
                signal?.throwIfAborted();
                delete module.localizedPresentation;
                const missingTranslation =
                    error?.code === "missing_translation";
                module.presentationError = missingTranslation
                    ? "missing_translation"
                    : "presentation_unavailable";
                void log(
                    "error",
                    missingTranslation
                        ? "module_marketplace_translation_missing"
                        : "module_marketplace_presentation_unavailable",
                    {
                        component: "module-marketplace",
                        operation: "prepareCatalog",
                        moduleId: module.id,
                        moduleUuid: module.uuid,
                        errorName: error?.name,
                        errorCode: error?.code,
                        translationKey:
                            error?.code === "missing_translation"
                                ? error.key
                                : undefined,
                    },
                );
            }
        }),
    );
    signal?.throwIfAborted();
    return modules;
}

/** Prepare a complete replacement before exposing catalog keys to renderers. */
export function prepareInstalledCatalog(
    cached,
    installed,
    i18n,
    { signal } = {},
) {
    const modules = cached.map((module) => ({ ...module }));
    for (const installedModule of installed) {
        const known = modules.find(
            (module) => module.uuid === installedModule.uuid,
        );
        if (!known) {
            modules.push({ ...installedModule, installed: true });
            continue;
        }
        const catalogPresentation = Object.fromEntries(
            [
                "name",
                "summary",
                "description",
                "categories",
                "tags",
                "assets",
            ].map((field) => [field, known[field]]),
        );
        const catalogUi = known.ui;
        Object.assign(known, installedModule, {
            installed: true,
            catalogPresentation: { ...catalogPresentation, ui: catalogUi },
        });
        Object.assign(known, catalogPresentation);
    }
    return prepareCatalog(modules, i18n, signal);
}

/** Discovery must not mutate the published catalog while locale bundles load. */
export function prepareDiscoveredCatalog(
    current,
    discovered,
    i18n,
    { signal } = {},
) {
    const modules = current.map((module) => ({ ...module }));
    for (const incoming of discovered) {
        const known = modules.find((module) => module.uuid === incoming.uuid);
        if (!known) {
            modules.push({ ...incoming });
            continue;
        }
        const status = known.status;
        Object.assign(known, incoming);
        delete known.catalogPresentation;
        if (status) known.status = status;
    }
    return prepareCatalog(modules, i18n, signal);
}

/** A single server operation can change several providers, including dependents without tasks. */
export function reconcileLifecycle(
    previous,
    installed,
    dispatch,
    include = () => true,
) {
    const current = new Map(installed.map((module) => [module.uuid, module]));
    const changes = [];
    for (const prior of previous) {
        const module = current.get(prior.uuid);
        if (!module) {
            if (prior.status === "enabled")
                changes.push([{ ...prior, status: "available" }, "uninstall"]);
            continue;
        }
        if (module.restartRequired && !prior.restartRequired)
            changes.push([module, "update"]);
        else if (module.status === "enabled" && prior.status !== "enabled")
            changes.push([module, "enable"]);
        else if (prior.status === "enabled" && module.status !== "enabled")
            changes.push([module, "disable"]);
        current.delete(prior.uuid);
    }
    for (const module of current.values())
        if (module.status === "enabled") changes.push([module, "enable"]);

    // Notify each module, then invalidate routes and reload providers once.
    const observed = changes.filter(([module]) => include(module.uuid));
    observed.forEach(([module, action], index) =>
        dispatch(module, action, index === observed.length - 1),
    );
}
