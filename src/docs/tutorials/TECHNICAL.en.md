# Technical Reference

The tutorial host discovers page-bound guides, resolves owned targets and persists completion for the authenticated account.

## Interfaces

Components resolve `ui:tutorials` from browser ctx. The host installs it through installTutorials; registration and session actions execute named `ui:tutorial:*` flows. Page Composer contributes page-bound guides rather than components importing tutorial internals.

### Provider registration

Version 1 requires an owner scope and lifecycle signal. An owner supplies its translation catalog, registers semantic targets and plays, and disposes its registrations on teardown. Registration resolves localized strings before publishing a play.

```ts
export async function mountProvider(ctx) {
    const tutorials = ctx.capabilities.get("ui:tutorials");
    if (tutorials?.version !== 1)
        throw new Error("tutorial_contract_unavailable");
    const owner = tutorials.owner("module.example", {
        signal: ctx.signal,
        stringsBaseUrls: ["/static/modules/example/languages"],
    });
    try {
        const target = await owner.target("primary", {
            root: () => document.querySelector(".example-panel"),
            resolve: () =>
                document.querySelector(".example-panel [data-example-primary]"),
        });
        const play = await owner.register({
            version: 1,
            page: "/example",
            id: "introduction",
            titleKey: "module.example.tutorial.title",
            steps: [
                {
                    id: "primary",
                    highlightNext: false,
                    target: target.id,
                    titleKey: "module.example.tutorial.primary.title",
                    bodyKey: "module.example.tutorial.primary.body",
                    effects: { callout: true, arrow: true, spotlight: true },
                    interaction: "target",
                    advance: { event: "click" },
                },
            ],
        });
        ctx.capabilities.contribute("example:tutorial", play);
        return owner.dispose;
    } catch (error) {
        owner.dispose();
        throw error;
    }
}
```

## Configuration

Guides declare stable owner/guide/step identities, localized strings, page matching, visible targets and explicit highlightNext. Optional branches use targetAvailable and signals scoped to the opening action; language guides require enrollment.

## Behavior

An open popover stops ancestor clipping for tutorial targets. Viewport limits and scroll containers within the popover still apply.

Page discovery waits for account completion state and skips completed guides. Header replay starts a new session without clearing completion. Back and Restart retain the session example; cancelled openings and unmounted pages dispose pending targets. Completion is acknowledged only after persistence succeeds.

An opening action binds the tutorial branch before the trigger and retains its lifetime through asynchronous preparation. Cancellation before the first open prevents custom initialization. A branch cancellation requests protected dismissal; if the editor is kept, subsequent page changes still invoke `onOpen`. Page/account owner disposal is distinct and closes the owned popup. A nested confirmation retains its own identity; matching an administration settings editor uses the wrapper-published gateway and adapter identity. Settled openings remove abort listeners; older releases cannot revoke a newer opening. `targetScope` is a page-owned CSS selector and is mutually exclusive with `portal`; related steps retain the selected example until replay. A click with prevented default advances only when explicitly accepted by `advance.accept`.

## Security

Guide visibility and step conditions respect account roles and current resource access. A failed completion read is an error, not permission to replay automatically; private progress is stored per authenticated account.

## Reference

- [src/ui/reuse/tutorials/index.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/index.js)
- [src/ui/reuse/tutorials/runtime.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/runtime.js)
