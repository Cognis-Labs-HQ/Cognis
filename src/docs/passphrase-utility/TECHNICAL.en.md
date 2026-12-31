# Technical Reference

The synchronous passphrase capability samples independent words with cryptographic randomness and validates word-count and formatting options.

## Interfaces

reuse:generatePassphrase is a synchronous ctx capability returning a string. Invalid word count or separator length throws RangeError; invalid types or capitalization throw TypeError.

### Source and integration example

An integrator obtains the generator through the scoped capability registry. The configured consumer, not the generator, owns storage and authorization.

```js
const generatePassphrase = ctx.capabilities.require("reuse:generatePassphrase");
const passphrase = generatePassphrase({
    words: 6,
    separator: "-",
    capitalization: "titlecase",
});
```

## Configuration

words must be a safe integer from 1 to 128. separator defaults to a hyphen and is limited to sixteen characters. capitalization accepts lowercase (default), uppercase or titlecase.

## Behavior

### Passphrase Utility

The API runtime provides `reuse:generatePassphrase` through `ctx` so modules such as Jitsi Meet can generate readable secrets without importing API internals.

## Security

Each word is selected using Node crypto.randomInt. Generation does not store or authorize the secret; callers must protect it and must not log the resulting passphrase.

## Reference

- [src/api/reuse/passphrase.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/reuse/passphrase.ts)
