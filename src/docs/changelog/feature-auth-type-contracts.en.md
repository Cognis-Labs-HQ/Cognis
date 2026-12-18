# Authentication Type Contracts

**Feature Branch:** feature-auth-type-contracts

## Typed Authentication Boundaries

Auth 2.2.16 and TFA 1.3.16 publish the updated contracts. Auth and TFA declarations now describe the existing account roles, external identity fields, database commands and cookie session projections. Session timeout validation retains the same accepted numeric values. Login assurance and single-use factor attempts remain unchanged.

## Faithful Component Tests

Authentication fixtures use the real structured database contract and registered flow stages. HTTP route tests pass their declared request metadata and retain rejection, persistence and lifecycle assertions. Full-source checking includes production and test files.

## Run the core suite in isolated checkouts

Docs route tests use a temporary archive. Auth and TFA translation tests supply the host logging capability, and test bindings follow the naming rules.

## Commits

- [111678d](https://github.com/Cognis-Labs-HQ/Cognis/commit/111678dc84dee7c6d9bfcfbe83583b4c68f19392)
- [c4f6ddf](https://github.com/Cognis-Labs-HQ/Cognis/commit/c4f6ddf9f21a744f7d9133292f614e98467d829f)
- [be83c1b](https://github.com/Cognis-Labs-HQ/Cognis/commit/be83c1b8857ed540915606f4477053f3f54b933a)
- [1993e06](https://github.com/Cognis-Labs-HQ/Cognis/commit/1993e06896d4f53db0c141931756b95a105ee7a5)
- [43cf7bb](https://github.com/Cognis-Labs-HQ/Cognis/commit/43cf7bbed59772483216ac8b8f6e37c7d9b341e2)
