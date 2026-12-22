import type { ModuleManifest } from "@cognis/core";
import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";

type TaskStatus = "queued" | "running" | "completed" | "failed";
interface ModuleTask {
    jobId: string;
    moduleUuid: string;
    moduleId: string;
    action: string;
    scheduled: boolean;
    status: TaskStatus;
    startedAt: number;
}

export class ModuleTaskError extends Error {
    constructor(
        readonly code: string,
        message: string,
        readonly status = 409,
        readonly details = {},
    ) {
        super(message);
    }
}

type Outcome = { data: unknown } | { error: ModuleTaskError };
type Job = { task: ModuleTask; finished: Promise<Outcome>; outcome?: Outcome };

function send(response: ServerResponse, status: number, body?: unknown) {
    response.writeHead(status, {
        "content-type": "application/json",
        "cache-control": "no-store",
    });
    response.end(JSON.stringify(body));
}

function sendError(response: ServerResponse, error: ModuleTaskError) {
    send(response, error.status, {
        error: { code: error.code, message: error.message, ...error.details },
    });
}

/** Cascades can travel in either direction, and references may use IDs or UUIDs. */
function relatedModules(
    identity: Pick<ModuleTask, "moduleId" | "moduleUuid">,
    manifests: readonly ModuleManifest[],
) {
    const related = new Set(
        [identity.moduleId, identity.moduleUuid].filter(Boolean),
    );
    const edges = new Map<string, Set<string>>();
    for (const { id, uuid, hardDependencies = [] } of manifests) {
        for (const reference of [uuid, ...hardDependencies]) {
            if (!edges.has(id)) edges.set(id, new Set());
            if (!edges.has(reference)) edges.set(reference, new Set());
            edges.get(id)!.add(reference);
            edges.get(reference)!.add(id);
        }
    }
    // Set iteration also visits newly added neighbours, including cycles only once.
    for (const id of related)
        for (const neighbour of edges.get(id) ?? []) related.add(neighbour);
    return related;
}

/** Keep active work and a bounded, repeatably readable history for this server. */
export class ModuleTasks {
    private readonly jobs = new Map<string, Job>();
    private readonly activity = new Map<string, ModuleTask>();
    private readonly completed: string[] = [];

    snapshot() {
        return Array.from(this.activity.values(), (task) => ({
            ...task,
        })).reverse();
    }

    private finish(task: ModuleTask) {
        this.completed.push(task.jobId);
        if (this.completed.length > 100) {
            const oldest = this.completed.shift()!;
            this.jobs.delete(oldest);
            this.activity.delete(oldest);
        }
    }

    /** Track inline scans without retaining their catalog or source credentials. */
    async trackRefresh<T extends { sourceFailures: readonly unknown[] }>(
        scheduled: boolean,
        scan: () => Promise<T>,
    ): Promise<T> {
        const task: ModuleTask = {
            jobId: randomUUID(),
            moduleId: "",
            moduleUuid: "",
            action: "refresh",
            scheduled,
            startedAt: Date.now(),
            status: "running",
        };
        this.activity.set(task.jobId, task);
        try {
            const report = await scan();
            task.status = report.sourceFailures.length ? "failed" : "completed";
            return report;
        } finally {
            if (task.status === "running") task.status = "failed";
            this.finish(task);
        }
    }

    enqueue(
        identity: Pick<
            ModuleTask,
            "moduleUuid" | "moduleId" | "action" | "scheduled"
        >,
        operation: () => Promise<unknown>,
        onError: (error: unknown) => ModuleTaskError,
        manifests: readonly ModuleManifest[] = [],
    ) {
        const related = relatedModules(identity, manifests);
        const blockers: Promise<Outcome>[] = [];
        for (const { task, outcome, finished } of this.jobs.values()) {
            if (
                !outcome &&
                (task.moduleUuid === identity.moduleUuid ||
                    (identity.moduleId && task.moduleId === identity.moduleId))
            )
                return;
            if (
                !outcome &&
                (related.has(task.moduleUuid) || related.has(task.moduleId))
            )
                blockers.push(finished);
        }
        const jobId = randomUUID();
        const task: ModuleTask = {
            ...identity,
            jobId,
            startedAt: Date.now(),
            status: "queued",
        };
        const finished = new Promise<Outcome>((resolve) => {
            setImmediate(async () => {
                if (blockers.length) await Promise.all(blockers);
                task.status = "running";
                try {
                    job.outcome = { data: await operation() };
                    task.status = "completed";
                } catch (error) {
                    job.outcome = {
                        error:
                            error instanceof ModuleTaskError
                                ? error
                                : onError(error),
                    };
                    task.status = "failed";
                }
                this.finish(task);
                resolve(job.outcome);
            });
        });
        const job: Job = { task, finished };
        this.jobs.set(jobId, job);
        this.activity.set(jobId, task);
        return job;
    }

    async respond(
        response: ServerResponse,
        job: Job | undefined,
        background: boolean,
        success = 200,
    ) {
        if (!job) {
            sendError(
                response,
                new ModuleTaskError(
                    "module_busy",
                    "A module action is already in progress.",
                ),
            );
        } else if (background) {
            send(response, 202, {
                data: { jobId: job.task.jobId, status: "pending" },
            });
        } else {
            const result = await job.finished;
            if ("error" in result) sendError(response, result.error);
            else send(response, success, success === 204 ? undefined : result);
        }
    }

    read(response: ServerResponse, jobId: string) {
        const job = this.jobs.get(jobId);
        if (!job)
            return sendError(
                response,
                new ModuleTaskError(
                    "module_install_job_not_found",
                    "Module task not found.",
                    404,
                ),
            );
        if (job.outcome && "error" in job.outcome)
            return sendError(response, job.outcome.error);
        send(response, 200, {
            data: job.outcome
                ? { status: "succeeded", data: job.outcome.data }
                : { status: "pending" },
        });
    }
}
