import { createReadStream } from "node:fs";
import { readFile, writeFile, rename, rm } from "node:fs/promises";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";

const pending = new Map<string, Promise<number[]>>();
export function logMinute(line: string) {
    try {
        const time = Date.parse(JSON.parse(line).ts);
        if (Number.isFinite(time)) return Math.floor(time / 60000) * 60000;
    } catch {
        return undefined;
    }
}

// Store only occupied minutes. Local calendar days depend on the viewing administrator's timezone.
export async function indexArchive(file: string, contents?: Buffer) {
    const minutes = new Set<number>();
    const record = (line: string) => {
        const minute = logMinute(line);
        if (minute !== undefined) minutes.add(minute);
    };
    if (contents) contents.toString("utf8").split("\n").forEach(record);
    else {
        const source = createReadStream(file);
        const input = file.endsWith(".gz")
            ? source.pipe(createGunzip())
            : source;
        if (input !== source)
            source.on("error", (error) => input.destroy(error));
        try {
            for await (const line of createInterface({
                input,
                crlfDelay: Infinity,
            }))
                record(line);
        } finally {
            source.destroy();
            input.destroy();
        }
    }
    const data = [...minutes];
    const temporary = file + ".dates." + randomUUID();
    try {
        await writeFile(temporary, JSON.stringify(data), { mode: 0o600 });
        await rename(temporary, file + ".dates");
    } finally {
        await rm(temporary, { force: true });
    }
    return data;
}

export async function archiveMinutes(file: string) {
    const current = pending.get(file);
    if (current) return current;
    const loading = readFile(file + ".dates", "utf8").then(
        (text) => JSON.parse(text) as number[],
        (error) => {
            if (error.code !== "ENOENT") throw error;
            return indexArchive(file);
        },
    );
    pending.set(file, loading);
    try {
        return await loading;
    } finally {
        pending.delete(file);
    }
}
