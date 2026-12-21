import test from "node:test";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
    invalidateTokenVerification,
    isTokenVerificationFresh,
    issueAccessToken,
    recordTokenVerification,
    revokeSetupPendingAccessTokens,
    revokeAccessTokensForSubject,
    verifyAccessToken,
} from "../access-tokens.js";
import {
    getCookieSession,
    registerPageScriptOrigin,
    registerPageScriptOrigins,
    requireAuth,
    setPageSecurityHeaders,
} from "../guard.js";

test("access tokens issue and verify", () => {
    const token = issueAccessToken("u1", "admin", 60);
    const claims = verifyAccessToken(token);
    assert.equal(claims?.sub, "u1");
});

test("locking a secret flow invalidates the password confirmation window", () => {
    const token = issueAccessToken("confirmation-user", "user", 60);
    assert.equal(isTokenVerificationFresh(token, 60 * 60 * 1000), true);
    invalidateTokenVerification(token);
    assert.equal(isTokenVerificationFresh(token, 60 * 60 * 1000), false);
    recordTokenVerification(token);
    assert.equal(isTokenVerificationFresh(token, 60 * 60 * 1000), true);
});

test("guard enforces role scopes", () => {
    const token = issueAccessToken("u1", "user", 60);
    let status = 0;
    const claims = requireAuth(
        { headers: { authorization: `Bearer ${token}` } } as any,
        {
            writeHead(code: number) {
                status = code;
            },
            end() {},
        } as any,
        "admin",
    );
    assert.equal(claims, null);
    assert.equal(status, 403);
});

test("guard allows auth security sections during TFA setup pending flow", () => {
    const token = issueAccessToken("u1", "user", 60, {
        setupPending: true,
    });
    let status = 0;
    const claims = requireAuth(
        {
            headers: { authorization: `Bearer ${token}` },
            url: "/api/v1/auth/security-sections",
        } as any,
        {
            writeHead(code: number) {
                status = code;
            },
            end() {},
        } as any,
        "user",
    );
    assert.equal(status, 0);
    assert.deepEqual(claims, {
        sub: "u1",
        role: "user",
        providerId: "local",
        setupPending: true,
        ttlSeconds: 60,
        purpose: "session",
    });
});

test("token store persists tokens to disk across module reload", async () => {
    const temporaryDirectory = mkdtempSync(
        path.join(tmpdir(), "cognis-token-store-"),
    );
    const tokenStorePath = path.join(temporaryDirectory, "access-tokens.json");
    const tokenModulePath = new URL("../access-tokens.ts", import.meta.url)
        .href;

    const previousTokenStorePath = process.env.COGNIS_ACCESS_TOKEN_STORE_PATH;
    process.env.COGNIS_ACCESS_TOKEN_STORE_PATH = tokenStorePath;

    try {
        const firstLoad = await import(
            `${tokenModulePath}?first-load=${Date.now()}`
        );
        const token = firstLoad.issueAccessToken("persisted-user", "user", 120);

        const secondLoad = await import(
            `${tokenModulePath}?second-load=${Date.now()}`
        );
        const claims = secondLoad.verifyAccessToken(token);

        assert.deepEqual(claims, {
            sub: "persisted-user",
            role: "user",
            providerId: "local",
            setupPending: false,
        });
    } finally {
        if (previousTokenStorePath === undefined)
            delete process.env.COGNIS_ACCESS_TOKEN_STORE_PATH;
        else
            process.env.COGNIS_ACCESS_TOKEN_STORE_PATH = previousTokenStorePath;
        rmSync(temporaryDirectory, { recursive: true, force: true });
    }
});

test("revoking tokens by subject invalidates all issued tokens for that user", () => {
    const firstToken = issueAccessToken("subject-a", "user", 60);
    const secondToken = issueAccessToken("subject-a", "admin", 60);
    const otherToken = issueAccessToken("subject-b", "user", 60);

    const revoked = revokeAccessTokensForSubject("subject-a");
    assert.equal(revoked >= 2, true);
    assert.equal(verifyAccessToken(firstToken), null);
    assert.equal(verifyAccessToken(secondToken), null);
    assert.deepEqual(verifyAccessToken(otherToken), {
        sub: "subject-b",
        role: "user",
        providerId: "local",
        setupPending: false,
    });

    test("revoking setup-pending tokens includes every subject", () => {
        const pendingUserToken = issueAccessToken("pending-user", "user", 60, {
            setupPending: true,
        });
        const pendingAdminToken = issueAccessToken(
            "pending-admin",
            "admin",
            60,
            {
                setupPending: true,
            },
        );
        const normalToken = issueAccessToken("normal-user", "user", 60);

        const revokedCount = revokeSetupPendingAccessTokens();
        assert.ok(revokedCount >= 2);
        assert.equal(verifyAccessToken(pendingUserToken), null);
        assert.equal(verifyAccessToken(pendingAdminToken), null);
        assert.deepEqual(verifyAccessToken(normalToken), {
            sub: "normal-user",
            role: "user",
            providerId: "local",
            setupPending: false,
        });
    });
});

test("page security headers include registered script origins", () => {
    const headers = new Map<string, string>();
    const response = {
        setHeader(name: string, value: string) {
            headers.set(name.toLowerCase(), value);
        },
    } as unknown as import("node:http").ServerResponse;

    const registered = registerPageScriptOrigin(
        "https://meetings.example.test/path?ignored=true",
    );
    setPageSecurityHeaders(response);

    const contentSecurityPolicy = headers.get("content-security-policy") ?? "";
    assert.equal(registered, "https://meetings.example.test");
    assert.match(
        contentSecurityPolicy,
        /script-src 'self' https:\/\/meetings\.example\.test/,
    );
    assert.match(
        contentSecurityPolicy,
        /script-src-elem 'self' https:\/\/meetings\.example\.test/,
    );
    assert.match(
        contentSecurityPolicy,
        /connect-src 'self' https:\/\/meetings\.example\.test wss:\/\/meetings\.example\.test/,
    );
    assert.match(contentSecurityPolicy, /media-src 'self' blob:/);
});

test("page script origin registration rejects non-http origins", () => {
    assert.equal(registerPageScriptOrigin("javascript:alert(1)"), null);
    assert.equal(registerPageScriptOrigin(""), null);
});

test("page script origins are isolated and replaced per owner", () => {
    const firstOrigins = registerPageScriptOrigins("test:replaceable", [
        "https://first.example.test/path",
    ]);
    const secondOrigins = registerPageScriptOrigins("test:replaceable", [
        "https://second.example.test/path",
    ]);
    const headers = new Map<string, string>();
    const response = {
        setHeader(name: string, value: string) {
            headers.set(name.toLowerCase(), value);
        },
    } as unknown as import("node:http").ServerResponse;

    setPageSecurityHeaders(response);

    const contentSecurityPolicy = headers.get("content-security-policy") ?? "";
    assert.deepEqual(firstOrigins, ["https://first.example.test"]);
    assert.deepEqual(secondOrigins, ["https://second.example.test"]);
    assert.doesNotMatch(
        contentSecurityPolicy,
        /https:\/\/first\.example\.test/,
    );
    assert.match(contentSecurityPolicy, /https:\/\/second\.example\.test/);
});

test("cookie sessions expose page identity and reject missing or revoked sessions", () => {
    const req = new IncomingMessage(new Socket());
    assert.equal(getCookieSession(req), null);
    const token = issueAccessToken("cookie-page-user", "teacher", 60, {
        providerId: "external-provider",
        setupPending: true,
    });
    req.headers.cookie = `other=value; cognis_access_token=${encodeURIComponent(token)}`;
    assert.deepEqual(getCookieSession(req), {
        sub: "cookie-page-user",
        role: "teacher",
        providerId: "external-provider",
        setupPending: true,
    });
    revokeAccessTokensForSubject("cookie-page-user");
    assert.equal(getCookieSession(req), null);
});

test("ordinary guards reject Share credentials and preserve prefixed account sessions", () => {
    const recorder = {
        statusCode: 0,
        writeHead(status: number) {
            recorder.statusCode = status;
        },
        end() {},
    };
    const response = recorder as unknown as import("node:http").ServerResponse;
    const request = new IncomingMessage(new Socket());
    request.url = "/api/v1/search?q=fixture&type=users";
    const guest = issueAccessToken("share:synthetic:guest", "user", 60, {
        purpose: "share",
        providerId: "share",
    });
    request.headers.authorization = `Bearer ${guest}`;
    assert.equal(requireAuth(request, response), null);
    assert.equal(response.statusCode, 401);
    for (const accountId of ["ordinary-account", "share:ordinary-account"]) {
        const token = issueAccessToken(accountId, "user", 60);
        request.headers.authorization = `Bearer ${token}`;
        assert.equal(requireAuth(request, response)?.sub, accountId);
        revokeAccessTokensForSubject(accountId);
        assert.equal(requireAuth(request, response), null);
    }
    const pending = issueAccessToken("pending-scoped-fixture", "user", 60, {
        setupPending: true,
    });
    request.headers.authorization = `Bearer ${pending}`;
    assert.equal(requireAuth(request, response), null);
    assert.equal(response.statusCode, 403);
    request.url = "/api/v1/auth/session-identity";
    assert.equal(requireAuth(request, response)?.setupPending, true);
});
