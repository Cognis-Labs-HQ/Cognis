import {
    DEFAULT_LOCALE,
    SUPPORTED_LOCALES,
} from "../../../../ui/reuse/locale-policy.js";
import { fetchMarketplaceResource } from "./request.js";
import { readFile } from "node:fs/promises";
import { writeMarketplaceSnapshot } from "./persistence.js";
import type { ModuleManifest } from "../../../contracts/module-manifest.js";
import type {
    MarketplaceModule,
    ModuleSource,
    ModuleDiscoveryResult,
} from "./index.js";
import { MarketplaceRepository } from "./repository.js";

function discoveryFailureReason(error: unknown): string {
    if (
        error instanceof Error &&
        (/^module_(manifest|source)_discovery_failed:\d{3}$/.test(
            error.message,
        ) ||
            [
                "module_source_pagination_invalid",
                "module_default_channel_unavailable",
                "module_channel_identity_mismatch",
                "module_catalog_english_strings_unavailable",
                "invalid_module_channel_listing",
            ].includes(error.message))
    )
        return error.message;
    return "repository_read_failed";
}

export interface SourceScan extends ModuleDiscoveryResult {
    inconclusiveCloneUrls: Set<string>;
}

export class MarketplaceServiceBase extends MarketplaceRepository {
    protected catalogMutation: Promise<void> = Promise.resolve();

    protected applyCachedSelectedBranches(
        modules: MarketplaceModule[],
        cached: MarketplaceModule[],
    ): MarketplaceModule[] {
        const selectedBranches = new Map(
            cached.map((module) => [module.uuid, module.selectedBranch]),
        );
        return modules.map((module) => {
            const previous = selectedBranches.get(module.uuid);
            if (!previous) return module;
            const available = [...module.branches, ...module.releases].some(
                (channel) => channel.name === previous,
            );
            return {
                ...module,
                selectedBranch: available ? previous : module.defaultBranch,
            };
        });
    }

    protected async discoverSource(
        source: ModuleSource,
        token?: string,
    ): Promise<SourceScan> {
        const headers: Record<string, string> = {
            accept: "application/json",
            "user-agent": "cognis-module-marketplace",
        };
        if (token) {
            if (source.provider === "github") {
                headers.authorization = `Bearer ${token}`;
            } else {
                headers["private-token"] = token;
            }
        }
        const repositories = (
            await this.listSourceRepositories(source, headers)
        ).filter(
            (repository) =>
                source.scanPrivateRepos === true ||
                (repository.private !== true &&
                    repository.visibility !== "private" &&
                    repository.visibility !== "internal"),
        );
        const cached = await this.readCachedCatalog([source.uuid]);
        const cachedByRepository = new Map(
            cached.map((module) => [module.cloneUrl, module]),
        );
        const candidates = await Promise.all(
            repositories.map(async (repository) => {
                const privateRepository =
                    repository.private === true ||
                    repository.visibility === "private" ||
                    repository.visibility === "internal";
                const cloneUrl = String(
                    repository.clone_url ?? repository.http_url_to_repo ?? "",
                );
                const previous = cachedByRepository.get(cloneUrl);
                try {
                    const defaultBranch = String(
                        repository.default_branch ?? "main",
                    );
                    const projectPath = String(
                        repository.full_name ??
                            repository.path_with_namespace ??
                            "",
                    );
                    const [discoveredBranches, discoveredReleases] =
                        await Promise.all([
                            this.discoverBranches(source, projectPath, headers),
                            this.discoverReleases(source, projectPath, headers),
                        ]);
                    if (!previous && discoveredBranches.length === 0)
                        return { cloneUrl, module: null, failed: false };
                    const defaultChannel = discoveredBranches.find(
                        (channel) => channel.name === defaultBranch,
                    );
                    if (!defaultChannel) {
                        throw new Error("module_default_channel_unavailable");
                    }
                    const rawUrl =
                        source.provider === "github"
                            ? this.resolveGithubManifestUrl(
                                  source,
                                  projectPath,
                                  defaultChannel.commit,
                              )
                            : `${source.baseUrl}/projects/${encodeURIComponent(projectPath)}/repository/files/manifest.json/raw?ref=${encodeURIComponent(defaultChannel.commit)}`;
                    // default-manifest block: establishes the immutable UUID used for provenance lookup.
                    const manifestResponse = await fetchMarketplaceResource(
                        rawUrl,
                        { headers },
                    );
                    if (manifestResponse.status === 404 && !previous)
                        return { cloneUrl, module: null, failed: false };
                    if (!manifestResponse.ok) {
                        throw new Error(
                            `module_manifest_discovery_failed:${manifestResponse.status}`,
                        );
                    }
                    let manifest: ModuleManifest;
                    try {
                        const manifestText = await this.readRepositoryFile(
                            source,
                            manifestResponse,
                        );
                        manifest = this.parseManifest(manifestText);
                    } catch (error) {
                        this.log(
                            "warn",
                            "Repository manifest was excluded from marketplace discovery.",
                            {
                                sourceUuid: source.uuid,
                                sourceName: source.name,
                                repository: projectPath,
                                privateRepository,
                                error: "invalid_module_manifest",
                                detail:
                                    error instanceof Error
                                        ? error.message
                                        : String(error),
                            },
                        );
                        return {
                            cloneUrl,
                            module: null,
                            failed: Boolean(previous),
                        };
                    }
                    if (manifest.class === "core") {
                        return { cloneUrl, module: null, failed: false };
                    }
                    const provenance = await this.readInstallProvenance(
                        manifest.uuid,
                    );
                    const selectedBranch =
                        previous?.uuid === manifest.uuid
                            ? previous.selectedBranch
                            : undefined;
                    const requestedChannel =
                        selectedBranch || provenance?.branch;
                    const catalogChannel =
                        [...discoveredBranches, ...discoveredReleases].find(
                            (channel) => channel.name === requestedChannel,
                        ) ?? defaultChannel;
                    const catalogCommit = catalogChannel.commit;
                    // Version labels belong to immutable commits, never to moving branch names.
                    const versions = new Map<string, string>();
                    if (previous?.uuid === manifest.uuid) {
                        for (const ref of [
                            ...(previous.branches ?? []),
                            ...(previous.releases ?? []),
                        ])
                            if (ref.version)
                                versions.set(ref.commit, ref.version);
                    }
                    versions.set(defaultChannel.commit, manifest.version);
                    if (
                        requestedChannel &&
                        catalogChannel.name !== requestedChannel
                    ) {
                        this.log(
                            "info",
                            "module_marketplace_channel_fallback",
                            {
                                component: "module-marketplace",
                                operation: "resolveCatalogChannel",
                                moduleUuid: manifest.uuid,
                                sourceUuid: source.uuid,
                                previousChannel: requestedChannel,
                                selectedChannel: catalogChannel.name,
                            },
                        );
                    }
                    if (catalogCommit !== defaultChannel.commit) {
                        const channelManifestResponse =
                            await fetchMarketplaceResource(
                                this.resolveRepositoryAssetUrl(
                                    source,
                                    projectPath,
                                    catalogCommit,
                                    "manifest.json",
                                ),
                                { headers },
                            );
                        if (!channelManifestResponse.ok) {
                            throw new Error(
                                `module_manifest_discovery_failed:${channelManifestResponse.status}`,
                            );
                        }
                        const channelManifest = this.parseManifest(
                            await this.readRepositoryFile(
                                source,
                                channelManifestResponse,
                            ),
                        );
                        if (
                            channelManifest.uuid !== manifest.uuid ||
                            channelManifest.id !== manifest.id
                        ) {
                            throw new Error("module_channel_identity_mismatch");
                        }
                        manifest = channelManifest;
                    }
                    versions.set(catalogCommit, manifest.version);
                    const [branches, releases] = await Promise.all([
                        this.attachVersions(
                            source,
                            projectPath,
                            discoveredBranches,
                            versions,
                            headers,
                        ),
                        this.attachVersions(
                            source,
                            projectPath,
                            discoveredReleases,
                            versions,
                            headers,
                        ),
                    ]);
                    const rawReadme = this.publicGithubFile(
                        source,
                        projectPath,
                        catalogCommit,
                        "README.md",
                    );
                    const readmeResponse = await fetchMarketplaceResource(
                        rawReadme ??
                            this.resolveRepositoryAssetUrl(
                                source,
                                projectPath,
                                catalogCommit,
                                "README.md",
                            ),
                        rawReadme ? {} : { headers },
                    );
                    const hasLicenseFile = await this.hasRootLicenseFile(
                        source,
                        projectPath,
                        catalogCommit,
                        headers,
                    );
                    const media = await this.discoverRepositoryMedia(
                        source,
                        projectPath,
                        catalogCommit,
                        headers,
                    );
                    const assetIds =
                        manifest.assets ||
                        media.length ||
                        manifest.ui?.stringsBaseUrl
                            ? {
                                  icon: manifest.assets?.icon
                                      ? await this.cacheRepositoryImageAsset(
                                            source,
                                            projectPath,
                                            catalogCommit,
                                            manifest.assets?.icon,
                                            headers,
                                        )
                                      : undefined,
                                  banner: manifest.assets?.banner
                                      ? await this.cacheRepositoryImageAsset(
                                            source,
                                            projectPath,
                                            catalogCommit,
                                            manifest.assets?.banner,
                                            headers,
                                        )
                                      : undefined,
                                  screenshots: (
                                      await Promise.all(
                                          (
                                              manifest.assets?.screenshots ?? []
                                          ).map((assetPath) =>
                                              this.cacheRepositoryAsset(
                                                  source,
                                                  projectPath,
                                                  catalogCommit,
                                                  assetPath,
                                                  headers,
                                              ),
                                          ),
                                      )
                                  ).filter(
                                      (assetId): assetId is string =>
                                          typeof assetId === "string",
                                  ),
                                  media,
                                  strings: manifest.ui?.stringsBaseUrl
                                      ? Object.fromEntries(
                                            (
                                                await Promise.all(
                                                    SUPPORTED_LOCALES.map(
                                                        async (locale) => {
                                                            const id =
                                                                await this.cacheRepositoryAsset(
                                                                    source,
                                                                    projectPath,
                                                                    catalogCommit,
                                                                    `ui/languages/${locale}/strings.xml`,
                                                                    headers,
                                                                );
                                                            return [
                                                                locale,
                                                                id,
                                                            ] as const;
                                                        },
                                                    ),
                                                )
                                            ).filter(
                                                (
                                                    entry,
                                                ): entry is readonly [
                                                    string,
                                                    string,
                                                ] => Boolean(entry[1]),
                                            ),
                                        )
                                      : undefined,
                              }
                            : undefined;
                    if (
                        manifest.ui?.stringsBaseUrl &&
                        !assetIds?.strings?.[DEFAULT_LOCALE]
                    ) {
                        throw new Error(
                            "module_catalog_english_strings_unavailable",
                        );
                    }
                    const installedVersion = await this.readInstalledVersion(
                        manifest.uuid,
                    );
                    const channel = [...branches, ...releases].find(
                        (channel) => channel.name === catalogChannel.name,
                    );
                    return {
                        cloneUrl,
                        failed: false,
                        module: {
                            ...manifest,
                            version: channel?.version ?? manifest.version,
                            license: hasLicenseFile
                                ? manifest.license
                                : undefined,
                            assetIds,
                            cloneUrl,
                            sourceUuid: source.uuid,
                            installed: Boolean(provenance),
                            branches,
                            releases,
                            defaultBranch,
                            installedBranch: provenance?.branch,
                            installedCommit: provenance?.commit,
                            installedVersion,
                            updateAvailable: Boolean(
                                provenance &&
                                channel &&
                                (provenance.commit && channel.commit
                                    ? provenance.commit !== channel.commit
                                    : installedVersion &&
                                      channel.version &&
                                      installedVersion !== channel.version),
                            ),
                            readme: readmeResponse.ok
                                ? rawReadme
                                    ? await readmeResponse.text()
                                    : await this.readRepositoryFile(
                                          source,
                                          readmeResponse,
                                      )
                                : undefined,
                        } satisfies MarketplaceModule,
                    };
                } catch (error) {
                    if (
                        source.scanPrivateRepos === true &&
                        privateRepository &&
                        error instanceof Error &&
                        /^module_(?:manifest|source)_discovery_failed:(?:401|403)$/.test(
                            error.message,
                        )
                    ) {
                        throw new Error(
                            "private_repository_contents_access_failed",
                        );
                    }
                    this.log(
                        "error",
                        "module_marketplace_repository_discovery_failed",
                        {
                            component: "module-marketplace",
                            operation: "discoverRepository",
                            reason: discoveryFailureReason(error),
                            sourceUuid: source.uuid,
                            privateRepository,
                            errorName:
                                error instanceof Error
                                    ? error.name
                                    : "UnknownError",
                        },
                    );
                    return { cloneUrl, module: null, failed: true };
                }
            }),
        );
        const fresh = candidates.flatMap((candidate) =>
            candidate.module ? [candidate.module] : [],
        );
        const inconclusiveCloneUrls = new Set(
            candidates
                .filter((candidate) => !candidate.module)
                .map((candidate) => candidate.cloneUrl),
        );
        return {
            modules: fresh,
            inconclusiveCloneUrls,
            sourceFailures: candidates.some((candidate) => candidate.failed)
                ? [
                      {
                          sourceUuid: source.uuid,
                          sourceName: source.name,
                          code: "module_source_refresh_failed",
                      },
                  ]
                : [],
        };
    }

    private async listSourceRepositories(
        source: ModuleSource,
        headers: Record<string, string>,
    ): Promise<Array<Record<string, unknown>>> {
        const namespace = encodeURIComponent(source.namespace);
        const sourceEndpoint =
            source.provider === "github"
                ? `${source.baseUrl}/orgs/${namespace}/repos?per_page=100&type=all`
                : `${source.baseUrl}/groups/${namespace}/projects?per_page=100&include_subgroups=true`;
        const repositories = await this.fetchPaginated(sourceEndpoint, headers);
        if (source.provider !== "github" || source.scanPrivateRepos !== true) {
            return repositories;
        }

        const accessiblePrivateRepositories = await this.fetchPaginated(
            `${source.baseUrl}/user/repos?per_page=100&visibility=private`,
            headers,
        );
        const normalizedNamespace = source.namespace.toLowerCase();
        const matchingPrivateRepositories =
            accessiblePrivateRepositories.filter((repository) => {
                const owner = repository.owner as
                    Record<string, unknown> | undefined;
                const ownerLogin = String(owner?.login ?? "").toLowerCase();
                const fullNameOwner = String(repository.full_name ?? "")
                    .split("/", 1)[0]
                    .toLowerCase();
                return (
                    ownerLogin === normalizedNamespace ||
                    fullNameOwner === normalizedNamespace
                );
            });
        const repositoriesByIdentity = new Map(
            repositories.map((repository) => [
                String(repository.id ?? repository.full_name ?? ""),
                repository,
            ]),
        );
        for (const repository of matchingPrivateRepositories) {
            repositoriesByIdentity.set(
                String(repository.id ?? repository.full_name ?? ""),
                repository,
            );
        }
        return [...repositoriesByIdentity.values()];
    }

    protected async hasRootLicenseFile(
        source: ModuleSource,
        projectPath: string,
        defaultBranch: string,
        headers: Record<string, string>,
    ): Promise<boolean> {
        for (const filename of ["LICENSE", "LICENSE.md", "LICENSE.txt"]) {
            const rawUrl = this.publicGithubFile(
                source,
                projectPath,
                defaultBranch,
                filename,
            );
            const response = await fetchMarketplaceResource(
                rawUrl ??
                    this.resolveRepositoryAssetUrl(
                        source,
                        projectPath,
                        defaultBranch,
                        filename,
                    ),
                rawUrl ? { method: "HEAD" } : { headers },
            ).catch(() => undefined);
            if (response?.ok) return true;
        }
        return false;
    }

    protected async readCachedCatalog(
        sourceUuids?: string[],
    ): Promise<MarketplaceModule[]> {
        try {
            const value = JSON.parse(
                await readFile(this.catalogPath, "utf8"),
            ) as MarketplaceModule[];
            if (!Array.isArray(value)) return [];
            return sourceUuids
                ? value.filter((module) =>
                      sourceUuids.includes(module.sourceUuid),
                  )
                : value;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
            throw error;
        }
    }

    protected async readScanAttempts(): Promise<Record<string, string>> {
        try {
            const value = JSON.parse(
                await readFile(this.scanAttemptsPath, "utf8"),
            ) as unknown;
            return value && typeof value === "object" && !Array.isArray(value)
                ? (value as Record<string, string>)
                : {};
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
            throw error;
        }
    }

    protected async recordScanAttempt(
        sourceUuid: string,
        revision?: string,
    ): Promise<void> {
        const update = async () => {
            const attempts = await this.readScanAttempts();
            for (const key of Object.keys(attempts))
                if (key.split(":")[0] === sourceUuid) delete attempts[key];
            attempts[`${sourceUuid}:${revision ?? "default"}`] =
                new Date().toISOString();
            await writeMarketplaceSnapshot(this.scanAttemptsPath, attempts);
        };
        this.catalogMutation = this.catalogMutation.then(update, update);
        await this.catalogMutation;
    }

    protected async replaceCachedSource(
        sourceUuid: string,
        modules: MarketplaceModule[],
        configuredSources: () => Promise<ModuleSource[]>,
        revision?: string,
    ): Promise<boolean> {
        const replace = async () => {
            const sources = await configuredSources();
            if (
                !sources.some(
                    (source) =>
                        source.uuid === sourceUuid &&
                        source.revision === revision,
                )
            )
                return false;
            const configuredSourceUuids = new Set(
                sources.map((source) => source.uuid),
            );
            const cached = await this.readCachedCatalog();
            const retained = cached.filter(
                (module) =>
                    module.sourceUuid !== sourceUuid &&
                    configuredSourceUuids.has(module.sourceUuid),
            );
            await writeMarketplaceSnapshot(this.catalogPath, [
                ...retained,
                ...this.applyCachedSelectedBranches(modules, cached),
            ]);
            return true;
        };
        const mutation = this.catalogMutation.then(replace, replace);
        this.catalogMutation = mutation.then(
            () => undefined,
            () => undefined,
        );
        return mutation;
    }

    protected async updateCachedInstallation(
        uuid: string,
        installed: boolean,
    ): Promise<void> {
        const update = async () => {
            const cached = await this.readCachedCatalog();
            const modules = cached.map((module) =>
                module.uuid === uuid
                    ? {
                          ...module,
                          installed,
                          installedBranch: undefined,
                          installedCommit: undefined,
                          updateAvailable: false,
                      }
                    : module,
            );
            await writeMarketplaceSnapshot(this.catalogPath, modules);
        };
        this.catalogMutation = this.catalogMutation.then(update, update);
        await this.catalogMutation;
    }

    protected async updateCachedSelectedBranch(
        uuid: string,
        branch: string,
    ): Promise<void> {
        const update = async () => {
            const cached = await this.readCachedCatalog();
            const modules = cached.map((module) => {
                if (module.uuid !== uuid) return module;
                const available = [
                    ...(module.branches ?? []),
                    ...(module.releases ?? []),
                ].some((entry) => entry.name === branch);
                if (!available) throw new Error("invalid_module_branch");
                return { ...module, selectedBranch: branch };
            });
            if (!modules.some((module) => module.uuid === uuid)) {
                throw new Error("module_not_found");
            }
            await writeMarketplaceSnapshot(this.catalogPath, modules);
        };
        this.catalogMutation = this.catalogMutation.then(update, update);
        await this.catalogMutation;
    }

    protected async updateCachedInstallState(
        uuid: string,
        branch: string,
        commit: string,
        version: string,
    ): Promise<void> {
        const update = async () => {
            const cached = await this.readCachedCatalog();
            const modules = cached.map((module) =>
                module.uuid === uuid
                    ? {
                          ...module,
                          installed: true,
                          installedBranch: branch,
                          selectedBranch: branch,
                          installedCommit: commit,
                          installedVersion: version,
                          version,
                          updateAvailable: false,
                      }
                    : module,
            );
            await writeMarketplaceSnapshot(this.catalogPath, modules);
        };
        this.catalogMutation = this.catalogMutation.then(update, update);
        await this.catalogMutation;
    }

    protected async pruneCachedSources(
        configuredSourceUuids: Set<string>,
    ): Promise<void> {
        const prune = async () => {
            const cached = await this.readCachedCatalog();
            const modules = cached.filter((module) =>
                configuredSourceUuids.has(module.sourceUuid),
            );
            await writeMarketplaceSnapshot(this.catalogPath, modules);
        };
        this.catalogMutation = this.catalogMutation.then(prune, prune);
        await this.catalogMutation;
    }
}
