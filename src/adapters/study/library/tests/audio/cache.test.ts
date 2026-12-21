import assert from "node:assert/strict";
import test from "node:test";
import { createMemoryFiles } from "../reuse/capabilities.js";
import { LibraryAudioCache } from "../../audio-cache.js";

function createPrivateFiles() {
    return createMemoryFiles({
        beforePut(_actor, _key, _data, options) {
            assert.equal(options?.publicRead, false);
        },
    });
}

test("pack audio round-trips through the Files gateway", async () => {
    const files = createPrivateFiles();
    const cache = new LibraryAudioCache(files);
    await cache.store("packs/example.audio", "audio/ogg", Buffer.from("pack"));
    const stored = await cache.readStored("packs/example.audio");
    assert.equal(stored.mediaType, "audio/ogg");
    assert.equal(stored.data.toString(), "pack");
});

test("audio read-through shares retrieval and persistence, and survives cache reconstruction", async () => {
    const files = createPrivateFiles();
    const cache = new LibraryAudioCache(files);
    let calls = 0;
    const load = async () => {
        calls++;
        await new Promise((resolve) => setImmediate(resolve));
        return { mediaType: "audio/mpeg", data: new Uint8Array([1, 2, 3]) };
    };
    const results = await Promise.all(
        Array.from({ length: 20 }, () =>
            cache.readThrough("lookup.audio", load),
        ),
    );
    assert.equal(calls, 1);
    assert.ok(
        results.every((result) => result.data.equals(Buffer.from([1, 2, 3]))),
    );
    const restarted = new LibraryAudioCache(files);
    assert.deepEqual(
        await restarted.readThrough("lookup.audio", load),
        results[0],
    );
    assert.equal(calls, 1);
    await restarted.readThrough("changed-reading.audio", load);
    assert.equal(calls, 2);
});

test("failed audio fetches and cache writes remain retryable", async () => {
    const files = createPrivateFiles();
    const cache = new LibraryAudioCache(files);
    await assert.rejects(
        cache.readThrough("retry.audio", async () => {
            throw new Error("upstream_failed");
        }),
        /upstream_failed/,
    );
    const load = async () => ({
        mediaType: "audio/mpeg",
        data: new Uint8Array([1]),
    });
    const put = files.put;
    files.put = async () => {
        throw new Error("storage_failed");
    };
    await assert.rejects(
        cache.readThrough("retry.audio", load),
        /storage_failed/,
    );
    files.put = put;
    assert.equal((await cache.readThrough("retry.audio", load)).data[0], 1);
});
