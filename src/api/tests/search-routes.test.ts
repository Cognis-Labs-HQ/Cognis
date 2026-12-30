import test from "node:test";
import assert from "node:assert/strict";
import { createSearchRoutes } from "../routes/search/index.js";
import { issueAccessToken } from "../../gateways/auth/access-tokens.js";

function makeRequest(token: string) {
    return {
        method: "GET",
        headers: { authorization: `Bearer ${token}` },
        [Symbol.asyncIterator]: async function* () {},
    } as any;
}

test("global search includes hidden profiles for admins", async () => {
    const adminToken = issueAccessToken("admin", "admin", 60);
    const calls: Array<{
        query: string;
        limit?: number;
        options?: { includeHidden?: boolean; requesterAccountId?: string };
    }> = [];
    const route = createSearchRoutes(async (query, limit, options) => {
        calls.push({ query, limit, options });
        return options?.includeHidden
            ? [
                  {
                      accountId: "hidden-user-id",
                      handle: "hidden-user",
                      displayName: "Hidden User",
                      avatarKey: "avatars/hidden-user.png",
                  },
              ]
            : [];
    });
    let status = 0;
    let body = "";

    await route(
        makeRequest(adminToken),
        {
            writeHead(code: number) {
                status = code;
            },
            end(payload: string) {
                body = payload;
            },
        } as any,
        new URL("http://localhost/api/v1/search?q=hidden&type=users"),
    );

    assert.equal(status, 200);
    assert.deepEqual(calls, [
        {
            query: "hidden",
            limit: undefined,
            options: { includeHidden: true, requesterAccountId: "admin" },
        },
    ]);
    const parsed = JSON.parse(body);
    assert.equal(parsed.data.length, 1);
    assert.equal(parsed.data[0].handle, "hidden-user");
    assert.equal(parsed.data[0].avatarKey, "avatars/hidden-user.png");
});

test("global search excludes hidden profiles for regular users", async () => {
    const userToken = issueAccessToken("alice", "user", 60);
    const calls: Array<{
        query: string;
        limit?: number;
        options?: { includeHidden?: boolean; requesterAccountId?: string };
    }> = [];
    const route = createSearchRoutes(async (query, limit, options) => {
        calls.push({ query, limit, options });
        return options?.includeHidden
            ? [
                  {
                      accountId: "hidden-user-id",
                      handle: "hidden-user",
                      displayName: "Hidden User",
                      avatarKey: "avatars/hidden-user.png",
                  },
              ]
            : [];
    });
    let status = 0;
    let body = "";

    await route(
        makeRequest(userToken),
        {
            writeHead(code: number) {
                status = code;
            },
            end(payload: string) {
                body = payload;
            },
        } as any,
        new URL("http://localhost/api/v1/search?q=hidden&type=users"),
    );

    assert.equal(status, 200);
    assert.deepEqual(calls, [
        {
            query: "hidden",
            limit: undefined,
            options: { includeHidden: false, requesterAccountId: "alice" },
        },
    ]);
    const parsed = JSON.parse(body);
    assert.deepEqual(parsed.data, []);
});

test("grouped search accepts an explicit limit and rejects invalid or repeated limits", async () => {
    const token = issueAccessToken("alice", "user", 60);
    const calls: (number | undefined)[] = [];
    const route = createSearchRoutes(async (_query, limit) => {
        calls.push(limit);
        return [];
    });
    for (const suffix of [
        "",
        "&limit=12345",
        "&limit=0",
        "&limit=2.5",
        "&limit=1&limit=2",
        "&limit=invalid",
    ]) {
        let status = 0;
        await route(
            makeRequest(token),
            {
                writeHead(code: number) {
                    status = code;
                },
                end() {},
            } as any,
            new URL("http://localhost/api/v1/search?q=alice" + suffix),
        );
        assert.equal(status, !suffix || suffix === "&limit=12345" ? 200 : 400);
    }
    assert.deepEqual(calls, [undefined, 12345]);
});

test("grouped profile results publish the category translation key", async () => {
    const route = createSearchRoutes(async () => [
        { accountId: "alice", handle: "alice" },
    ]);
    let body = "";
    await route(
        makeRequest(issueAccessToken("alice", "user", 60)),
        {
            writeHead(status: number) {
                assert.equal(status, 200);
            },
            end(payload: string) {
                body = payload;
            },
        } as any,
        new URL("http://localhost/api/v1/search?q=alice"),
    );
    const [group] = JSON.parse(body).data;
    assert.equal(group.category, "users");
    assert.equal(group.categoryLabelKey, "ui.reuse.users");
});
