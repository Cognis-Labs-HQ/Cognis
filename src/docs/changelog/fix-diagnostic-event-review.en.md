# Review for hardcoded error logs

**Feature Branch:** fix-diagnostic-event-review

## Check new error logs in pull requests

Automated review flags new error and fatal log messages that contain hardcoded prose. Use stable event IDs and structured metadata for diagnostics.

## Use lexical scope and handle missing history

The check resolves messages and logger aliases in the scope where they are used. If Git or the checkout history is unavailable, CI reports that the comparison was skipped and continues the build.

## Check conditional messages stored in constants

The diagnostic review checks both branches of a conditional error message referenced through a constant.

## Commits

- [4727a7f](https://github.com/Cognis-Labs-HQ/Cognis/commit/4727a7fdb8d91ef82c1985f3d35efa4ecd698d00)
- [bf02cf4](https://github.com/Cognis-Labs-HQ/Cognis/commit/bf02cf49f252219217ca4d6cba101ea3cf898e18)
- [d003cd5](https://github.com/Cognis-Labs-HQ/Cognis/commit/d003cd5b17425b39c2317fb5839010bd8f035cb8)
- [b0e4dd0](https://github.com/Cognis-Labs-HQ/Cognis/commit/b0e4dd01ef104f5f3e8193000e31c4d6d73d3fa2)
