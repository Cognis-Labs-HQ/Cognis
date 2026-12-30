import { createDefaultRouteContext } from "../../../../api/reuse/route-context.js";
import path from "node:path";
import { EventEmitter } from "node:events";
import { bootstrap as bootstrapLogging } from "../../bootstrap.js";
import {
    GatewayRegistry,
    CapabilityStore,
    createCtx,
    runBootstrapScope,
    CTX_CAPABILITY,
} from "@cognis/core";
import { RouteRegistry } from "../../../../api/reuse/route-registry.js";
import { UIRegistry } from "../../../../api/reuse/ui-registry.js";
import type { DatabaseExecutor } from "../../../db/reuse/db-executor.js";
import type { StructuredDatabaseCommand } from "../../../db/reuse/db-command.js";

class PreferenceDatabase implements DatabaseExecutor {
    readonly preferences = new Map<string, string>();

    async ensureTable() {}

    async executeCommand(command: StructuredDatabaseCommand) {
        if (command.option === "SELECT") {
            return {
                rows: [...this.preferences].map(
                    ([adapter_id, config_json]) => ({
                        adapter_id,
                        config_json,
                    }),
                ),
            };
        }
        if (command.option === "INSERT") {
            this.preferences.set(
                String(command.values.adapter_id),
                String(command.values.config_json),
            );
        }
        if (command.option === "DELETE") {
            this.preferences.delete(String(command.where?.[0]?.value));
        }
        return { rowCount: 1 };
    }

    async transaction<Result>(
        callback: (executor: DatabaseExecutor) => Promise<Result>,
    ): Promise<Result> {
        return callback(this);
    }
}
export { PreferenceDatabase };

export class ResponseRecorder extends EventEmitter {
    statusCode = 0;
    headers: Record<string, string> = {};
    payload = "";

    writeHead(code: number, headers?: Record<string, string>) {
        this.statusCode = code;
        this.headers = { ...this.headers, ...(headers ?? {}) };
    }

    setHeader(name: string, value: string) {
        this.headers[name.toLowerCase()] = value;
    }

    write(chunk: string | Buffer) {
        this.payload += String(chunk);
        return true;
    }

    end(chunk?: string | Buffer) {
        if (chunk) this.payload += String(chunk);
        this.emit("close");
    }
}

export class RequestRecorder extends EventEmitter {
    method: string;
    headers: Record<string, string>;
    body: string;

    constructor(method: string, token?: string, body = "") {
        super();
        this.method = method;
        this.headers = token ? { authorization: `Bearer ${token}` } : {};
        this.body = body;
    }

    async *[Symbol.asyncIterator]() {
        if (this.body) yield Buffer.from(this.body);
    }
}

export async function makeContext(
    databaseExecutor: DatabaseExecutor = new PreferenceDatabase(),
) {
    const capabilities = new CapabilityStore();
    const runtime = createCtx();
    capabilities.contribute(CTX_CAPABILITY, runtime);
    capabilities.contribute("db:executor", databaseExecutor);
    capabilities.contribute("file:append", async () => undefined);
    return {
        runtime,
        gatewayRegistry: new GatewayRegistry(),
        routeRegistry: new RouteRegistry(),
        capabilities,
        uiRegistry: new UIRegistry(),
        adaptersRoot: path.resolve(process.cwd(), "src", "adapters"),
    };
}

export function bootstrap(ctx: Awaited<ReturnType<typeof makeContext>>) {
    if (!ctx.capabilities.get("auth:routeContext")) {
        const auth = createDefaultRouteContext({ flow: ctx.runtime.flow });
        auth.getAuthClaims = (req) => {
            if (req.headers.authorization === "Bearer admin-fixture")
                return { sub: "admin-test", role: "admin" };
            if (req.headers.authorization === "Bearer user-fixture")
                return { sub: "module-user", role: "user" };
            return null;
        };
        auth.requireAuth = (req, res, minimum) => {
            const claims = auth.getAuthClaims(req);
            if (
                claims &&
                (!minimum || claims.role === minimum || claims.role === "admin")
            )
                return claims;
            res.writeHead(claims ? 403 : 401);
            res.end();
            return null;
        };
        ctx.capabilities.contribute("auth:routeContext", auth);
    }
    return runBootstrapScope(ctx.runtime, "gateway:logging", () =>
        bootstrapLogging(
            ctx as unknown as Parameters<typeof bootstrapLogging>[0],
        ),
    );
}
