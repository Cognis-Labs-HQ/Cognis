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

/** Keep active work and a bounded, repeatably readable history for this server. */
export class ModuleTasks {
    private readonly jobs = new Map<string, Job>();
    private readonly completed: string[] = [];

    snapshot() {
        return Array.from(this.jobs.values(), ({ task }) => ({
            ...task,
        })).reverse();
    }

    enqueue(
        identity: Pick<
            ModuleTask,
            "moduleUuid" | "moduleId" | "action" | "scheduled"
        >,
        operation: () => Promise<unknown>,
        onError: (error: unknown) => ModuleTaskError,
    ) {
        for (const { task, outcome } of this.jobs.values()) {
            if (
                !outcome &&
                (task.moduleUuid === identity.moduleUuid ||
                    (identity.moduleId && task.moduleId === identity.moduleId))
            )
                return;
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
                this.completed.push(jobId);
                if (this.completed.length > 100)
                    this.jobs.delete(this.completed.shift()!);
                resolve(job.outcome);
            });
        });
        const job: Job = { task, finished };
        this.jobs.set(jobId, job);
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
