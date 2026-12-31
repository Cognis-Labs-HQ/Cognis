import assert from "node:assert/strict";
import test from "node:test";
import { CapabilityStore, createCtx, runBootstrapScope } from "@cognis/core";
import { InMemoryTestExecutor } from "../../../../gateways/db/tests/in-memory-test-executor.js";
import { createAdapter } from "../index.js";

async function fixture() {
    const root = createCtx();
    const capabilities = new CapabilityStore();
    const database = new InMemoryTestExecutor();
    capabilities.contribute("db:executor", database);
    const instances = new Map([
        ["alice", "alice-instance-one"],
        ["bob", "bob-instance-one"],
    ]);
    capabilities.contribute(
        "auth:getAccountInstanceId",
        async (accountId: string) => instances.get(accountId),
    );
    let enabled = true;
    let onChange!: (enabled: boolean) => Promise<void>;
    const adapter = createAdapter();
    await runBootstrapScope(root, "admin-code", () =>
        adapter.bootstrap!({
            capabilities,
            isEnabled: () => enabled,
            registerSyncTarget: () => {},
            onEnabledChange: (_id, listener) => {
                onChange = listener;
            },
        }),
    );
    const verify = (
        accountId: string,
        code: unknown,
        signal = new AbortController().signal,
        expiresAt = Date.now() + 60_000,
    ) =>
        adapter.verifyLogin({
            lifetime: { id: "attempt", signal, expiresAt },
            accountId,
            state: {},
            payload: { code },
        });
    return {
        database,
        instances,
        adapter,
        verify,
        async setEnabled(next: boolean) {
            enabled = next;
            await onChange(next);
        },
    };
}

test("Admin Code is login-only, account-bound and hashed", async () => {
    const { adapter, database, verify } = await fixture();
    assert.equal(await adapter.getLoginState!("alice"), null);
    await assert.rejects(
        adapter.beginSetup({
            lifetime: {
                id: "setup",
                expiresAt: Date.now() + 1000,
                signal: new AbortController().signal,
            },
            accountId: "alice",
            displayName: "Alice",
            issuer: "Cognis",
        }),
    );
    const { code, expiresAt } = await adapter.generateLoginCode!("alice");
    assert.match(code, /^[0-9A-F]{4}(?:-[0-9A-F]{4}){7}$/);
    assert.ok(Date.parse(expiresAt) > Date.now() + 23 * 60 * 60 * 1000);
    assert.ok(Date.parse(expiresAt) <= Date.now() + 24 * 60 * 60 * 1000);
    const { rows } = await database.executeCommand({
        option: "SELECT",
        table: "tfa_admin_codes",
    });
    assert.match(String(rows?.[0]?.code_hash), /^[0-9a-f]{64}$/);
    assert.equal(JSON.stringify(rows).includes(code), false);
    assert.deepEqual(await adapter.getLoginState!("alice"), { expiresAt });
    assert.equal(await adapter.getLoginState!("bob"), null);
    assert.equal((await verify("bob", code)).verified, false);
    assert.equal((await verify("alice", "incorrect")).verified, false);
    const concurrent = await Promise.all([
        verify("alice", code),
        verify("alice", code),
    ]);
    assert.equal(concurrent.filter((result) => result.verified).length, 1);
    assert.equal(await adapter.getLoginState!("alice"), null);
});

test("reissue invalidates previous code, disable suppresses valid code, reset revokes even disabled", async () => {
    const { adapter, verify, setEnabled } = await fixture();
    const first = await adapter.generateLoginCode!("alice");
    const second = await adapter.generateLoginCode!("alice");
    assert.notEqual(first.code, second.code);
    assert.equal((await verify("alice", first.code)).verified, false);
    await setEnabled(false);
    assert.equal(await adapter.getLoginState!("alice"), null);
    assert.equal((await verify("alice", second.code)).verified, false);
    await assert.rejects(adapter.generateLoginCode!("alice"));
    await setEnabled(true);
    assert.ok(await adapter.getLoginState!("alice"));
    assert.equal(
        (await verify("alice", second.code.toLowerCase().replaceAll("-", "")))
            .verified,
        true,
    );
    await adapter.generateLoginCode!("alice");
    await setEnabled(false);
    await adapter.revokeLoginCode!("alice");
    await setEnabled(true);
    assert.equal(await adapter.getLoginState!("alice"), null);
});

test("code expires at 24 hours and expired or aborted login attempts cannot consume", async () => {
    const { adapter, verify, database } = await fixture();
    const code = (await adapter.generateLoginCode!("alice")).code;
    const controller = new AbortController();
    controller.abort();
    assert.equal(
        (await verify("alice", code, controller.signal)).verified,
        false,
    );
    assert.equal(
        (await verify("alice", code, new AbortController().signal, Date.now()))
            .verified,
        false,
    );
    assert.ok(await adapter.getLoginState!("alice"));
    await database.executeCommand({
        option: "UPDATE",
        table: "tfa_admin_codes",
        set: { expires_at: new Date().toISOString() },
        where: [{ column: "account_id", value: "alice" }],
    });
    assert.equal(await adapter.getLoginState!("alice"), null);
    assert.equal((await verify("alice", code)).verified, false);
});

test("a recreated account cannot reuse an old account instance code", async () => {
    const { adapter, instances, verify } = await fixture();
    const old = await adapter.generateLoginCode!("alice");
    instances.set("alice", "alice-instance-two");
    assert.equal(await adapter.getLoginState!("alice"), null);
    assert.equal((await verify("alice", old.code)).verified, false);
    const replacement = await adapter.generateLoginCode!("alice");
    assert.equal((await verify("alice", replacement.code)).verified, true);
});
