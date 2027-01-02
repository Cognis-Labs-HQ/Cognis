# Technische Referenz

Nachrichten definiert private Direkt-, Gruppen- und Klassenunterhaltungen, raumbezogene Schlüssel, Zustellung und Verlaufsabgleich.

## Schnittstellen

### HTTP-API

Die folgenden Pfade beginnen relativ zu `/api/v1/social/messages`. JSON-Antworten verwenden `{ data: ... }`, außer der Schlüsselbestätigung (`204` ohne Inhalt). Raumaktionen setzen eine Mitgliedschaft oder die unter Sicherheit definierte externe Berechtigung voraus.

| Methode    | Pfad                                       | Eingabe und Ergebnis                                                                                                                               |
| ---------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET        | `/ping`                                    | Öffentliche Verfügbarkeitsprüfung; `200 { data: { ready: true } }`.                                                                                |
| GET        | `/users/lookup?q=…&limit=…`                | Berechtigte Empfängerprofile mit `canDirectMessage` und `requiresApproval`.                                                                        |
| GET        | `/rooms`                                   | Räume des Kontos, Mitglieder, letzte Nachricht, ungelesene Anzahl und Zugriffsstatus.                                                              |
| POST       | `/rooms`                                   | `{ handles, title?, kind? }`; `201` bei Erstellung, `200` bei Wiederverwendung oder `202 { data: { requiresApproval: true, requestId, status } }`. |
| GET        | `/requests`                                | Eingehende Nachrichtenanfragen mit Absenderprofil.                                                                                                 |
| POST       | `/requests/:id/approve`                    | `200` mit Direktraum; nur Empfänger.                                                                                                               |
| POST       | `/requests/:id/reject`                     | `200` mit `{ status: "rejected" }`; nur Empfänger.                                                                                                 |
| GET        | `/rooms/:id`                               | Raum, angereicherte Mitglieder, `isArchived`, `canSend`, `pendingRequest`.                                                                         |
| PATCH      | `/rooms/:id`                               | `{ avatarKey }` für Klassenräume; Mitgliedschaft und Lehrer- oder Administratorrolle erforderlich.                                                 |
| GET        | `/rooms/:id/messages?before=…&limit=…`     | Nachrichten mit Absender-, Zustell-, Lese- und Reaktionsmetadaten; `pendingRequest` neben `data`.                                                  |
| POST       | `/rooms/:id/messages`                      | `{ ciphertext, iv, authTag?, contentType?, operationId? }`; `201` mit gespeicherter Nachricht.                                                     |
| POST       | `/rooms/:id/messages/:messageId/reactions` | `{ emoji, active? }`; setzt den booleschen Zustand oder schaltet ihn ohne Angabe um; liefert `{ active }`.                                         |
| POST       | `/rooms/:id/read`                          | `{ readAt? }`; setzt den Lesezeitpunkt monoton fort.                                                                                               |
| GET / POST | `/rooms/:id/typing`                        | Andere aktive Schreibende; Aktualisierung mit `{ typing, ttlSeconds? }` (Standard 8, Bereich 1–30 Sekunden).                                       |
| POST       | `/rooms/:id/members`                       | `{ handle }`; Raumeigentümer oder -administrator.                                                                                                  |
| DELETE     | `/rooms/:id/members/:handle`               | Selbstständiger Austritt oder Entfernung durch Eigentümer.                                                                                         |
| POST       | `/rooms/:id/key-contribution`              | `{ keyContribution: { id, value, metadata } }` zur Übergabe an den Schlüsselbund.                                                                  |
| POST       | `/rooms/:id/key-contribution/acknowledge`  | Bestätigt die dauerhafte Schlüsselübergabe.                                                                                                        |
| GET / POST | `/emoji-usage`                             | Häufige Emojis des Kontos (`limit`); erhöht Anzahl mit `{ emoji }`.                                                                                |

Außer `/ping` und der ausdrücklich gewährten externen Berechtigung benötigen Anfragen eine authentifizierte Benutzersitzung. Häufige Fehler sind `400 bad_request`, `403 forbidden` oder `not_member`, `404 not_found`, `409 invalid_state`, `chat_archived`, `delivery_conflict`, `room_key_already_delivered` und `503 flow_unavailable`. Ungültige Vorgangskennungen und Lesezeitpunkte liefern `400`.

### Fähigkeitsverträge

| Fähigkeit / Ablauf                                                | Vertrag                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `social:messagesUiClient`                                         | Browser: `listRoomMessages(roomId, options)` (50 jüngste Serverdatensätze), `openPrivateRoom(payload, options)`, `sendRoomMessage(roomId, input)`. Liefert ursprüngliche `Response`, kodiert Raum-ID, schreibt JSON und reicht Zugriffsoptionen weiter. |
| `social:messages:resolveGroupChatUrl`                             | `{ usernames, title?, createdByAccountId?, allowSingleMember?, reuseExisting?, roomId?, source? }` → `{ roomId, url, reused }`.                                                                                                                         |
| `social:messages:sourceBinding`                                   | `bind(input)` / `release(input)`; `input = { roomId, actorAccountId, sourceType, sourceId }`.                                                                                                                                                           |
| `social:messages:resolveRoomMembership`                           | `{ roomId, requesterAccountId }` → `{ authorized, memberAccountIds }`. Aktive Konto-IDs nur an nicht archivierte Mitglieder.                                                                                                                            |
| `social:messages:deleteChatroom`                                  | `{ roomId, actorAccountId }` → Abschluss; löscht bei Berechtigung den Raum und abhängige Datensätze dauerhaft.                                                                                                                                          |
| `social:messages:appendRoomEvent`                                 | `{ roomId, actorId, eventType, subjectAccountId, subjectHandle?, subjectDisplayName?, details? }` → persistiertes Raumereignis.                                                                                                                         |
| `social:messages:authorizeExternalRoom`                           | Phase `authorize` erhält `{ request, roomId, source, operation }`; genau eine passende Berechtigung gestattet den Zugriff.                                                                                                                              |
| `social:messages:resolveExternalAuthors`                          | Phase `resolve` erhält `{ roomId, source, subjects }`; passende Autoren mit `subject`, `displayName`, optional `avatarKey`.                                                                                                                             |
| `messages:formatRoomEvent`                                        | Browserablauf; Anbieter der Phase `format` liefern lokalisierten `data.text` für eigene Ereignistypen.                                                                                                                                                  |
| `messages:compose-room-actions` / `messages:activate-room-action` | Browsererweiterung für beigesteuerte Raumbedienelemente und Aktivierung; `placement: "after-header"` platziert einen Banner unter dem Kopfbereich.                                                                                                      |

Der Browser löst die Fähigkeit über `uiCtx` auf. Serverintegrationen nutzen veröffentlichte Kontextfähigkeiten und Abläufe statt Adapterinternas oder direkten Datenbankzugriffs. Browseranbieter registrieren eigene Aktionen über `ui:scopedActions`; gebundene Funktionen gelten nur während des aktivierten Anbieterlebenszyklus.

## Konfiguration

- `DATA_ENCRYPTION_KEY` ist das dauerhafte Servergeheimnis zum Einhüllen von Raumschlüsseln. Ohne konfiguriertes Geheimnis ist der prozesslokale Ersatz nach einem Neustart nicht wiederherstellbar.
- Social Gateway, Nachrichtenadapter und deklarierte Abhängigkeiten müssen aktiviert sein. Bei Deaktivierung stehen die Fähigkeiten ihres Besitzers nicht zur Verfügung.
- Darstellung und Nachrichtenvorlagen verwenden Kontoeinstellungen. Stile: Standard, Sprechblasen und IRC. Schlüsselbundbereich: Social Messages.
- Offline-Navigation benötigt verifiziertes Konto/Sitzung, vorbereitete Oberflächenressourcen und eine gespeicherte Raumliste. Der Verlauf erfordert verschlüsselten Cache und verfügbaren Schlüssel.

## Verhalten

### Raumlebenszyklus

Direktnachrichten setzen sichtbare, nicht blockierte Profile sowie gegenseitiges Folgen oder eine genehmigte paarbezogene Anfrage voraus (berechtigte Administratoren können diese Prüfung umgehen). Eine Anfrage allein erstellt keinen Raum. Genehmigung erstellt oder ermittelt Direktraum, Schlüssel und Mitglieder; Ablehnung beendet die Anfrage. In archivierte Direkträume kann nicht geschrieben werden. Das verbleibende Mitglied behält beim Austritt des anderen den Verlauf; ein erneutes Gespräch kann einen neuen Direktraum erstellen. Die Beziehungskennzeichen veröffentlicht das Social Gateway über `GET /api/v1/social/users/:handle/relationship`.

Gruppenauflösung normalisiert und entdoppelt Benutzernamen und benötigt zwei aufgelöste Konten (eines bei `allowSingleMember`). Eine vorhandene angegebene `roomId` hat Vorrang vor Wiederverwendung nach exakter Mitgliedschaft; fehlt der angegebene Raum oder ist `reuseExisting: false` gesetzt, entsteht eine Gruppe. Bestehender Titel und Mitgliedschaft werden nicht ersetzt. Neue Gruppen initialisieren Schlüssel und Mitglieder vor der Quellenbindung. Bei Fehlern wird der Teilraum gelöscht; Bereinigungsfehler werden weitergereicht.

Die exklusive Quellenidentität ist `{ sourceType, sourceId }`. Ersteller oder Mitglied kann einen ungebundenen Raum beanspruchen; wiederholte passende Bindung ist idempotent. Bedingte Aktualisierungen entscheiden konkurrierende Bindungen. Andere Quellen erhalten `source_conflict`; Freigabe betrifft nur das passende Paar. Aktivierte Administratoren dürfen Bindungen freigeben. Löschen dürfen Ersteller, allein verbliebenes Mitglied oder aktivierter Administrator.

Mitgliedschaftsänderungen werden zusammen mit passiven `member_joined`- und `member_left`-Ereignissen als `application/vnd.cognis.room-event+json` gespeichert. Anbieter liefern neutrale Ereignismetadaten und verantworten lokalisierte Darstellung. Die Empfängerauswahl beschränkt die gemeinsame Suche auf `category: "user"`, `typeFilter: "user"`. Notify benachrichtigt andere Mitglieder mit Kategorie `messages` und `actionUrl: /messages/<room-id>`; Stummschaltung und Benachrichtigungseinstellungen unterdrücken Zustellung. Eine erneut zugestellte Nachricht erzeugt keine weiteren Benachrichtigungen.

### Zustellung und Offline-Zustand

Der Ablauf `send-message` speichert Chiffretext, IV, optionales Tag und Inhaltstyp. `operationId` ist eine optionale stabile UUID als Nachrichten-ID; identische Wiederholung liefert das vorhandene Ergebnis, ein anderer Absender, Raum oder Inhalt führt zum Konflikt. Verlauf ist absteigend nach Erstellungszeit sortiert. `before` ist exklusiv, das Limit umfasst persistierte Datensätze. Bei eingehender offener Anfrage ist der Verlauf leer.

Der kontogebundene Offlinepuffer unterstützt verschlüsselte Nachrichten in bestehenden Räumen, explizite Reaktionszustände und Lesebestätigungen. Schreibanzeige, Raumerstellung, Mitglieder-/Schlüsselverwaltung und Anrufe benötigen Verbindung. Nachrichtenkörper werden vor dem Puffern verschlüsselt; Klartext, Schlüssel und Anmeldedaten bleiben ausgeschlossen. Vorgemerkte Nachrichten behalten ihre stabile Vorgangs-ID; Lesezeitpunkte sind monoton. Gemeinsame Puffergrenzen gelten komponentenübergreifend; bei Wiederholung werden Berechtigung und Einwilligung geprüft (siehe [Auth](/docs/gateways/auth/technical)). Konto- oder Sitzungswechsel beendet vorbereitete Vorgänge; Online-Änderungen desselben Besitzers warten hinter vorgemerkten Änderungen.

Entwürfe gehören zu Raum und Seitenlebensdauer. Nur die gesendete Revision wird nach Bestätigung oder dauerhafter Einreihung gelöscht; während des Sendens entstandene Änderungen bleiben erhalten, Doppelübermittlung wird blockiert. Ein fehlgeschlagener Folgeabruf kann eine erfolgreiche Änderung nicht als fehlgeschlagen einstufen. Änderungen werden bei Fehlern nicht automatisch wiederholt; aktuelle Fehler und fehlgeschlagene Lesebestätigungen lösen lokalisierte Hinweise aus, überholte Fehler werden ignoriert.

### Verlauf und Darstellung

Der Bereichsclient kennzeichnet Leseantworten mit `x-cognis-read-source`:

| Wert     | Abgleichsberechtigung                                                                                                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `live`   | Neuer Transport; darf Metadaten aktualisieren und Löschungen innerhalb des nachgewiesenen Bereichs feststellen.                                            |
| `shared` | Teilnehmer eines bestehenden Transports; darf einen ungeladenen älteren Abschnitt ergänzen, keine geladenen Zeilen entfernen oder Metadaten überschreiben. |
| `cached` | Gespeicherte oder wiederhergestellte Antwort; dieselben Grenzen wie `shared`. Leerer Cache belegt kein Ende des Serververlaufs.                            |

Neueste Abrufe sind nach Veröffentlichungs-/Anfrageidentität geordnet; ältere Ergebnisse ersetzen keinen neueren Zustand. Explizite Verlaufsseiten werden anhand der Nachrichten-ID zusammengeführt. Nur Serverdaten bestimmen Seitenfüllung und Cursor; volle Seiten beweisen keine Abwesenheit zum ältesten gebundenen Zeitstempel. Live-Lücken werden vor Veröffentlichung aufgefüllt. Bestätigte Reaktionen und Serverabrufe teilen die Ansichtsreihenfolge; neuere Nachrichtenmetadaten bleiben erhalten. Vorgemerkte Projektionen haben eine eigene Reihenfolge. Überholte Antworten können sie nicht wiederherstellen oder bestätigte Zeilen überschreiben. Quellensignaturen erlauben frischen Antworten den Abgleich auch bei identischer Nutzlast. Unveränderte Abrufe erhöhen die Reihenfolge; Abdeckungsbereiche werden relativ zu laufenden Abrufen zusammengefasst und bei Wegfall des Bedarfs entfernt.

Eine Threadansicht ist an Raum, Konto, Schlüssel, Stil und Container gebunden. Abweichende Darstellung liefert `{ obsolete: true }`; Aufrufer für Raumöffnung, Aktionen und Aktualisierung beenden weitere Abrufe, Lesebestätigungen, Schreibanzeigen und Fehlerfeedback. Der DOM-Abgleich bewahrt unveränderte Textknoten, Auswahlrichtung und Offsets auch über benachbarte Nachrichten bei neuen Nachrichten, Reaktionen oder Lesern. Geänderter Text folgt nativer Auswahl. Ältere geladene Seiten bleiben erhalten; beim Scrollen hält die erste sichtbare Zeile ihre Position, am Ende folgt die Ansicht neuen Nachrichten. Bestätigte oder vorgemerkte Reaktionen bleiben bei fehlgeschlagenem Seitenabruf sichtbar.

Der schlüsselbasierte DOM-Abgleich entfernt überholte Geschwister vor dem Verschieben erhaltener Zeilen. Gezielte Patches machen Markup-Snapshots der Vorfahren ungültig; Eine Änderung des Avatar-Schlüssels eines Absenders betrifft nur dessen Avatarbereiche. Avatare in Lesebestätigungen verwenden Leserkonto, Handle, Anzeigenamen und Avatar-Schlüssel als Identität. Bei geänderten oder entfernten Schlüsseln lädt der Profilrenderer nur den betroffenen Avatar erneut; unveränderte Leseravatare und ausgewählte Nachrichtenkörper bleiben erhalten. Außer beim Voranstellen älterer Nachrichten und bei Verfolgung des Listenendes misst die Scrollkorrektur nach dem DOM-Patch den sichtbaren Zeilenversatz und gleicht nur die Differenz aus, einschließlich browserseitiger Verankerung. Threadrenderer und Reaktionsauswahl teilen Reaktionsaggregation und Hover-Markup; normalisierte Emoji-Schlüssel fassen Zähler und Reagierende zusammen, ohne übergebene Reaktionsdatensätze zu verändern.

HTML-ähnlicher Inhalt wird als Text behandelt; unterstütztes Markdown und Zeilenumbrüche bleiben erhalten, lange Zeichenfolgen werden umbrochen, der vollständige Raumtitel bleibt zugänglich. Composer verwaltet kompakte Seitenleiste und Scrollen. Das Routersignal begrenzt Composer, Ansichtsaktualisierungen und Tutorialregistrierung.

## Sicherheit

Nachrichtenkörper verwenden einen serverseitig erzeugten 32-Byte-Raumschlüssel und clientseitiges AES-GCM (12-Byte-IV; hexadezimaler Chiffretext enthält das Authentifizierungstag, sofern nicht separat gespeichert). Die Datenbank speichert Chiffretext und IV direkt; der Raumschlüssel, nicht der Nachrichtenkörper, wird zusätzlich über einen aus `DATA_ENCRYPTION_KEY` und `social:messages:room:<id>` abgeleiteten Schlüssel geschützt. Neutrale Verlaufsereignisse sind JSON-Metadaten statt verschlüsselter Benutzernachrichten.

Es gibt weder Ende-zu-Ende-Verschlüsselung noch Forward Secrecy: Ein Server mit Zugriff auf Einhüllungsgeheimnis und Datenbank kann Inhalte entschlüsseln. Mitgliedschaften, Absender, Zeitstempel und Chiffretextlängen sind serverseitig sichtbar. HTTPS schützt den Transport; persistente Geheimnisverwaltung ist für Wiederherstellung nach Neustart erforderlich.

Reguläre Raumschlüssel werden über `chatroom:<roomId>:key` bereitgestellt. Anforderung ist bis zur Bestätigung des Mitglieds möglich; weitere Anforderungen liefern `409 room_key_already_delivered`. Entsperren/Validieren des Schlüsselbunds steuert die Entschlüsselung; abgebrochenes Entsperren löst keine zweite Speicheraufforderung aus. Erfolgreiches Entsperren aktualisiert Raumvorschau und Verlauf.

Externer Zugriff benötigt Autorisierungsheader, exakt gebundene Quelle und genau eine passende Berechtigung mit nicht leerem `subject`, passendem `sourceType` und `sourceId`; `displayName` ist optional. `operation` ist `read` für Verlauf und temporären Schlüssel sowie `write` zum Senden. Externe Schlüsselübergabe ist `no-store` und nur im Speicher; Raumverwaltung, Mitgliedschaft und Reaktionen/Schreibanzeigen erfordern Kontositzung. Neue externe Nachrichten behalten den genehmigten Namen, ältere Autoren werden über den Autorenablauf aufgelöst. Fehlende oder mehrdeutige Berechtigungen verweigern Zugriff; Deaktivierung entfernt die Autorisierungsschnittstelle.

## Referenz

- [HTTP-Routen](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/index.ts), [Raumrouten](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/room/index.ts), [Anfragen](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/requests/index.ts).
- [Datensatztypen](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/store/types.ts) und [Schema](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/store/schema.ts).
- [Browserclient](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/client.js), [Offlineclient](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/offline-client.js), [Verlaufsabgleich](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/thread/data.js), [DOM-Abgleich](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/thread/dom.js).
- Das Tutorial `messages` gilt für `/messages` und Raumunterpfade angemeldeter Benutzer. Schritte zur kompakten Auswahl und Raumverwaltung erfordern sichtbare Ziele; siehe [Definitionen](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/guides.js) und [Tutorialvertrag](/docs/tutorials).
