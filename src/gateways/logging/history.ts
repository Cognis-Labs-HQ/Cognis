import type { BootstrapLog } from "../shared.js";
import { archiveMinutes } from "./archive-calendar.js";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { createGunzip } from "node:zlib";
import { ROTATED_LOG_SUFFIX_PATTERN } from "./logger.js";

export const historyReadFlow = "logging:readHistory";

type Entry = Record<string, unknown>;
type Match = { start: number; end: number; expires: number };
type Index = {
    inode: number;
    size: number;
    modified: number;
    offset: number;
    matches: Match[];
    days: Set<string>;
};

async function retainedFiles(active: string) {
    const directory = path.dirname(active);
    const prefix = path.basename(active) + ".";
    const files = await readdir(directory, { withFileTypes: true });
    const archives = files
        .filter(
            (file) =>
                file.isFile() &&
                file.name.startsWith(prefix) &&
                ROTATED_LOG_SUFFIX_PATTERN.test(file.name.slice(prefix.length)),
        )
        .map((file) => file.name)
        .sort()
        .reverse();
    // During compression both names can briefly refer to the same rotation.
    const names = new Set(archives);
    return [
        active,
        ...archives
            .filter(
                (name) =>
                    !name.endsWith(".gz") || !names.has(name.slice(0, -3)),
            )
            .map((name) => path.join(directory, name)),
    ];
}

async function* lines(
    file: string,
    compressed: boolean,
    start: number,
    end: number,
    signal: AbortSignal,
) {
    const input = createReadStream(file, {
        signal,
        ...(compressed ? {} : { start, end: end - 1 }),
    });
    const source = compressed ? input.pipe(createGunzip()) : input;
    if (compressed) input.on("error", (error) => source.destroy(error));
    let offset = compressed ? 0 : start;
    let remainder = Buffer.alloc(0);
    try {
        for await (const chunk of source) {
            const buffer = Buffer.concat([remainder, chunk]);
            let cursor = 0;
            for (
                let newline = buffer.indexOf(10);
                newline !== -1;
                newline = buffer.indexOf(10, cursor)
            ) {
                const next = offset + newline - cursor + 1;
                if (offset >= start)
                    yield {
                        start: offset,
                        end: next,
                        text: buffer.toString("utf8", cursor, newline).trim(),
                    };
                offset = next;
                if (offset >= end) return;
                cursor = newline + 1;
            }
            remainder = buffer.subarray(cursor);
        }
    } finally {
        input.destroy();
        source.destroy();
    }
}

/** Index complete matching lines per subscription. Keep byte positions, never the full log payload. */
export function createHistoryReader(
    active: string,
    parse: (text: string) => Entry,
    matches: (entry: Entry) => boolean,
    range: number | null,
    signal: AbortSignal,
    log: BootstrapLog,
    calendar: { from: string; to: string; format: Intl.DateTimeFormat },
) {
    const archiveDays = new Map<string, Set<string>>();
    const dayOf = (time: number) => calendar.format.format(time);
    const selected = (day: string) =>
        day >= calendar.from && day <= calendar.to;
    const indexes = new Map<string, Index>();
    let lastRevision = "";
    return (
        requested: number,
        limit: number,
        publishPage: (snapshot: Record<string, unknown>) => void,
    ) => {
        let retained: string[] = [];
        async function discover() {
            retained = await retainedFiles(active);
        }
        const files = [active];
        const days = new Set<string>();
        async function calendarIndex() {
            for (const file of archiveDays.keys())
                if (!retained.includes(file)) archiveDays.delete(file);
            for (const file of retained.slice(1)) {
                if (signal.aborted) return;
                if (!archiveDays.has(file))
                    archiveDays.set(
                        file,
                        new Set(
                            (
                                await archiveMinutes(file).catch((error) => {
                                    // Keep active logs available even if an older archive is damaged.
                                    log(
                                        "warn",
                                        "logging_calendar_unavailable",
                                        {
                                            component: "logging-gateway",
                                            operation: "calendar",
                                            code: error.code,
                                        },
                                    );
                                    return [];
                                })
                            ).map(dayOf),
                        ),
                    );
                const archive = archiveDays.get(file)!;
                for (const date of archive) days.add(date);
                if (calendar.from && [...archive].some(selected))
                    files.push(file);
            }
        }
        let total = 0;
        async function filter() {
            if (signal.aborted) return;
            for (const file of indexes.keys())
                if (!files.includes(file)) indexes.delete(file);
            const now = Date.now();
            for (const file of files) {
                const stats = await stat(file).catch((error) => {
                    if (error.code === "ENOENT") return null;
                    throw error;
                });
                if (!stats) {
                    indexes.delete(file);
                    continue;
                }
                const compressed = file !== active && file.endsWith(".gz");
                let index = indexes.get(file);
                if (
                    !index ||
                    index.inode !== stats.ino ||
                    stats.size < index.size ||
                    (index.modified !== stats.mtimeMs &&
                        (compressed || index.size === stats.size))
                ) {
                    index = {
                        inode: stats.ino,
                        size: 0,
                        modified: stats.mtimeMs,
                        offset: 0,
                        matches: [],
                        days: new Set(),
                    };
                    indexes.set(file, index);
                }
                if (index.size !== stats.size) {
                    for await (const line of lines(
                        file,
                        compressed,
                        index.offset,
                        compressed ? Infinity : stats.size,
                        signal,
                    )) {
                        index.offset = line.end;
                        if (!line.text) continue;
                        const entry = parse(line.text);
                        const time = Date.parse(String(entry.ts));
                        const day = Number.isFinite(time) ? dayOf(time) : "";
                        if (day) index.days.add(day);
                        if (matches(entry) && (!calendar.from || selected(day)))
                            index.matches.push({
                                start: line.start,
                                end: line.end,
                                expires: range
                                    ? Date.parse(String(entry.ts)) + range
                                    : Infinity,
                            });
                    }
                    index.size = stats.size;
                    index.modified = stats.mtimeMs;
                }
                if (range)
                    index.matches = index.matches.filter(
                        (match) => match.expires >= now,
                    );
                for (const day of index.days) days.add(day);
                total += index.matches.length;
            }
        }
        async function publish() {
            if (signal.aborted) return;
            const dates = [...days].sort();
            const revision =
                dates.join() +
                JSON.stringify(
                    [...indexes].map(([file, index]) => [
                        file,
                        index.inode,
                        index.size,
                        index.modified,
                        index.matches.length,
                    ]),
                );
            if (lastRevision === revision) return;
            const page = Math.min(
                requested,
                Math.max(1, Math.ceil(total / limit)),
            );
            let skip = (page - 1) * limit;
            const items: Entry[] = [];
            for (const file of files) {
                const hits = indexes.get(file)?.matches ?? [];
                if (skip >= hits.length) {
                    skip -= hits.length;
                    continue;
                }
                const stop = hits.length - skip;
                const selected = hits.slice(
                    Math.max(0, stop - (limit - items.length)),
                    stop,
                );
                const offsets = new Set(selected.map((match) => match.start));
                const rows: Entry[] = [];
                for await (const line of lines(
                    file,
                    file !== active && file.endsWith(".gz"),
                    selected[0].start,
                    selected[selected.length - 1].end,
                    signal,
                )) {
                    if (offsets.has(line.start)) rows.push(parse(line.text));
                }
                items.push(...rows.reverse());
                if (items.length === limit) break;
                skip = 0;
            }
            if (signal.aborted) return;
            publishPage({ items, total, page, dates });
            lastRevision = revision;
        }
        return { discover, calendarIndex, filter, publish };
    };
}
