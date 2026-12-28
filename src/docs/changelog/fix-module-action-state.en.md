# Module Update Schedules

**Feature Branch:** fix-module-action-state

## Schedule Checks and Updates

Administrators can schedule checks and automatic updates separately and exclude individual modules without losing manual updates. The marketplace tour explains both schedules and exclusions. Activity times follow your time preferences and translated errors suggest how to retry.

## Track Module Operations

Cards show module state and update direction. Long labels wrap within the controls. Administrators can follow queued and running work and review recent results after leaving the page. Actions on modules connected by hard dependencies wait for one another. Unrelated modules can run in parallel. When a scheduled update disables modules, the open Modules page refreshes navigation and removes their browser controls. You can reload Modules during an operation and continue following its progress while module routes refresh. Recent operations include manual and automatic catalog refreshes, with ten results per page. The marketplace groups modules by category and scrolls after five rows. Filtering the marketplace keeps cards and buttons the same width as in a full row. The marketplace uses the categories supplied by each module. Authors can specify up to two general categories.

If a dependency restores a module while its uninstall is queued, Cognis stops the uninstall before deleting any content. Disable the module before retrying. Meetings stays in the navigation menu during a Whiteboard upgrade.

When you return from module details, the release channel button keeps its spinning indicator and the label wraps inside the card.

## Keep Offline Storage Bounded

Cognis limits optional public files and reclaims space for offline permissions. Online pages remain usable when the browser runs out of storage. Offline upgrades keep authorized module files available even when the browser lacks space for a second copy.

## Browse Administration Logs

Administration Logs and Recent operations use the same page controls as Keyring Logs. Queued and running jobs appear alongside completed and failed jobs. Module operations now show start times and status in separate columns. Keyring keys and logs use the same table styles and independent page controls. Keyboard focus stays on the active paging button as log entries arrive and moves to the available direction at the first or last page. When you page through keys or logs with the keyboard, focus stays in the same table’s page controls. When a module operation changes status, you can keep paging through recent operations with the keyboard.

## Keep complete result lists

Search, logs, notifications and module history keep all matching results unless the caller explicitly requests a subset. Page size controls how many entries appear together.

## Log History

Open Logs to see ten entries per page from the active file. Select dates to include matching retained archives. Choose one day or two dates for a range. Only days with logs are selectable. Info is the default. Select All for debug entries. If creating or removing an archive index fails, the warning follows the configured console format and the separate console and file thresholds. Active logs remain available.

## Storage and Registration

Quotas — Choose a size and unit for the global default or a namespace, then save that setting. Move Native Registration or a registered SSO provider to Active and save. SSO also requires an enabled sign-in provider. Activate Native Registration under Methods to edit Can Invite. Move founding users or administrators between Available and Active by dragging or pressing Enter or Space.

## Profile initials

The header, presence lists and profile previews show the same initials and colour. Verified guests can see Community initials. Profiles outside your visibility show a question mark.

## Administration and account menu

Open Calendar to select log dates, then choose Refresh. The calendar stays closed until you open it. The account menu centres initials and refreshes them when the display name arrives.

## Commits

- [6b1d64b](https://github.com/Cognis-Labs-HQ/Cognis/commit/6b1d64b244036bef7187fdce311e009f993ad55f)
- [015287e](https://github.com/Cognis-Labs-HQ/Cognis/commit/015287ecd09ca013799f9356a13bc3670fb39dbb)
- [f1558a7](https://github.com/Cognis-Labs-HQ/Cognis/commit/f1558a74771a5a5e7b3cd50b3678cc89179ba378)
- [cd29510](https://github.com/Cognis-Labs-HQ/Cognis/commit/cd29510512450c7bbce99184137af4b8ba2a66de)
- [dd16a5b](https://github.com/Cognis-Labs-HQ/Cognis/commit/dd16a5b6420ff1272cd21decb4e520510def143e)
- [b9a590f](https://github.com/Cognis-Labs-HQ/Cognis/commit/b9a590ff739ed60e0f666b77af62c8673ff18ecf)
- [6b41a32](https://github.com/Cognis-Labs-HQ/Cognis/commit/6b41a3257a3cf6885e8bd3380f5365c32dc04f08)
- [73e9886](https://github.com/Cognis-Labs-HQ/Cognis/commit/73e98867128d3886b519c5a70b436a374f73a027)
- [0f246c0](https://github.com/Cognis-Labs-HQ/Cognis/commit/0f246c0d6030a6d32f6cfe024f16720a7510b134)
- [a826641](https://github.com/Cognis-Labs-HQ/Cognis/commit/a826641c9e9e069af0147db1bae935a73a3068f6)
- [3ad4441](https://github.com/Cognis-Labs-HQ/Cognis/commit/3ad44412ea36d7e0ad6cc6ec8ca8ab208b65ddbd)
- [c831624](https://github.com/Cognis-Labs-HQ/Cognis/commit/c8316241c06dea2482fdf47df815b75a1a0aa8a7)
- [1c4b697](https://github.com/Cognis-Labs-HQ/Cognis/commit/1c4b697b46e78a06503d058f26cb8c3d82a49064)
- [1f66750](https://github.com/Cognis-Labs-HQ/Cognis/commit/1f66750f5b55b4f42e68b140f4f7de787e888cc4)
- [0bb99eb](https://github.com/Cognis-Labs-HQ/Cognis/commit/0bb99ebaf5d4489d71b4d60c377d70681f2e21c1)
- [5fd7d06](https://github.com/Cognis-Labs-HQ/Cognis/commit/5fd7d0680a10ae8a99434fe5b29a525516fbaeee)
- [841d514](https://github.com/Cognis-Labs-HQ/Cognis/commit/841d51496d08a487e8e51deaa0ec4d40d9fc8ba1)
- [5b93525](https://github.com/Cognis-Labs-HQ/Cognis/commit/5b935259c166be6c37e79f88794fd1a22609e6ad)
- [58f8ef2](https://github.com/Cognis-Labs-HQ/Cognis/commit/58f8ef2368ed7e55e5eea38499aeed2d6f83ac4a)
- [770d54c](https://github.com/Cognis-Labs-HQ/Cognis/commit/770d54caa3fd2064d4c629ecda3cee4e9d86f365)
- [c719812](https://github.com/Cognis-Labs-HQ/Cognis/commit/c7198126f5981580a2b75728a65cdf34aee73f27)
- [05081f0](https://github.com/Cognis-Labs-HQ/Cognis/commit/05081f0ab3e984ac1e775285a25d9e67b629bdd1)
- [ed4726d](https://github.com/Cognis-Labs-HQ/Cognis/commit/ed4726dfffbcf46093dea3c070f63ec2e1be725f)
- [2064f79](https://github.com/Cognis-Labs-HQ/Cognis/commit/2064f79d8820e3e1b3f6e616b2e5b286ee056b6f)
- [b9b293d](https://github.com/Cognis-Labs-HQ/Cognis/commit/b9b293d6b043fd7502f3551cfa62931cb679ef32)
- [f9b41f9](https://github.com/Cognis-Labs-HQ/Cognis/commit/f9b41f9d37cee1de50c9b9918a10543fe83bfca1)
- [07cf7d6](https://github.com/Cognis-Labs-HQ/Cognis/commit/07cf7d632d71770fa965a0d817fd77878a2bd236)
- [8f66e99](https://github.com/Cognis-Labs-HQ/Cognis/commit/8f66e990461dcd95e5f860568028223039fc16a1)
