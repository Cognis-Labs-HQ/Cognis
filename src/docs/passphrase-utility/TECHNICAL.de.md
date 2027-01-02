# Technische Referenz

Die synchrone Passphrasenfunktion wählt unabhängige Wörter kryptografisch zufällig aus und prüft Wortzahl sowie Formatoptionen.

## Schnittstellen

reuse:generatePassphrase ist eine synchrone ctx-Fähigkeit mit String-Ergebnis. Ungültige Anzahl oder Länge löst RangeError aus, Typ oder Schreibweise TypeError.

### Quelle und Integrationsbeispiel

Die Integration bezieht den Generator aus der begrenzten Fähigkeitsregistrierung. Speicherung und Autorisierung liegen beim Verbraucher, nicht beim Generator.

```js
const generatePassphrase = ctx.capabilities.require("reuse:generatePassphrase");
const passphrase = generatePassphrase({
    words: 6,
    separator: "-",
    capitalization: "titlecase",
});
```

## Konfiguration

words muss eine sichere Ganzzahl von 1 bis 128 sein. separator ist standardmäßig ein Bindestrich mit höchstens sechzehn Zeichen. capitalization erlaubt lowercase, uppercase oder titlecase.

## Verhalten

### Passphrasen-Dienstprogramm

Die API-Laufzeit stellt `reuse:generatePassphrase` über `ctx` bereit, damit Module wie Jitsi Meet lesbare Geheimnisse erzeugen können, ohne API-Interna zu importieren.

## Sicherheit

Jedes Wort wird mit Node crypto.randomInt gewählt. Erzeugung speichert oder autorisiert kein Geheimnis; Aufrufer müssen es schützen und dürfen es nicht protokollieren.

## Referenz

- [src/api/reuse/passphrase.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/reuse/passphrase.ts)
