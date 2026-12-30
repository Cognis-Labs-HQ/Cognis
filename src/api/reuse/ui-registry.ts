/**
 * Registry that gateways use to contribute admin-page sections, static
 * asset directories, page-level UI extensions, and navbar plugins. Core
 * never reads gateway-specific content — it only knows the section IDs,
 * labels, and script URLs returned here.
 */
import type { ComponentOwner } from "../components/types.js";
import { getBootstrapScope, type RoleAccessPolicy } from "@cognis/core";
import { readFileSync } from "node:fs";
import path from "node:path";

export interface AdminSection {
    id: string;
    label: string;
    /** Browser-absolute URL of the ES module to dynamically import. */
    scriptUrl: string;
    /** Optional role access policy for this section. */
    access?: RoleAccessPolicy;
    /** Optional runtime predicate used to hide sections while their owner is disabled. */
    isEnabled?: () => boolean;
    /**
     * Optional base URL for component-specific locale strings.
     * The admin page will fetch `{stringsBaseUrl}/{locale}/strings.xml`
     * and merge those strings into the i18n instance passed to this section.
     */
    stringsBaseUrl?: string | string[];
    ownerId?: string;
}

/**
 * A single element that a gateway contributes to a specific core page.
 * The core page imports the module at `scriptUrl` and passes its factory
 * function to the page composer.
 */
export interface PageElement {
    id: string;
    label: string;
    /** Browser-absolute URL of the ES module to dynamically import. */
    scriptUrl: string;
    /** Optional role access policy for this extension. */
    access?: RoleAccessPolicy;
    /** Optional runtime predicate used to hide extensions while their owner is disabled. */
    isEnabled?: () => boolean;
    ownerId?: string;
}

/**
 * A navbar plugin that a gateway contributes to run on every dashboard
 * page. The module at `scriptUrl` is dynamically imported by the dashboard
 * layout after render and contributes any optional UI behavior through
 * `uiCtx.capabilities`.
 */
export interface NavbarPlugin {
    component?: ComponentOwner;
    /** Browser-absolute URL of the ES module to dynamically import. */
    scriptUrl: string;
    /** UI capabilities contributed when this plugin is imported. */
    providesCapabilities?: string[];
    /** Optional role access policy for this plugin. */
    access?: RoleAccessPolicy;
    /** Optional runtime predicate used to hide plugins while their owner is disabled. */
    isEnabled?: () => boolean;
    ownerId?: string;
}

export interface UiCapabilityProvider {
    /** Explicitly safe to discover and mount without a session. */
    public?: boolean;
    access?: RoleAccessPolicy;
    component?: NavbarPlugin["component"];
    offlineAccessGuard?: string;
    scriptUrl: string;
    providesCapabilities: string[];
    isEnabled?: () => boolean;
    ownerId?: string;
}

/**
 * A client-side SPA route contributed by a gateway or adapter. The app router
 * fetches these routes at runtime and dynamically imports `scriptUrl` when a
 * matching path is navigated to.
 */
export interface SpaRoute {
    /** Stable route identifier for diagnostics and test assertions. */
    id: string;
    /** Regex source string, e.g. "^/messages(?:/[^/]+)?$". */
    pattern: string;
    /** Base route used by the app router to track section transitions. */
    base: string;
    /** Browser-absolute URL of the ES module to dynamically import. */
    scriptUrl: string;
    /** Optional stylesheet URLs to ensure before mount. */
    stylesheets?: string[];
    /** UI capabilities that must be contributed before importing the route. */
    requiredCapabilities?: string[];
    /** Provider scripts selected by core for the required UI capabilities. */
    capabilityScripts?: string[];
    /** Optional role access policy for this route. */
    access?: RoleAccessPolicy;
    /** Allows the route shell and descriptor to be served without a session. */
    public?: boolean;
    /** Public, server-independent page; list every runtime asset it needs. */
    offline?: { assets: string[] };
    /** Optional runtime predicate used to hide routes while owner is disabled. */
    isEnabled?: () => boolean;
    ownerId?: string;
    /** Immutable UUID of an owning external module. */
    ownerUuid?: string;
    /** Explicit opt-in allowing another component to embed this page. */
    componentPage?: {
        labelKey: string;
        descriptionKey: string;
        modes: Array<"overlay" | "fullscreen" | "pip">;
    };
}

export interface AuthTypingMessage {
    id: string;
    textKey: string;
    ownerType?: "gateway" | "adapter" | "module" | "core";
    ownerId?: string;
    access?: RoleAccessPolicy;
    isEnabled?: () => boolean;
}

export interface AuthFooterPlugin {
    scriptUrl: string;
    isEnabled?: () => boolean;
    ownerId?: string;
}

/**
 * A settings section contributed by a gateway or adapter. The settings page
 * dynamically imports the module at `scriptUrl` and calls
 * `createSettingsSection({ i18n, root, markDirty })` to build the section.
 */
export interface SettingsSection {
    id: string;
    label: string;
    /** Browser-absolute URL of the ES module to dynamically import. */
    scriptUrl: string;
    /** Optional role access policy for this section. */
    access?: RoleAccessPolicy;
    /**
     * Optional base URL for component-specific locale strings.
     * The settings page will fetch `{stringsBaseUrl}/{locale}/strings.xml`
     * and merge those strings into the i18n instance passed to this section.
     */
    stringsBaseUrl?: string | string[];
    /** Optional runtime predicate used to hide sections while their owner is disabled. */
    isEnabled?: () => boolean;
    ownerId?: string;
}

export class UIRegistry {
    private readonly assetManifest: Record<string, string>;
    private readonly sections = new Map<string, AdminSection>();
    private readonly staticDirectories = new Map<string, string>();
    private readonly adapterStaticDirectories = new Map<string, string>();
    private readonly moduleStaticDirectories = new Map<string, string>();
    private readonly pageExtensions = new Map<string, PageElement[]>();
    private readonly navbarPlugins: NavbarPlugin[] = [];
    private readonly capabilityProviders: UiCapabilityProvider[] = [];
    private readonly spaRoutes: SpaRoute[] = [];
    private readonly authTypingMessages: AuthTypingMessage[] = [];
    private readonly authFooterPlugins: AuthFooterPlugin[] = [];
    private readonly settingsSections: SettingsSection[] = [];

    constructor(manifestPath = process.env.COGNIS_UI_ASSET_MANIFEST) {
        this.assetManifest = manifestPath
            ? (JSON.parse(
                  readFileSync(path.resolve(manifestPath), "utf8"),
              ) as Record<string, string>)
            : {};
    }

    resolveAssetUrl(assetUrl: string): string {
        const emittedUrl = this.assetManifest[assetUrl];
        if (emittedUrl) return emittedUrl;

        const gatewayAsset = assetUrl.match(
            /^\/static\/gateways\/([^/]+)\/([^?#]+)$/,
        );
        const adapterAsset = assetUrl.match(
            /^\/static\/adapters\/([^/]+)\/([^/]+)\/([^?#]+)$/,
        );
        const directory = gatewayAsset
            ? this.getStaticDirectory(gatewayAsset[1])
            : adapterAsset
              ? this.getAdapterStaticDirectory(adapterAsset[1], adapterAsset[2])
              : undefined;
        const relativeAsset = gatewayAsset?.[2] ?? adapterAsset?.[3];
        if (
            !directory ||
            !relativeAsset ||
            path.isAbsolute(relativeAsset) ||
            relativeAsset.split("/").includes("..")
        ) {
            return assetUrl;
        }
        for (const sourceRoot of ["src", "dist/server/src"]) {
            const sourcePath = path
                .relative(
                    path.resolve(process.cwd(), sourceRoot),
                    path.resolve(directory, relativeAsset),
                )
                .split(path.sep)
                .join("/");
            if (!/^(?:gateways|adapters)\//.test(sourcePath)) continue;
            const resolvedAsset = this.assetManifest[`/static/${sourcePath}`];
            if (resolvedAsset) return resolvedAsset;
        }
        return assetUrl;
    }

    listAssetManifest(): Record<string, string> {
        return { ...this.assetManifest };
    }

    /** Resolves registered and flow-produced host assets without mutating descriptors. */
    resolveDescriptor<T>(descriptor: T): T {
        if (typeof descriptor === "string")
            return this.resolveAssetUrl(descriptor) as T;
        if (Array.isArray(descriptor)) {
            return descriptor.map((value) =>
                this.resolveDescriptor(value),
            ) as T;
        }
        if (descriptor && typeof descriptor === "object") {
            return Object.fromEntries(
                Object.entries(descriptor).map(([key, value]) => [
                    key,
                    typeof value === "string"
                        ? this.resolveAssetUrl(value)
                        : this.resolveDescriptor(value),
                ]),
            ) as T;
        }
        return descriptor;
    }

    registerAdminSection(section: AdminSection): void {
        const existing = this.sections.get(section.id);
        if (existing && existing.ownerId !== section.ownerId) {
            throw new Error("ui_registration_conflict");
        }
        this.sections.set(section.id, section);
    }

    /**
     * Maps a URL prefix segment (gatewayId) to an absolute filesystem path.
     * Registered directories are served under /static/gateways/:gatewayId/.
     */
    registerStaticDirectory(
        gatewayId: string,
        absoluteDirectory: string,
    ): void {
        this.staticDirectories.set(gatewayId, absoluteDirectory);
    }

    /**
     * Maps a `<gatewayId>/<adapterId>` pair to an absolute filesystem path.
     * Registered directories are served under
     * `/static/adapters/<gatewayId>/<adapterId>/`. Adapter-owned UI assets
     * (navbar plugins, page scripts, styles) should live next to the adapter
     * code on disk and be exposed via this method.
     */
    registerAdapterStaticDirectory(
        gatewayId: string,
        adapterId: string,
        absoluteDirectory: string,
    ): void {
        this.adapterStaticDirectories.set(
            `${gatewayId}/${adapterId}`,
            absoluteDirectory,
        );
    }

    /**
     * Registers a UI element to be injected into a named core page.
     * The page ID is a stable string agreed on by convention (e.g. "dashboard",
     * "settings"). The element's `scriptUrl` points to a browser ES module that
     * exports a `createPageElement(deps)` factory function.
     */
    registerPageExtension(pageId: string, element: PageElement): void {
        const existing = this.pageExtensions.get(pageId) ?? [];
        if (
            existing.some(
                (registered) =>
                    registered.id === element.id &&
                    registered.ownerId !== element.ownerId,
            )
        ) {
            throw new Error("ui_registration_conflict");
        }
        existing.push(element);
        this.pageExtensions.set(pageId, existing);
    }

    /**
     * Registers a navbar plugin that the dashboard layout will dynamically
     * import on every page. The plugin module contributes optional navbar
     * behavior through `uiCtx.capabilities`.
     */
    registerNavbarPlugin(plugin: NavbarPlugin): void {
        if (
            this.navbarPlugins.some(
                (registered) =>
                    registered.scriptUrl === plugin.scriptUrl &&
                    registered.ownerId !== plugin.ownerId,
            )
        ) {
            throw new Error("ui_registration_conflict");
        }
        this.navbarPlugins.push(this.ownedProvider(plugin));
    }

    registerSpaRoute(route: SpaRoute): void {
        if (
            route.offline &&
            (route.public !== true ||
                route.access ||
                !Array.isArray(route.offline.assets) ||
                route.offline.assets.length === 0 ||
                [
                    route.scriptUrl,
                    ...(route.stylesheets ?? []),
                    ...route.offline.assets,
                ].some(
                    (asset) =>
                        !/^\/static\/[a-zA-Z0-9_./-]+(?:\?[^#]*)?$/.test(
                            asset,
                        ) || asset.includes(".."),
                ))
        ) {
            throw new TypeError("invalid_offline_spa_route");
        }
        if (route.public === true && route.access) {
            throw new TypeError("public_spa_route_cannot_require_role");
        }
        if (route.componentPage) {
            const { labelKey, descriptionKey, modes } = route.componentPage;
            if (
                !route.ownerUuid?.match(
                    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
                ) ||
                !/^[a-z0-9._-]+$/.test(labelKey) ||
                !/^[a-z0-9._-]+$/.test(descriptionKey) ||
                !Array.isArray(modes) ||
                modes.length === 0 ||
                modes.some(
                    (mode) => !["overlay", "fullscreen", "pip"].includes(mode),
                )
            ) {
                throw new TypeError("invalid_component_page_declaration");
            }
        }
        if (
            this.spaRoutes.some(
                (registered) =>
                    (registered.id === route.id ||
                        registered.pattern === route.pattern ||
                        registered.base === route.base) &&
                    registered.ownerId !== route.ownerId,
            )
        ) {
            throw new Error("ui_registration_conflict");
        }
        this.spaRoutes.push(route);
    }

    registerAuthTypingMessage(message: AuthTypingMessage): void {
        if (
            this.authTypingMessages.some(
                (registered) =>
                    registered.id === message.id &&
                    registered.ownerId !== message.ownerId,
            )
        ) {
            throw new Error("ui_registration_conflict");
        }
        this.authTypingMessages.push(message);
    }

    registerAuthFooterPlugin(plugin: AuthFooterPlugin): void {
        if (
            this.authFooterPlugins.some(
                (registered) =>
                    registered.scriptUrl === plugin.scriptUrl &&
                    registered.ownerId !== plugin.ownerId,
            )
        ) {
            throw new Error("ui_registration_conflict");
        }
        this.authFooterPlugins.push(plugin);
    }

    listAuthFooterPlugins(): AuthFooterPlugin[] {
        return this.resolveDescriptor(
            this.authFooterPlugins.filter(
                (plugin) => !plugin.isEnabled || plugin.isEnabled(),
            ),
        );
    }

    registerSettingsSection(section: SettingsSection): void {
        if (
            this.settingsSections.some(
                (registered) =>
                    registered.id === section.id &&
                    registered.ownerId !== section.ownerId,
            )
        ) {
            throw new Error("ui_registration_conflict");
        }
        this.settingsSections.push(section);
    }

    listAdminSections(): AdminSection[] {
        return this.resolveDescriptor(Array.from(this.sections.values()));
    }

    getStaticDirectory(gatewayId: string): string | undefined {
        return this.staticDirectories.get(gatewayId);
    }

    getAdapterStaticDirectory(
        gatewayId: string,
        adapterId: string,
    ): string | undefined {
        return this.adapterStaticDirectories.get(`${gatewayId}/${adapterId}`);
    }

    /**
     * Registers a URL prefix under /static/modules/ that the server serves
     * from the given absolute filesystem directory. Modules call this via the
     * `registerStaticDirectory` hook on their bootstrap context (the gateway routes
     * prefixes that start with "modules/" here instead of to staticDirs).
     */
    registerModuleStaticDirectory(
        urlPrefix: string,
        absoluteDirectory: string,
    ): void {
        const existing = this.moduleStaticDirectories.get(urlPrefix);
        if (existing && existing !== absoluteDirectory) {
            throw new Error("ui_registration_conflict");
        }
        this.moduleStaticDirectories.set(urlPrefix, absoluteDirectory);
    }

    unregisterModuleContributions(moduleId: string): void {
        for (const [id, section] of this.sections) {
            if (section.ownerId === moduleId) this.sections.delete(id);
        }
        for (const [pageId, extensions] of this.pageExtensions) {
            const retained = extensions.filter(
                (extension) => extension.ownerId !== moduleId,
            );
            if (retained.length) this.pageExtensions.set(pageId, retained);
            else this.pageExtensions.delete(pageId);
        }
        this.removeOwned(this.navbarPlugins, moduleId);
        this.removeOwned(this.capabilityProviders, moduleId);
        this.removeOwned(this.spaRoutes, moduleId);
        this.removeOwned(this.authTypingMessages, moduleId);
        this.removeOwned(this.authFooterPlugins, moduleId);
        this.removeOwned(this.settingsSections, moduleId);
        for (const prefix of this.moduleStaticDirectories.keys()) {
            if (prefix === moduleId || prefix.startsWith(`${moduleId}/`)) {
                this.moduleStaticDirectories.delete(prefix);
            }
        }
    }

    private removeOwned<T extends { ownerId?: string }>(
        registrations: T[],
        moduleId: string,
    ): void {
        for (let index = registrations.length - 1; index >= 0; index--) {
            if (registrations[index].ownerId === moduleId) {
                registrations.splice(index, 1);
            }
        }
    }

    /**
     * Given the path portion after /static/modules/ (e.g.
     * "study/languages/ja/components/hiragana-alphabet/app.js"), finds the
     * longest registered module URL prefix and returns the directory and the
     * relative file path within it. Returns undefined when no prefix matches.
     */
    resolveModulePath(
        urlPath: string,
    ): { dir: string; relPath: string } | undefined {
        let bestPrefix = "";
        let bestDirectory: string | undefined;
        for (const [prefix, dir] of this.moduleStaticDirectories) {
            if (urlPath === prefix || urlPath.startsWith(prefix + "/")) {
                if (prefix.length > bestPrefix.length) {
                    bestPrefix = prefix;
                    bestDirectory = dir;
                }
            }
        }
        if (!bestDirectory) return undefined;
        const relativePathPath =
            urlPath.length > bestPrefix.length
                ? urlPath.slice(bestPrefix.length + 1)
                : "";
        return { dir: bestDirectory, relPath: relativePathPath };
    }

    /**
     * Returns all UI elements registered for the given page ID. Returns an
     * empty array when no extensions have been registered for that page.
     */
    listPageExtensions(pageId: string): PageElement[] {
        return this.resolveDescriptor(this.pageExtensions.get(pageId) ?? []);
    }

    listNavbarPlugins(): NavbarPlugin[] {
        return this.resolveDescriptor(this.navbarPlugins);
    }

    listCapabilityProviders(): UiCapabilityProvider[] {
        const navbarProviders = this.navbarPlugins.filter(
            (provider): provider is UiCapabilityProvider =>
                Boolean(provider.providesCapabilities?.length),
        );
        // Standalone providers can contribute browser flow hooks without capability IDs.
        return this.resolveDescriptor(
            [...navbarProviders, ...this.capabilityProviders].filter(
                (provider) => !provider.isEnabled || provider.isEnabled(),
            ),
        );
    }

    registerCapabilityProvider(provider: UiCapabilityProvider): void {
        this.capabilityProviders.push(this.ownedProvider(provider));
    }

    private ownedProvider<T extends NavbarPlugin | UiCapabilityProvider>(
        provider: T,
    ): T {
        const scope = getBootstrapScope()?.owner.split(":");
        const identity =
            scope?.[0] === "adapter" && scope.length === 3
                ? {
                      type: "adapter" as const,
                      gatewayId: scope[1],
                      id: scope[2],
                  }
                : scope?.[0] === "gateway" && scope.length === 2
                  ? { type: "gateway" as const, id: scope[1] }
                  : scope?.[0] === "module" && scope.length === 2
                    ? { type: "module" as const, id: scope[1] }
                    : provider.ownerId
                      ? { type: "module" as const, id: provider.ownerId }
                      : undefined;
        const result = { ...provider };
        delete result.component;
        if (identity)
            result.component = {
                ...identity,
                required: false,
            };
        return result;
    }

    private listActiveCapabilityProviders(): Array<
        NavbarPlugin | UiCapabilityProvider
    > {
        return [...this.navbarPlugins, ...this.capabilityProviders].filter(
            (provider) => !provider.isEnabled || provider.isEnabled(),
        );
    }

    hasActiveCapabilityProvider(capabilityId: string): boolean {
        return this.listActiveCapabilityProviders().some((plugin) =>
            plugin.providesCapabilities?.includes(capabilityId),
        );
    }

    listSpaRoutes(): SpaRoute[] {
        const activeProviders = this.listActiveCapabilityProviders();
        return this.resolveDescriptor(
            this.spaRoutes.flatMap((route) => {
                if (route.isEnabled && !route.isEnabled()) return [];
                const providers = (route.requiredCapabilities ?? []).map(
                    (capability) =>
                        activeProviders.find((plugin) =>
                            plugin.providesCapabilities?.includes(capability),
                        ),
                );
                if (providers.some((provider) => !provider)) return [];
                return [
                    {
                        ...route,
                        capabilityScripts: providers.map(
                            (provider) => provider!.scriptUrl,
                        ),
                    },
                ];
            }),
        );
    }

    resolveSpaRoute(pathname: string): SpaRoute | undefined {
        return this.listSpaRoutes().find((route) => {
            if (route.isEnabled && !route.isEnabled()) return false;
            try {
                return new RegExp(route.pattern).test(pathname);
            } catch {
                // Invalid-pattern fallback: exclude the route via the return below.
                return false;
            }
        });
    }

    listAuthTypingMessages(): AuthTypingMessage[] {
        return [...this.authTypingMessages];
    }

    listSettingsSections(): SettingsSection[] {
        return this.resolveDescriptor([...this.settingsSections]);
    }
}
