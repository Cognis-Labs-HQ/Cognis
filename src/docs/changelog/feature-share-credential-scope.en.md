# Scope Shared Credentials

**Feature Branch:** feature-share-credential-scope

## Account and Guest Boundaries

Ordinary account guards accept only verified session-purpose credentials. Guest-aware resource handlers explicitly validate the current Share grant, then enforce their resource and capability permissions. Shared Calendar events, delegated chat, guest Keyrings and read-only Flashcards retain scoped access.

## Verified Session Identity

Auth and Share browser flows classify verified credentials rather than account-name prefixes or storage markers. Personal Study activity, Profile availability and offline delivery preserve legitimate prefixed accounts and their existing guest restrictions. Late authentication work cannot replace a newer session.

Auth preserves a verified offline session during identity-service interruptions. Share restores the saved account before Auth handles a rejected guest credential, and Messages resolves guest display metadata for stored senders after authorizing the room read.

## Use Stable Share Error Events

Share records identity verification failures with stable diagnostic event IDs and preserves the existing error metadata.

## Keep Module Dependency Icons Visible

The install and enable icons use the button color in both themes, including before the saved theme is applied. The module dependency dialog and Flashcards export reuse the same download icon.

## Align Share Table Action Icons

The Share table centers its action icons and uses pure white in dark mode and the theme text color in light mode.

## Commits

- [d4ce81f](https://github.com/Cognis-Labs-HQ/Cognis/commit/d4ce81f358beccf5b559295be48b4f0ee0cc2408)
- [1a2d25e](https://github.com/Cognis-Labs-HQ/Cognis/commit/1a2d25e7dc0ef6f19225f5e6cd5ccc65fcb74897)
- [0deea17](https://github.com/Cognis-Labs-HQ/Cognis/commit/0deea1701af7b4b1ca9da660a6ab299200125d0c)
- [5b5406b](https://github.com/Cognis-Labs-HQ/Cognis/commit/5b5406b24da755fa937a949fc918057376d2fa9f)
- [89ab6bb](https://github.com/Cognis-Labs-HQ/Cognis/commit/89ab6bb215b66c5ad16028e646d395d9b8b4a5ca)
- [71e116f](https://github.com/Cognis-Labs-HQ/Cognis/commit/71e116f479df0be455711ad9a75d1a7183bd94ba)
- [048f135](https://github.com/Cognis-Labs-HQ/Cognis/commit/048f135da5a66c05e95c1bab35debcdc4f76ddc0)
- [e08db0b](https://github.com/Cognis-Labs-HQ/Cognis/commit/e08db0b00a11ed25c1917b08257a2fa5c3e87542)
