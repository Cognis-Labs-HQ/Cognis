import type { CapabilityContracts } from "@cognis/core";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import type {
    StudyAdapter,
    StudyAdapterBootstrapCtx,
} from "../../../gateways/study/gateway.js";
import type { DatabaseExecutor } from "../../../gateways/db/reuse/db-executor.js";
import { enrolledAccounts } from "./store/preferences.js";
import { DatabaseClassesStore } from "./store/index.js";
import type { ClassesRouteOptions } from "./routes/index.js";
import { createClassesRoutes } from "./routes/index.js";
import type { UserPreferenceStore } from "../../../api/reuse/preference-store.js";
import {
    resolveRouteContext,
    type RouteContext,
} from "../../../api/reuse/route-context.js";

const ADAPTER_UI_ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "ui",
);

let adapterReady = false;

export function createStudyAdapter(): StudyAdapter {
    return {
        adapterId: "classes",
        adapterName: "Classes",
        getConfig: () => ({}),
        setConfig: () => {},
        isConfigured: () => adapterReady,
    };
}

/**
 * Page-serving route for `/classes`. Serves the classes SPA page.
 */
function createClassesPageRoute(
    routeContext: RouteContext | undefined,
    isAdapterEnabled: () => boolean,
) {
    const ctx = resolveRouteContext(routeContext);
    return async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        if (req.method && req.method !== "GET") return false;
        if (!isAdapterEnabled()) return false;
        if (url.pathname !== "/classes") return false;
        const session = ctx.getCookieSession(req);
        if (!session) {
            res.writeHead(302, { location: "/login" });
            res.end();
            return true;
        }
        if (!ctx.hasMinRole(session.role, "teacher")) {
            res.writeHead(302, { location: "/dashboard" });
            res.end();
            return true;
        }
        ctx.setPageSecurityHeaders(res);
        const html = await import("node:fs/promises").then((fs) =>
            fs.readFile(path.join(ADAPTER_UI_ROOT, "index.html"), "utf8"),
        );
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(html);
        return true;
    };
}

/**
 * Page-serving route for `/my-classes`. Serves the student classes SPA page.
 */
function createMyClassesPageRoute(
    routeContext: RouteContext | undefined,
    isAdapterEnabled: () => boolean,
) {
    const ctx = resolveRouteContext(routeContext);
    return async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        if (req.method && req.method !== "GET") return false;
        if (!isAdapterEnabled()) return false;
        if (url.pathname !== "/my-classes") return false;
        const session = ctx.getCookieSession(req);
        if (!session) {
            res.writeHead(302, { location: "/login" });
            res.end();
            return true;
        }
        if (session.role === "teacher") {
            res.writeHead(302, { location: "/classes" });
            res.end();
            return true;
        }
        ctx.setPageSecurityHeaders(res);
        const html = await import("node:fs/promises").then((fs) =>
            fs.readFile(path.join(ADAPTER_UI_ROOT, "my-classes.html"), "utf8"),
        );
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(html);
        return true;
    };
}

export async function bootstrapStudyAdapter(
    ctx: StudyAdapterBootstrapCtx,
): Promise<void> {
    const routeContext =
        ctx.capabilities.get<RouteContext>("auth:routeContext");
    const databaseExecutor =
        ctx.capabilities.get<DatabaseExecutor>("db:executor");
    if (!databaseExecutor) {
        ctx.log?.(
            "warn",
            "Study/classes adapter: no DB executor available — skipping.",
            { component: "study-classes" },
        );
        return;
    }

    const store = new DatabaseClassesStore(databaseExecutor);

    try {
        await store.ensureSchema();
    } catch (error) {
        ctx.log?.(
            "error",
            "Study/classes adapter: schema initialisation failed.",
            {
                component: "study-classes",
                error: error instanceof Error ? error.message : String(error),
            },
        );
        return;
    }

    adapterReady = true;
    const deleteAccountActivity = async (accountId: string) => {
        await databaseExecutor.transaction(async (transactionDatabase) => {
            const classResult = await transactionDatabase.executeCommand({
                option: "SELECT",
                table: "study_classes",
                columns: ["id"],
                where: [{ column: "teacher_account_id", value: accountId }],
            });
            for (const classRow of classResult.rows ?? []) {
                const classId = String(classRow.id);
                for (const table of ["class_memberships", "classroom_state"]) {
                    await transactionDatabase.executeCommand({
                        option: "DELETE",
                        table,
                        where: [{ column: "class_id", value: classId }],
                    });
                }
            }
            const deletions = [
                ["class_memberships", "student_account_id"],
                ["teacher_requests", "account_id"],
                ["teacher_requests", "reviewed_by"],
                ["teacher_assignments", "account_id"],
                ["study_user_preferences", "account_id"],
                ["study_classes", "teacher_account_id"],
            ] as const;
            for (const [table, column] of deletions) {
                await transactionDatabase.executeCommand({
                    option: "DELETE",
                    table,
                    where: [{ column, value: accountId }],
                });
            }
        });
        ctx.log?.("info", "Deleted user classroom activity.", {
            component: "study-classes",
            operation: "delete_user_activity",
            accountId,
        });
    };
    ctx.capabilities.get<
        (ownerId: string, purge: (accountId: string) => Promise<void>) => void
    >("auth:registerAccountDataOwner")?.("classroom", deleteAccountActivity);
    ctx.flow.extend(
        "deprovision-user",
        "cleanup-dependencies",
        { id: "study-classes:delete-user-activity" },
        async (stageCtx) => {
            const username = stageCtx.ctx
                .requireCapability<CapabilityContracts>("system:contracts")
                .resolve<{
                    deletedAccount(
                        input: unknown,
                        stageResults: object,
                    ): string | undefined;
                }>("auth:deprovisionOutcome", 1)
                .deletedAccount(stageCtx.input, stageCtx.stageResults);
            if (typeof username !== "string" || !username.trim()) {
                return { cleaned: false };
            }
            const accountId = username.trim().toLowerCase();
            await deleteAccountActivity(accountId);
            return { cleaned: true, accountId };
        },
    );

    const registerFileNamespace = ctx.capabilities.get<
        (definition: {
            id: string;
            ownerComponent: string;
            acl: { visibility: string };
        }) => void
    >("files:registerNamespace");
    const createNamespaceClient =
        ctx.capabilities.get<
            (request: {
                namespaceId: string;
                callerComponent: string;
            }) => unknown
        >("files:namespace");
    registerFileNamespace?.({
        id: "classes",
        ownerComponent: "study-classes",
        acl: { visibility: "private-group" },
    });
    if (createNamespaceClient) {
        ctx.capabilities.contribute(
            "study:classes:materialsFiles",
            createNamespaceClient({
                namespaceId: "classes",
                callerComponent: "study-classes",
            }),
        );
    }

    const isEnabled = () => ctx.isAdapterEnabled();
    const preferenceStore =
        ctx.capabilities.get<UserPreferenceStore>("preferences:store");
    const readTeacherManualApproval = async (): Promise<boolean> => {
        if (!preferenceStore) return true;
        const raw = await preferenceStore.get(
            "__system__",
            "security-settings",
        );
        if (!raw) return true;
        try {
            const parsed = JSON.parse(raw) as {
                requireTeacherManualApproval?: unknown;
            };
            return parsed.requireTeacherManualApproval !== false;
        } catch {
            return true;
        }
    };
    const accountStore = ctx.capabilities.get<{
        setRole(username: string, role: "teacher"): Promise<void>;
        exists(username: string): Promise<boolean>;
    }>("auth:accountStore");
    const profileStore = ctx.capabilities.get<{
        getProfile: (
            accountId: string,
        ) => Promise<{ handle?: string | null } | null>;
    }>("social:profileStore");
    const setProfileRole = ctx.capabilities.get<
        (handle: string, role: "teacher") => Promise<void>
    >("profile:setRoleByHandle");

    /**
     * study:classroom:listParticipantHandles — resolves normalized participant
     * handles for classroom-linked features.
     */
    ctx.capabilities.contribute(
        "study:classroom:listParticipantHandles",
        async (input: { classId: string }): Promise<string[]> => {
            const classId = String(input?.classId ?? "").trim();
            if (!classId) return [];
            const classRow = await store.getClassById(classId);
            if (!classRow) return [];
            const members = await store.getClassMembers(
                classId,
                classRow.teacherAccountId,
            );

            const accountIds = Array.from(
                new Set([
                    classRow.teacherAccountId,
                    ...members.map((member) => member.studentAccountId),
                ]),
            );
            const profileRows = await Promise.all(
                accountIds.map(async (accountId) => ({
                    accountId,
                    profile: profileStore
                        ? await profileStore.getProfile(accountId)
                        : null,
                })),
            );
            return Array.from(
                new Set(
                    profileRows
                        .map((row) =>
                            String(
                                row.profile?.handle ?? row.accountId ?? "",
                            ).toLowerCase(),
                        )
                        .map((handle) => handle.replace(/^@+/, "").trim())
                        .filter(Boolean),
                ),
            );
        },
    );

    ctx.capabilities.contribute("study:classes:access", {
        async learningLanguages(accountId: string) {
            if (!ctx.isAdapterEnabled()) return [];
            return (await store.getStudyPreferences(accountId))
                .learningLanguages;
        },
        async enrolledAccounts(language: string) {
            if (!ctx.isAdapterEnabled()) return new Set<string>();
            return enrolledAccounts(databaseExecutor, language);
        },
        async canRead(classId: string, accountId: string, role: string) {
            if (!ctx.isAdapterEnabled()) return false;
            const classRow = await store.getClassById(classId);
            if (!classRow) return false;
            if (role === "admin" || role === "owner") return true;
            if (classRow.teacherAccountId === accountId) return true;
            const members = await store.getClassMembers(
                classId,
                classRow.teacherAccountId,
            );
            return members.some(
                (member) =>
                    member.studentAccountId === accountId &&
                    member.status === "member",
            );
        },
        async canWrite(classId: string, accountId: string, role: string) {
            if (!ctx.isAdapterEnabled()) return false;
            const classRow = await store.getClassById(classId);
            if (!classRow) return false;
            return (
                role === "admin" ||
                role === "owner" ||
                classRow.teacherAccountId === accountId
            );
        },
        async listReadable(accountId: string, role: string) {
            if (!ctx.isAdapterEnabled()) return [];
            if (role === "admin" || role === "owner")
                return (await store.getAvailableClasses()).map(({ id }) => id);
            const taught = await store.getClassesForTeacher(accountId);
            const enrolled = await store.getEnrolledClasses(accountId);
            return [...new Set([...taught, ...enrolled].map(({ id }) => id))];
        },
        async listWritable(accountId: string, role: string, language?: string) {
            if (!ctx.isAdapterEnabled()) return [];
            const classes =
                role === "admin" || role === "owner"
                    ? await store.getAvailableClasses()
                    : await store.getClassesForTeacher(accountId);
            return classes
                .filter(
                    ({ languageCode }) =>
                        !language || languageCode === language,
                )
                .map(({ id }) => id);
        },
    });

    ctx.registerRoute(createClassesPageRoute(routeContext, isEnabled), "study");
    ctx.registerRoute(
        createMyClassesPageRoute(routeContext, isEnabled),
        "study",
    );
    ctx.registerRoute(
        createClassesRoutes(store, {
            requireTeacherManualApproval: readTeacherManualApproval,
            setRole: accountStore
                ? (username, role) => accountStore.setRole(username, role)
                : undefined,
            setProfileRole,
            accountExists: accountStore
                ? (id) => accountStore.exists(id)
                : undefined,
            routeContext,
            dispatchToRole: (role, envelope) => {
                const dispatch = ctx.capabilities.get<
                    (
                        role: "admin" | "teacher" | "user",
                        envelope: Parameters<
                            NonNullable<ClassesRouteOptions["dispatchToRole"]>
                        >[1],
                    ) => Promise<unknown>
                >("notify:dispatchToRole");
                return dispatch?.(role, envelope) ?? Promise.resolve(null);
            },
            log: ctx.log,
        }),
        "study",
    );

    ctx.registerPageExtension("dashboard", {
        id: "study-classes-dashboard",
        label: "ui.reuse.classes",
        scriptUrl: "/static/gateways/study/classes-dashboard-element.js",
        isEnabled: () => ctx.isAdapterEnabled(),
    });

    ctx.registerAdapterStaticDirectory?.("study", "classes", ADAPTER_UI_ROOT);
    ctx.registerSpaRoute?.({
        id: "study-classes-teacher-page",
        pattern: "^/classes$",
        base: "/classes",
        scriptUrl: "/static/adapters/study/classes/app.js",
        stylesheets: [
            "/static/styles/page-builder.css",
            "/static/styles/reuse/page-sections.css",
            "/static/adapters/study/classes/classes.css",
        ],
        isEnabled: () => ctx.isAdapterEnabled(),
    });
    ctx.registerSpaRoute?.({
        id: "study-classes-student-page",
        pattern: "^/my-classes$",
        base: "/my-classes",
        scriptUrl: "/static/adapters/study/classes/my-classes.js",
        stylesheets: [
            "/static/styles/page-builder.css",
            "/static/styles/reuse/page-sections.css",
            "/static/adapters/study/classes/classes.css",
        ],
        isEnabled: () => ctx.isAdapterEnabled(),
    });

    ctx.log?.("info", "Study/classes adapter: bootstrapped.", {
        component: "study-classes",
    });
}
