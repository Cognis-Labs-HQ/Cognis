import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readRepositoryFile = (path) =>
    readFile(new URL(`../../../${path}`, import.meta.url), "utf8");

test("nginx preserves an incoming HTTPS forwarding scheme", async () => {
    const configuration = await readRepositoryFile(
        "docker/cognis-web/default.conf.template",
    );

    assert.match(configuration, /~\*\^https\$ https;/);
    assert.equal(
        configuration.match(
            /proxy_set_header X-Forwarded-Proto \$forwarded_proto;/g,
        )?.length,
        3,
    );
});

test("nginx delegates API upload limits to application quotas", async () => {
    const configuration = await readRepositoryFile(
        "docker/cognis-web/default.conf.template",
    );
    const apiLocation = configuration.match(
        /location \^~ \/api\/ \{([\s\S]*?)\n    \}/,
    )?.[1];

    assert.ok(apiLocation);
    assert.match(apiLocation, /client_max_body_size 0;/);
});

for (const profile of ["postgres", "mariadb"]) {
    test(`${profile} Compose profile requires deployment settings`, async () => {
        const configuration = await readRepositoryFile(
            `docker-compose.${profile}.yaml`,
        );

        assert.match(
            configuration,
            /DATA_ENCRYPTION_KEY: \$\{DATA_ENCRYPTION_KEY:\?/,
        );
        assert.match(configuration, /EXTERNAL_HOST: \$\{EXTERNAL_HOST:\?/);
        assert.match(configuration, /PASSWORD: \$\{[A-Z_]+PASSWORD:\?/);
        assert.match(
            configuration,
            /COGNIS_EXTERNAL_MODULES_ROOT: \/app\/external-modules/,
        );
        assert.match(
            configuration,
            /COGNIS_MODULE_SOURCES_PATH: \/app\/config\/module-sources\.json/,
        );
        assert.match(configuration, /appmodules:\/app\/external-modules/);
        assert.match(configuration, /^    appmodules:$/m);
    });
}

test("the production image stores module source configuration in the persistent config root", async () => {
    const dockerfile = await readRepositoryFile("docker/Dockerfile");

    assert.match(
        dockerfile,
        /COGNIS_MODULE_SOURCES_PATH=\/app\/config\/module-sources\.json/,
    );
});

test("the production image installs dependencies without registry audit requests", async () => {
    const dockerfile = await readRepositoryFile("docker/Dockerfile");

    assert.match(
        dockerfile,
        /npm ci --ignore-scripts --include=dev --no-audit --no-fund/,
    );
    assert.match(
        dockerfile,
        /npm prune --ignore-scripts --omit=dev --no-audit --no-fund/,
    );
});

test("production pruning retains the parser used by installed module validation", async () => {
    const [manifest, lockfile] = (
        await Promise.all([
            readRepositoryFile("package.json"),
            readRepositoryFile("package-lock.json"),
        ])
    ).map((contents) => JSON.parse(contents));

    const runtimeRange = manifest.dependencies?.prettier;
    assert.equal(typeof runtimeRange, "string");
    assert.equal(lockfile.packages[""].dependencies.prettier, runtimeRange);
    const parser = lockfile.packages["node_modules/prettier"];
    assert.ok(parser);
    assert.notEqual(parser.dev, true);
});
