# Shared Email Code Length

**Feature Branch:** feature-smtp-email-code-integration

## One SMTP setting for email codes

The Notification SMTP Code Length field governs email verification and Email Code TFA setup and login. Its localized information tooltip explains the shared policy, the 6-digit default and the 4–10-digit range. Consumers read the current SMTP policy when issuing a code; they do not store a second code-length setting. Blank numeric configuration fields preserve their existing value.

Press Enter in Test Recipient to send a test message using the current form values without saving the settings. The field fills the space beside the Test button.

Entering a test recipient or sending a test email leaves the adapter settings unchanged. Closing the dialog still protects any settings you edited.

## Send again when the countdown ends

Email controls show the remaining wait and unlock automatically. Changing the test recipient lets you test another address immediately.

Keep Settings open while a verification email is delayed. The code prompt opens after delivery. Adapter tests, debug messages and email invitations also wait for the original result without sending a second request for delivery.

Keep the share dialog open while SMTP retries delivery. When delivery finishes, the dialog keeps only failed addresses for another attempt. Closing the dialog stops polling but does not cancel mail already submitted.

Setup and login use separate delivery purposes. A rejected or failed resend leaves the previous unexpired code usable. The replacement takes effect only after successful delivery.

If SMTP retries delivery during two-factor setup, keep Settings open. The verification prompt appears after delivery without requesting a second code.

Keep the login prompt open while email delivery retries. The same request supplies the code length and resend countdown after delivery. Operators can now see each failed share delivery separately without exposing recipient addresses.

If email delivery takes more than five minutes, you can reload the login page while the extended login attempt is still valid.

If a share email response is lost, retry in the same dialog to recover the result. If the result expires, the dialog clears the recipient list. Check who received the link before sending again.

Selecting email verification just before the login deadline preserves the remaining login time while delivery is pending.

## Existing challenges keep their length

Changing the SMTP setting affects newly issued codes, including replacements requested by resend. Pending setup and login challenges retain their issued length until used, replaced or expired, and setup and login inputs use the active challenge’s length metadata. Required-email verification accepts the complete pending code without a separate fixed input limit.

Resuming a pending sign-in after a page reload preserves its issued input length without sending another code. A later provider-policy change applies to newly issued challenges; an older response cannot replace a newer sign-in prompt.

## Unavailable senders fail explicitly

Email-verification and Email Code TFA issuance require an available, configured SMTP policy owner. Missing or disabled owners do not silently fall back to a consumer default. SMTP method disable and gateway shutdown clear pending challenges; re-enable starts with fresh state.

## Extension contract and safe configuration

The standalone `notify:emailCodeLength` capability is removed. Extension consumers must read `notify:emailDeliveryPolicy().codeLength`; deploy the Notification gateway and both email adapters together. Provider configuration is normalized and persisted before runtime application. A failed application disables the provider and restores its previous saved configuration in the disabled state for administrator recovery. Ordinary SMTP authentication and email-verification consent are unchanged.

Configuration saves, patches, activation changes and persisted reloads are serialized per sender, including failed-save rollback. Different senders remain independent. Replacing a registered sender while its configuration work is pending fails explicitly; replacement can proceed once that work finishes. Configuration listeners run after the transaction is released, so they may await a subsequent update. The `notify:onSenderConfigChange` payload excludes all fields declared as `password` in the provider schema or listed by `getConfiguredSecretFields()`, including newly submitted values. Public normalized fields and activation state remain available; listeners must not rely on raw credentials.

## Keyring setup and tutorial controls

Use User Password is now a neutral button on the left. Press Enter in the keyring form to set up the keyring with the password you entered. Skip uses the cancel style in the floating tutorial menu.

## Component status feedback

Administration now shows which adapters, gateways and modules were enabled or disabled. Slower changes show progress. If a change fails, the message identifies the component and the controls refresh.

## Registration choices and broadcast audiences

Owners can enable new accounts separately for each SSO provider and public registration. Broadcasts default to All Users and keep actions readable on phones. Successful notification sends clear the form. The invitation page gives email and token actions equal emphasis.

## Module setup and navigation

Installation hints distinguish required modules from optional additions. Installing and then enabling a module prompts once for the same dependencies. Activation skips setup when all targeted adapters report valid configuration. Links expand the relevant component and scroll to it. A gear identifies rows with settings. Fresh visits to Modules open the catalogue. The discard prompt highlights Cancel to keep edits.

## Study links and live updates

Study notifications and Library links respect language enrollment. Stale links lead to language setup. Enabling the first language activates Study immediately. Activating a component or module checks for unseen release notes on the current page.

## Finish the Explore tutorial on any layer

Explore only offers card creation when the current layer has a usable plus button. On read-only layers such as Alphabet, the last available step shows Finish and the guide stays on the current layer.

## Flashcards add button

The plus button in Flashcards uses the same icon as Calendar. Select it to create or import a deck.

## Guided next steps

A gentle pulse points to the next action in tutorials, Study setup, card creation and module configuration. In Flashcards it highlights Show Answer when needed and Next Card when you can advance. Reduced motion turns the pulse off.

## Dictionary references in card order

References show each occurrence in card order, including repeated letters. In “test”, the first and last buttons both open the same “t” card.

## Open dictionary cards in Explore

Creating a card from a dictionary result opens it in Explore. Anyone who can read the saved card can open it directly from the same result. Other meanings remain available for creation.

## Keep Send on one line in Messages

The Send button keeps its full label on one line. The message field fills the remaining space on phones and larger screens.

## Immediate feedback in Docs

The reader highlights the selected view immediately. The shared loading wheel appears for slower requests. If loading fails, the reader restores the selection for the document still on screen.

## Explain timeout changes at login

Login explains when a timeout change ended your session. Reload Security settings to see the latest limit. A locked Never selector shows the unavailable cursor.

## Consistent Keyring buttons

Change Password uses the same padding and rounded corners as the other Keyring buttons and keeps its neutral colour.

## Broadcast audiences and module settings

The role table shows the selected count. Dependency actions refresh the catalogue while the prompt remains open. Disabling related modules no longer causes repeated tutorial alerts. Module details link directly to external settings.

## Adapter setup and email delivery

Setup guidance now recognizes saved SMTP credentials. Leaving a page stops debug and verification polling so late responses cannot open dialogs or display notifications on the next page.

## Broadcast controls on smaller screens

Broadcasts adapt to the available width. Play and Pause control visibility. The trash button asks for confirmation before permanently deleting a broadcast and its responses.

## Registration tutorial

The guide explains how to activate registration methods and manage invitation permissions. It skips controls you cannot use.

## Offline storage

Cognis now retires outdated bundles during upgrades and skips unchanged catalogue writes. When browser storage fills up, Cognis removes obsolete module assets and limits retries. Turning on offline mode in Settings requests persistent storage where supported. The browser sets the quota.

## Commits

- [569ad97](https://github.com/Cognis-Labs-HQ/Cognis/commit/569ad9700af1f4b55c1aeb77e478e62c9a97c494)
- [a34e813](https://github.com/Cognis-Labs-HQ/Cognis/commit/a34e813acc544eb2ac555a688d044906a1f21bcb)
- [d128463](https://github.com/Cognis-Labs-HQ/Cognis/commit/d1284631bc603dbaf0a194472efa5a0a246e2488)
- [0281a7b](https://github.com/Cognis-Labs-HQ/Cognis/commit/0281a7b53365cc39e73f6c7e0f9a00026b18be33)
- [cbb66f4](https://github.com/Cognis-Labs-HQ/Cognis/commit/cbb66f449abea0a63f723df9feb09fa933f9b448)
- [40c4414](https://github.com/Cognis-Labs-HQ/Cognis/commit/40c44144042d329fcf0e7478b01ea7525e1c8951)
- [9ac203f](https://github.com/Cognis-Labs-HQ/Cognis/commit/9ac203fa16571e86fcb049b148402ee0ba1f9c3d)
- [c064e7a](https://github.com/Cognis-Labs-HQ/Cognis/commit/c064e7ab313e85df07fad21f52d6951a8c27602b)
- [1f88ac1](https://github.com/Cognis-Labs-HQ/Cognis/commit/1f88ac110afd8b920e5c67896199cad714fe59db)
- [5306896](https://github.com/Cognis-Labs-HQ/Cognis/commit/5306896c4fe9c05b7a4af854ca9cce6d2a14c2c6)
- [45661d0](https://github.com/Cognis-Labs-HQ/Cognis/commit/45661d08bc55bd4d24a66aa3ca160cb185013590)
- [2ef5a0b](https://github.com/Cognis-Labs-HQ/Cognis/commit/2ef5a0bd6a9d4a4f3ee9f862e0d5b28de1aa5d51)
- [6923f93](https://github.com/Cognis-Labs-HQ/Cognis/commit/6923f9380b49a7aed139e90c78c1660b73f268b4)
- [b0cddb7](https://github.com/Cognis-Labs-HQ/Cognis/commit/b0cddb76dd8adf27e8373ba786f9abe4db1cc220)
- [f932b5b](https://github.com/Cognis-Labs-HQ/Cognis/commit/f932b5bd7f546dd575e0277aab7ba30906043c29)
- [82753bd](https://github.com/Cognis-Labs-HQ/Cognis/commit/82753bd17d548a1bd5f37c55f3e75d0ca04e0d38)
- [ed24ca5](https://github.com/Cognis-Labs-HQ/Cognis/commit/ed24ca5e7e3cfe7d3e7d8325853efe02d2733d5e)
- [5c0e00e](https://github.com/Cognis-Labs-HQ/Cognis/commit/5c0e00e966031910497237d8b7ce7a78293e0e3e)
- [3cd1e06](https://github.com/Cognis-Labs-HQ/Cognis/commit/3cd1e06aa005f04177c972af93a7821235b7e7f8)
- [a492521](https://github.com/Cognis-Labs-HQ/Cognis/commit/a4925210c0cb8c1de8b4407acfd8a651ddba3f5d)
- [061b6a0](https://github.com/Cognis-Labs-HQ/Cognis/commit/061b6a026e9c19e104282a47a79f7616da3475e6)
- [04a3346](https://github.com/Cognis-Labs-HQ/Cognis/commit/04a33468b5dcf9648bc2b9e9c4d603032d0e4854)
- [c77c105](https://github.com/Cognis-Labs-HQ/Cognis/commit/c77c10599e4f666072787403255702edf17b700b)
- [6478c88](https://github.com/Cognis-Labs-HQ/Cognis/commit/6478c881ac00e189c8c6a31ffeefe1bd4722becc)
- [5fd28d4](https://github.com/Cognis-Labs-HQ/Cognis/commit/5fd28d49ed847e779978eeb25b0eb041d97409ef)
- [cb41c8b](https://github.com/Cognis-Labs-HQ/Cognis/commit/cb41c8b91608b16e6f5a88aa8e2c534e10385697)
- [9575c29](https://github.com/Cognis-Labs-HQ/Cognis/commit/9575c29ec13de355338014bcc0d2a3798912ff5f)
- [86278b5](https://github.com/Cognis-Labs-HQ/Cognis/commit/86278b5fee14b63009fab1bb8e9c7248ce60f336)
- [a191f4d](https://github.com/Cognis-Labs-HQ/Cognis/commit/a191f4d1c0b28e935eaa977e66f482808a13c20c)
- [0bff356](https://github.com/Cognis-Labs-HQ/Cognis/commit/0bff3562c2eb9436f5f23cdc11578e3ba245208a)
- [e875208](https://github.com/Cognis-Labs-HQ/Cognis/commit/e875208a4e89410b821e5ae98975e60f7f864c06)
- [fbdcdee](https://github.com/Cognis-Labs-HQ/Cognis/commit/fbdcdee03f27cd29d230cdccca50e62058dac11f)
- [7f36cc6](https://github.com/Cognis-Labs-HQ/Cognis/commit/7f36cc6e5d98c31046977824e7b97638f20226af)
- [19d6da0](https://github.com/Cognis-Labs-HQ/Cognis/commit/19d6da03b4911c74389cc751088e6b01a7f29dee)
- [e6ed019](https://github.com/Cognis-Labs-HQ/Cognis/commit/e6ed0190149f213dbb0c9b779849ac3610a71ef7)
