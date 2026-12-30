# Assured Login Sessions

**Feature Branch:** feature-auth-session-assurance

## Delay session commitment

Require complete authentication before profile activation and ordinary token issuance. Fail closed on lifecycle or TFA evaluation failures, preserve explicit administrator disablement, and keep recovery codes usable during provider outages.

## Verify completion boundaries

Add staged owner contracts, atomic pending-attempt consumption, setup concurrency protection, translated errors, and component-owned offline regression coverage. Existing primary login extensions run before assessment; final login consumers now use `auth:login`.

## Preserve failed initialization

Core 0.6.4 records discovered gateway bootstrap failures separately from executable registrations. Auth distinguishes genuine optional absence and intentional disablement from failed initialization. Auth 2.2.5 and TFA 1.3.7 use terminal capabilities after all extensible policy gates, with operation-owned token cleanup and explicit non-transactional lifecycle limits.

## Keep the catalog available when translations fail

A missing required module translation and an unavailable language bundle have distinct localized error messages. The affected listing retains its module ID and controls, while filter labels come from successfully localized modules. Refreshing the catalog retries presentation loading.

## Enforce login authorization before releasing TFA challenges

Auth 2.2.15 honors a terminal policy denial after TFA assessment and discards the pending login attempt or setup token. External modules register static assets with `ctx.registerStaticDirectory`.

## Apply TFA policy before creating challenges

TFA 1.3.15 gives terminal policy denials precedence over pending challenges and creates login attempts or setup tokens only after the assessment hooks finish.

## Commits

- [16c520f](https://github.com/Cognis-Labs-HQ/Cognis/commit/16c520fe40b0feebf51fe58f0f3ae080dd44a428)
- [32aa5b9](https://github.com/Cognis-Labs-HQ/Cognis/commit/32aa5b9d708571c0df436924b1ebe45ee8ec690e)
