const active = new WeakMap();

/**
 * Disable a button for a duration in seconds. Returns an idempotent cancel
 * function. A replacement timer always starts from the original label.
 * @example const cancel = startButtonCountdown(button, 15, { signal });
 */
export function startButtonCountdown(
    button,
    seconds,
    {
        signal,
        format,
        setDisabled = (disabled) => {
            button.disabled = disabled;
        },
    } = {},
) {
    active.get(button)?.();
    if (!Number.isFinite(seconds) || seconds <= 0 || signal?.aborted)
        return () => {};
    const deadline = Date.now() + seconds * 1000;
    const label = button.textContent;
    const suffix = !format && button.ownerDocument?.createTextNode("");
    if (suffix) button.append(suffix);
    let timer;
    function cancel() {
        if (active.get(button) !== cancel) return;
        active.delete(button);
        clearInterval(timer);
        signal?.removeEventListener("abort", cancel);
        if (suffix) suffix.remove();
        else button.textContent = label;
        setDisabled(false);
    }
    function update() {
        const remaining = Math.ceil((deadline - Date.now()) / 1000);
        if (remaining <= 0 || button.isConnected === false) return cancel();
        if (suffix) suffix.data = ` (${remaining}s)`;
        else
            button.textContent = format
                ? format(remaining)
                : `${label} (${remaining}s)`;
    }
    active.set(button, cancel);
    setDisabled(true);
    signal?.addEventListener("abort", cancel, { once: true });
    timer = setInterval(update, Math.min(1000, seconds * 1000));
    update();
    return cancel;
}

/** Read server timing on successful sends and explicit HTTP 429 responses. */
export function responseCooldownSeconds(response) {
    const retry = response?.status === 429 || response?.status === 503;
    if (!response?.ok && !retry) return 0;
    const value = response.headers
        ?.get?.(retry ? "Retry-After" : "RateLimit-Reset")
        ?.trim();
    if (!value) return 0;
    if (/^\d+$/.test(value)) {
        const seconds = Number(value);
        return Number.isSafeInteger(seconds) ? seconds : 0;
    }
    if (!retry || !/[a-z]/i.test(value)) return 0;
    const deadline = Date.parse(value);
    const serverTime = Date.parse(response.headers.get("Date"));
    const now = Number.isFinite(serverTime) ? serverTime : Date.now();
    return deadline > now ? Math.ceil((deadline - now) / 1000) : 0;
}

/** Keep request locks and retry deadlines scoped to a view and destination.
 * Call bind again when the target changes or a control is rendered again.
 */
export function createButtonCooldowns(readSeconds = responseCooldownSeconds) {
    const deadlines = new Map();
    const pending = new Map();
    const bindings = new WeakMap();
    function bind(button, key, signal) {
        if (!button) return;
        const previous = bindings.get(button);
        previous?.cancel?.();
        const deadline = deadlines.get(key);
        const binding = { key, signal };
        bindings.set(button, binding);
        if (previous?.pending) button.disabled = false;
        if (signal?.aborted) return;
        if (pending.has(key)) {
            binding.pending = true;
            button.disabled = true;
            pending.get(key).then(() => {
                if (!signal?.aborted && bindings.get(button) === binding)
                    bind(button, key, signal);
            });
        } else if (deadline > Date.now()) {
            binding.cancel = startButtonCountdown(
                button,
                (deadline - Date.now()) / 1000,
                { signal },
            );
        }
    }
    async function run(button, key, request, signal) {
        const now = Date.now();
        for (const [id, deadline] of deadlines)
            if (deadline <= now) deadlines.delete(id);
        if (pending.has(key) || deadlines.has(key) || signal?.aborted) return;
        let finish;
        pending.set(
            key,
            new Promise((resolve) => {
                finish = resolve;
            }),
        );
        bind(button, key, signal);
        let seconds = 0;
        try {
            const response = await request();
            seconds = readSeconds(response);
            return response;
        } finally {
            if (seconds) deadlines.set(key, Date.now() + seconds * 1000);
            pending.delete(key);
            finish();
        }
    }
    return { bind, run };
}
