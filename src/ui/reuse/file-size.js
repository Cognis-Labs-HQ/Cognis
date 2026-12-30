/** File-size editors use binary units while APIs retain their declared unit. */
const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
function factor(unit) {
    const index = units.indexOf(unit);
    return index < 0 ? NaN : 1024 ** index;
}
export function splitFileSize(value, storageUnit = "B") {
    const bytes = Number(value) * factor(storageUnit);
    if (!Number.isSafeInteger(bytes) || bytes <= 0)
        return { value: "", unit: storageUnit };
    const unit = units.findLast((candidate) => bytes % factor(candidate) === 0);
    return { value: bytes / factor(unit), unit };
}
export function fileSizeOptions(selected) {
    return units
        .map(
            (unit) =>
                `<option value="${unit}"${unit === selected ? " selected" : ""}>${unit}</option>`,
        )
        .join("");
}
export function parseFileSize(value, unit, storageUnit = "B") {
    const bytes = Number(value) * factor(unit);
    if (
        !Number.isSafeInteger(bytes) ||
        bytes <= 0 ||
        !Number.isFinite(factor(storageUnit))
    )
        return null;
    return bytes / factor(storageUnit);
}
export function renderFileSize(
    attributes,
    value,
    unitLabel,
    storageUnit = "B",
) {
    const size = splitFileSize(value, storageUnit);
    return `<span class="file-size-control"><input ${attributes} type="number" min="0" step="any" data-size-storage="${sizeUnit(storageUnit)}" value="${size.value}"><select class="theme-select" aria-label="${unitLabel}" data-size-unit>${fileSizeOptions(size.unit)}</select></span>`;
}
function sizeUnit(unit) {
    if (!units.includes(unit)) throw new Error("invalid_size_unit");
    return unit;
}
export function readFileSize(field) {
    return parseFileSize(
        field.value,
        field.parentElement.querySelector("[data-size-unit]").value,
        field.dataset.sizeStorage,
    );
}
export function setFileSize(field, value) {
    const size = splitFileSize(value, field.dataset.sizeStorage);
    field.value = size.value;
    field.parentElement.querySelector("[data-size-unit]").value = size.unit;
}
