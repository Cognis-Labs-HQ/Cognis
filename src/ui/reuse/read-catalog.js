/** Read plain-text catalog entries outside the browser DOM. */
export function readCatalog(xml) {
    const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    const entries = new Map();
    for (const [, key, raw] of xml.matchAll(
        /<string name="([^"]+)">([^<]*)<\/string>/g,
    )) {
        entries.set(
            key,
            raw.replace(
                /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
                (_, entity) =>
                    entity.startsWith("#")
                        ? String.fromCodePoint(
                              parseInt(
                                  entity.slice(
                                      entity[1].toLowerCase() === "x" ? 2 : 1,
                                  ),
                                  entity[1].toLowerCase() === "x" ? 16 : 10,
                              ),
                          )
                        : entities[entity],
            ),
        );
    }
    return entries;
}
