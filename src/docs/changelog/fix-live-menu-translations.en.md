# Account menu translations

**Feature Branch:** fix-live-menu-translations

## Translated controls

Availability and Shares now follow language changes immediately. Search and dialog controls also use translated labels. Automated checks cover single-word labels and accessibility text across UI components.

## Shared locale settings

Browser pages, services and notifications use the same default locale. Search filters retain their identities when labels change. Page titles, guest labels and error messages follow the display language. Core 0.6.15 exposes the default locale and supported languages to adapters.

## Loading messages follow the selected language

Loading messages, popup controls, and accessibility labels use the selected language even before the network responds. Markdown code can still be copied while translations load or after a failed request. Each language now has a strings.json file generated from its strings.xml catalog.

## Translation API for extensions

Extension authors should use `i18n.translate(key)` for label lookups. The naming check now flags single-letter method names in calls and declarations.

## Commits

- [33d2564](https://github.com/Cognis-Labs-HQ/Cognis/commit/33d25641d3d64093e52d16dcecdbfbfe84d8730c)
- [a19bfc8](https://github.com/Cognis-Labs-HQ/Cognis/commit/a19bfc89c44c41df276432811644dc9666e578de)
- [9bff233](https://github.com/Cognis-Labs-HQ/Cognis/commit/9bff233bff37a7ea328523f39e88849efdf27737)
- [84c5e62](https://github.com/Cognis-Labs-HQ/Cognis/commit/84c5e6241c71950a56da3810be890511487fafa0)
- [01af62d](https://github.com/Cognis-Labs-HQ/Cognis/commit/01af62de536e4f6d22a83530f1404085774499bb)
- [aa49842](https://github.com/Cognis-Labs-HQ/Cognis/commit/aa4984210b0d5ca040e984ec2877956ec479316f)
- [8bf5654](https://github.com/Cognis-Labs-HQ/Cognis/commit/8bf5654d5e6823b02a2f64842ea609d71b18240d)
- [7db297d](https://github.com/Cognis-Labs-HQ/Cognis/commit/7db297d18ee550a88728d074ef31b657b07f8532)
- [e228acf](https://github.com/Cognis-Labs-HQ/Cognis/commit/e228acfe3dc455af15ba3bc50e7b8c3663c81df5)
- [601dcf6](https://github.com/Cognis-Labs-HQ/Cognis/commit/601dcf6647bfb616f31a3171757f6b7047e8f803)
- [341e93c](https://github.com/Cognis-Labs-HQ/Cognis/commit/341e93ce279064a9c3532d579f66bcc34c068cd9)
