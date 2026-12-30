import { readFile } from "node:fs/promises";
import type { ServerResponse } from "node:http";

export async function serveHtmlPage(
    res: ServerResponse,
    filePath: string,
): Promise<void> {
    try {
        const file = await readFile(filePath);
        res.writeHead(200, {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
            "referrer-policy": "no-referrer",
        });
        res.end(file);
    } catch {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(
            JSON.stringify({
                error: {
                    code: "not_found",
                    message: "Page not found.",
                },
            }),
        );
    }
}
