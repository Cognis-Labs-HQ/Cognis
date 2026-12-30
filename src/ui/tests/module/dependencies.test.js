import assert from "node:assert/strict";
import test from "node:test";

import {
    areModuleDependenciesSatisfied,
    dependencyLifecycleAction,
    dependencyMessage,
    moduleDependencyActionState,
    moduleActionNeedsDependencies,
    resolveModuleLifecycleErrorMessage,
    resolveInstallDependencies,
} from "../../app/modules/dependencies.js";

const required = { id: "calendar", uuid: "calendar-uuid", name: "Calendar" };
const optional = {
    id: "whiteboard",
    uuid: "whiteboard-uuid",
    name: "Whiteboard",
};
const requesting = {
    id: "classroom",
    uuid: "classroom-uuid",
    hardDependencies: [required.uuid],
    softDependencies: [optional.id],
};
const modules = [required, optional, requesting];

test("module dependencies resolve module IDs and UUIDs", () => {
    assert.deepEqual(
        resolveInstallDependencies(requesting, modules, [optional.id]),
        [required, optional],
    );
});

test("module dependencies are satisfied only when every dependency is enabled", () => {
    assert.equal(areModuleDependenciesSatisfied(requesting, modules), false);
    required.installed = true;
    required.status = "disabled";
    assert.equal(areModuleDependenciesSatisfied(requesting, modules), false);
    required.status = "enabled";
    optional.installed = true;
    optional.status = "enabled";
    assert.equal(areModuleDependenciesSatisfied(requesting, modules), true);
});

test("dependency enablement failures resolve to a localized toast message", () => {
    const i18n = { translate: (key) => `translated:${key}` };
    assert.equal(
        resolveModuleLifecycleErrorMessage(
            { code: "module_dependency_disabled" },
            i18n,
        ),
        "translated:ui.app.modules.hard_dependency_blocked",
    );
    assert.equal(
        resolveModuleLifecycleErrorMessage(
            { code: "module_dependency_unavailable" },
            i18n,
        ),
        "translated:ui.app.modules.hard_dependency_blocked",
    );
    assert.equal(
        resolveModuleLifecycleErrorMessage({ code: "other_failure" }, i18n),
        null,
    );
});

test("task failures use localized recovery instructions", () => {
    for (const [code, key] of [
        ["module_busy", "busy"],
        ["module_action_failed", "activation.failed"],
        ["module_enabled", "uninstall.failed"],
        ["module_uninstall_failed", "uninstall.failed"],
    ]) {
        assert.equal(
            resolveModuleLifecycleErrorMessage(
                { code, message: "Server message" },
                { translate: (key) => key },
            ),
            "ui.app.modules.task." + key,
        );
    }
});

test("dependency popup actions follow the requested module state", () => {
    assert.equal(dependencyLifecycleAction({ installed: false }), "install");
    assert.equal(dependencyLifecycleAction({ installed: true }), "enable");
});

test("dependency action styling reflects missing required and optional modules", () => {
    required.status = "disabled";
    optional.status = "disabled";
    assert.deepEqual(moduleDependencyActionState(requesting, modules), {
        disabled: true,
        variant: "neutral",
    });
    required.status = "enabled";
    assert.deepEqual(moduleDependencyActionState(requesting, modules), {
        disabled: false,
        variant: "neutral",
    });
    optional.status = "enabled";
    assert.deepEqual(moduleDependencyActionState(requesting, modules), {
        disabled: false,
        variant: "confirm",
    });
});

test("module dependency popup renders navigable cards and action-specific labels", async () => {
    const source = await import("node:fs/promises").then(({ readFile }) =>
        readFile(
            new URL("../../app/modules/dependencies.js", import.meta.url),
            "utf8",
        ),
    );
    assert.match(source, /module-dependency-card/);
    assert.match(source, /module-dependency-details/);
    assert.match(source, /ui\.app\.modules\.optional/);
    assert.match(source, /dependency\?\.recommended/);
    assert.match(source, /pill-disabled/);
    assert.match(source, /pill-available/);
    assert.match(source, /module-icon-forward/);
    assert.match(source, /module-dependency-action-icon--download/);
    assert.match(source, /module-dependency-action-icon--play/);
    assert.match(source, /beginButtonLoading/);
    assert.match(source, /data-install-dependency/);
    assert.match(source, /updateDependencyAction/);
    assert.match(
        source,
        /resolveModuleLifecycleErrorMessage\(\s*error,\s*i18n,?\s*\)/,
    );
    assert.match(source, /label: i18n\.translate\(`ui\.reuse\.\$\{action\}`\)/);

    const styles = await import("node:fs/promises").then(({ readFile }) =>
        readFile(new URL("../../styles/modules.css", import.meta.url), "utf8"),
    );
    assert.match(
        styles,
        /\.module-dependency-action-icon\s*\{[^}]*background-color: currentColor;/,
    );
    assert.match(
        styles,
        /\.module-dependency-action-icon--play\s*\{[^}]*mask-image: url\("\/static\/assets\/reuse\/play\.svg"\);/,
    );
    assert.match(
        styles,
        /\.module-dependency-action-icon--download\s*\{[^}]*mask-image: url\("\/static\/assets\/reuse\/download\.svg"\);/,
    );
    assert.match(
        styles,
        /\.module-dependency-download\.button-loading \.module-dependency-action-icon\s*\{[^}]*display: none;/,
    );
    assert.match(
        styles,
        /\.module-dependency-card\s*\{[^}]*background: var\(--surface\);[^}]*border: 1px solid var\(--border\);/s,
    );
    assert.match(
        styles,
        /\.module-dependency-warning\s*\{[^}]*color: var\(--color-danger-outline-text\);/s,
    );

    const marketplaceSource = await import("node:fs/promises").then(
        ({ readFile }) =>
            readFile(
                new URL("../../app/modules/index.js", import.meta.url),
                "utf8",
            ),
    );
    assert.match(
        marketplaceSource,
        /installAndEnableDependency[\s\S]*runLifecycleAction\(dependency, "install",[\s\S]*runLifecycleAction\(dependency, "enable",/,
    );
    assert.match(
        marketplaceSource,
        /ensureModuleDependenciesReady\(module, owner\)[\s\S]*pendingModuleActions\.set\(module\.uuid, \{[\s\S]*beginButtonLoading\(target\)/,
    );
    assert.match(
        marketplaceSource,
        /moduleActionNeedsDependencies\(module, action\)[\s\S]*ensureModuleDependenciesReady\(module, owner\)/,
    );
});

test("every enabling action runs dependency preflight at queue and execution", async () => {
    for (const status of ["enabled", "disabled"]) {
        for (const action of ["install", "enable"])
            assert.equal(
                moduleActionNeedsDependencies({ status }, action),
                true,
            );
        for (const action of ["disable", "uninstall"])
            assert.equal(
                moduleActionNeedsDependencies({ status }, action),
                false,
            );
        assert.equal(
            moduleActionNeedsDependencies({ status }, "configure"),
            status === "disabled",
        );
        for (const action of ["update", "force-update", "change-channel"])
            assert.equal(
                moduleActionNeedsDependencies({ status }, action),
                status === "enabled",
            );
    }
    const source = await import("node:fs/promises").then(({ readFile }) =>
        readFile(
            new URL("../../app/modules/index.js", import.meta.url),
            "utf8",
        ),
    );
    const preflightChecks = source.match(
        /moduleActionNeedsDependencies\(module, action\)/g,
    );
    assert.equal(preflightChecks?.length, 2);
    assert.match(
        source,
        /ensureModuleDependenciesReady\(\s*module,\s*owner,[\s\S]*runModuleLifecycleAction\(module, action, owner,/,
    );
});

test("dependency guidance distinguishes optional, required, mixed and ready states", () => {
    const translate = { translate: (key) => key };
    const ready = (module) => ({
        ...module,
        installed: true,
        status: "enabled",
    });
    assert.equal(
        dependencyMessage(requesting, [], translate),
        "ui.app.modules.dependencies_message",
    );
    assert.equal(
        dependencyMessage(requesting, [ready(required)], translate),
        "ui.app.modules.dependencies_optional",
    );
    assert.equal(
        dependencyMessage(requesting, [ready(optional)], translate),
        "ui.app.modules.dependencies_required",
    );
    assert.equal(
        dependencyMessage(
            requesting,
            [ready(required), ready(optional)],
            translate,
        ),
        "",
    );
});
