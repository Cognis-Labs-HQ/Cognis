# Usage

Practical procedures for External Modules.

## Prerequisites

Administrators need a trusted module source and compatible dependencies.

## Examples

Install a trusted package, review its declared settings and permissions, enable it and verify its contributed page or action.

A repository declares its stable identity and bootstrap entrypoint in `manifest.json`:

<!-- prettier-ignore -->
```json
{
  "uuid": "123e4567-e89b-42d3-a456-426614174000",
  "id": "example-module",
  "version": "1.0.0",
  "entrypoints": { "bootstrap": "bootstrap.js" }
}
```

The bootstrap contributes behavior only through its scoped context and returns cleanup for resources it owns:

<!-- prettier-ignore -->
```js
export async function bootstrapModule(ctx) {
  ctx.registerFlow({ id: 'example-module:constructPage', stages: ['content'] });
  ctx.flow.extend('example-module:constructPage', 'content',
    { id: 'example-module:content' }, async () => ({ ready: true }));
}
```

An administrator installs the repository from **Modules**, reviews its integrity and dependencies, explicitly enables it, and can later disable it to remove all registered UI and backend behavior without restarting Cognis.

In **Modules → Settings**, choose separate intervals for checking sources and applying updates. Both start disabled. Intervals of 1, 6, 12 or 24 hours start at midnight UTC. The server saves these settings across restarts. Excluded modules still show updates and support manual installation.

In the marketplace tour, open Settings when prompted to explore both schedules and the exclusions for installed modules.

Automatic updates use the latest saved catalog and stay on the installed source and channel. When both schedules coincide, the check runs first. Review missing channels, ambiguous versions and downgrades manually. Restart Cognis after updating an enabled module.

After confirmation, operations continue on the server even if you close the tab. All administrators can see queued and running work and the last 100 results since server startup. Wait for a module’s current action to finish before starting another on that module. Actions on modules connected by hard dependencies wait for one another. Unrelated modules can run in parallel. When a scheduled update disables modules, the open Modules page refreshes navigation and removes their browser controls.

The catalog scrolls after five rows. Select one or more categories to show modules that match any selection. Counts reflect the current view. Recent operations at the bottom shows queued, running, completed and failed jobs, including manual and automatic catalog refreshes. Use Previous and Next to review ten entries per page.

## Expected Results

The module's lifetime owns its routes and registrations; disabling it removes those contributions.

## Troubleshooting

Check signature or package validation, dependencies and logs. A module cannot acquire another component's private implementation merely by declaring a feature.
