# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von Anmelden.

## Schnittstellen

Mit `includeRegistered` liefert `auth:listRegistrationProviders` registrierte SSO-Module für die Richtlinie. Die Kontoerstellung erfordert weiterhin einen aktiven Anbieter.

Die CTX-Abfrage `auth:listAccessRoles` liefert alle Kontorollen. `auth:listRegistrationProviders` nennt aktive Anmeldeadapter mit ID, Name und SSO-Einstufung. Über `auth:registerProvider` eingetragene Anbieter folgen dem Lebenszyklus des Adapters.

### Architektur

Die zentrale Klasse ist `CoreAuthGateway` in `src/gateways/auth/gateway.ts`. Sie hält eine Map registrierter Adapter, eine Menge aktivierter Adapter-IDs und eine Referenz auf den lokalen Adapter (der separat über `setLocalAdapter()` verkabelt wird).

```ts
export class CoreAuthGateway {
  registerAdapter(adapter: AuthProviderAdapter, requires?: string[]): () => boolean;
  setLocalAdapter(adapter: AuthProviderAdapter & { ... }): void;
  async discoverAdapters(authAdaptersRoot: string): Promise<void>;
  async loadPersistedConfigs(): Promise<void>;
  async getEnabledAdapter(id: string): Promise<AuthProviderAdapter | null>;
  async getAdapter(): Promise<AuthProviderAdapter | null>;
  async authenticate(credentials: Record<string, unknown>, providerId?: string): Promise<AuthContext | null>;
  async createLocalAdmin(username: string, password: string): Promise<AuthContext>;
  async getLoginMethods(): Promise<AdapterInfo[]>;
}
```

`getEnabledAdapter(id)` gibt einen bestimmten Adapter per ID nur zurück, wenn er aktuell aktiviert ist. `getAdapter()` (ohne Argument) gibt den ersten aktivierten Adapter zurück. Beide geben `null` zurück, wenn kein geeigneter Adapter gefunden wird.

`registerAdapter()` gibt die Bereinigungsfunktion des Anbieters zurück, die von Modul-Disposern verwendet wird. Ihr Aufruf entfernt genau diese Anbieterregistrierung samt Aktivierungsstatus und Abhängigkeitsmetadaten. Wurde dieselbe ID inzwischen durch einen anderen Anbieter ersetzt, bleibt dieser erhalten. Diese Bereinigung ist erforderlich, da beim Deaktivieren eines Moduls alle von ihm beigetragenen Fähigkeiten entfernt werden müssen.

Bootstrap in `src/gateways/auth/bootstrap.ts` und `src/gateways/auth/bootstrap/`:

1. Instanziiert `DatabaseLocalAccountStore` aus `src/adapters/auth/local/store.ts`.
2. Instanziiert `CoreAuthGateway` mit dem DB-Executor und -Typ.
3. Lädt den lokalen Adapter über `setLocalAdapter()`.
4. Ruft `discoverAdapters(authAdaptersRoot)` auf, um alle anderen Adapter zu laden.
5. Ruft `loadPersistedConfigs()` auf, um den Aktivierungsstatus aus der Datenbank wiederherzustellen.
6. Führt Capability-/Bootstrap-Hooks aus `src/gateways/auth/bootstrap/` aus.
7. Registriert Routen und Capabilities.

Beigetragene Capabilities:

| Capability                       | Typ                                            | Beschreibung                                                                                                       |
| -------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `auth:accountStore`              | `LocalAccountStore`                            | Lokaler Account-Store, der vom lokalen Adapter verwendet wird                                                      |
| `auth:createLocalAdmin`          | `(username, password) => Promise<AuthContext>` | Erstellt einen Admin-Account, wenn er nicht existiert                                                              |
| `auth:getLoginMethods`           | `() => Promise<AdapterInfo[]>`                 | Gibt Metadaten für alle aktivierten Anbieter zurück                                                                |
| `auth:registerProvider`          | `async (provider, requires?) => dispose`       | Registriert einen Modul-Authentifizierungsanbieter und gibt seine Bereinigungsfunktion zurück                      |
| `auth:registerLoginButton`       | `(descriptor) => dispose`                      | Registriert die Darstellung einer markenspezifischen Anmeldeschaltfläche und gibt ihre Bereinigungsfunktion zurück |
| `auth:registerPageScriptOrigins` | `(ownerId, origins) => string[]`               | Ersetzt vertrauenswürdige http(s)-Skriptursprünge für einen Besitzer in Seiten-CSP-Headern                         |

Authentifizierungsanbieter müssen `auth:registerProvider` abwarten, bevor sie `auth:registerLoginButton` aufrufen. Die Registrierung stellt die gespeicherte Konfiguration und den Aktivierungszustand des Adapters vor dem Abschluss wieder her und entspricht damit dateisystembasierten Anbietern wie LDAP. Der Deskriptor erfordert die registrierte `providerId`, ein vollständig lokalisiertes `label` und eine gleichursprüngliche `iconUrl`. Optionale Werte für `backgroundColor`, `borderColor` und `textColor` verwenden sechsstellige Hexadezimalfarben. Die Anmeldeseite zeigt sowohl in kompakten als auch in breiten Ansichten immer das Symbol und die vollständige Beschriftung. Anbieter müssen die zurückgegebene Bereinigungsfunktion aufrufen, wenn ihr Beitrag deaktiviert wird. Nicht gestaltete Methoden ohne Anmeldedaten werden ausgelassen, anstatt als generische Anmeldeschaltflächen dargestellt zu werden.

Browserseitige OAuth-Weiterleitungen können `/sso/<routeNamespace>/<path>` verwenden. Cognis leitet Rückrufe mit Abfrageparametern direkt an den Anbieter weiter und überführt fragmentbasierte Antworten in denselben serverseitigen Rückruf, ohne dass die Ladeanzeige dauerhaft aktiv bleibt. Bei Rückruffehlern wird mit einer lokalisierten Fehlermeldung zur Anmeldung zurückgekehrt.

Ein Anbieter kann `routeNamespace` und `registerRoutes(router)` in seinem Adapter deklarieren. Der Router akzeptiert `GET`- und `POST`-Pfade relativ zu `/api/v1/auth/<routeNamespace>`, sodass OAuth-Rückrufe unter dem Authentifizierungs-Gateway liegen können, ohne dem beitragenden Modul direkten Zugriff auf geschützte Core-Routen zu geben. Namespaces sind auf sichere URL-Segmente beschränkt, Core-Authentifizierungs-Namespaces sind reserviert, doppelte Routen werden abgelehnt und beim Entfernen des Anbieters werden alle beigetragenen Routen entfernt.

Sitzungen externer Anbieter durchlaufen `gateAccountCreation` vor `ensureExternalAccount`. Ein aktivierter öffentlicher Registrierungsadapter erlaubt die Bereitstellung von SSO-Konten unabhängig von der Richtlinie für öffentliche lokale Registrierung. Andernfalls speichert Cognis eine unbekannte authentifizierte Identität hinter einer undurchsichtigen, ablaufenden Vorgangs-ID und gibt `account_creation_required` mit einer `registrationUrl` zurück. Anbieter leiten zu dieser URL weiter. Der Registrierungstoken-Adapter ergänzt die Autorisierung in der standardmäßigen Registrierungshülle und setzt die angehaltene Identität fort, ohne Rückrufdaten des Anbieters offenzulegen.

### API-Routen

| Methode | Pfad                                         | Beschreibung                                             | Authentifizierung |
| ------- | -------------------------------------------- | -------------------------------------------------------- | ----------------- |
| `GET`   | `/api/v1/auth/login-methods`                 | Aktivierte Authentifizierungsanbieter auflisten          | Keine             |
| `POST`  | `/api/v1/auth/register`                      | Neuen lokalen Account selbst registrieren                | Keine             |
| `POST`  | `/api/v1/auth/login`                         | Authentifizieren; gibt Bearer-Token zurück               | Keine             |
| `POST`  | `/api/v1/auth/sso/start`                     | Autorisierungsumleitung eines externen Anbieters starten | Keine             |
| `POST`  | `/api/v1/auth/verify`                        | Passwort des aktuellen Benutzers verifizieren            | Benutzer          |
| `GET`   | `/api/v1/gateways/auth/adapters`             | Alle registrierten Auth-Adapter auflisten                | Admin             |
| `GET`   | `/api/v1/gateways/auth/adapters/:id/config`  | Konfig-Schema für einen Adapter abrufen                  | Admin             |
| `PUT`   | `/api/v1/gateways/auth/adapters/:id/config`  | Konfig für einen Adapter aktualisieren                   | Admin             |
| `POST`  | `/api/v1/gateways/auth/adapters/:id/test`    | Adapterkonfiguration testen                              | Admin             |
| `POST`  | `/api/v1/gateways/auth/adapters/:id/enable`  | Adapter aktivieren                                       | Admin             |
| `POST`  | `/api/v1/gateways/auth/adapters/:id/disable` | Adapter deaktivieren                                     | Admin             |

Fehler bei Adaptertests können ein Objekt `error.fieldErrors` enthalten, das beliebig viele Konfigurationsfeld-IDs sicheren Diagnosemeldungen zuordnet.

Adapterlisten und Konfigurationsverträge enthalten `stringsBaseUrl`, wenn ein Adapter lokalisierte Administrationsressourcen besitzt.

Der Vertrag `auth:checkRegistrationUsername` in Version 1 prüft einen vorgeschlagenen lokalen Benutzernamen. Er gibt einen Prüfcode oder bei einem verfügbaren Namen `null` zurück.

## Konfiguration

Anbieterschemas konfigurieren externe Verbindungen. COGNIS_ACCESS_TOKEN_TTL_SECONDS steuert Tokenlaufzeit; Kontoprüfung und TFA bleiben registrierte Auswahlmöglichkeiten.

## Verhalten

Der Administrationsclient `auth:adapterClient.isConfigured({ adapterId, signal })` meldet den vom Anmeldeanbieter geprüften Konfigurationsstatus.

### Überblick

Das Authentifizierungs-Gateway ist der zentrale Eingangspunkt für alle Anmelde- und Identitätsoperationen in Cognis. Es entkoppelt den Rest der Plattform von einem bestimmten Authentifizierungsanbieter, indem es sich zwischen Route-Handler und die konkreten Auth-Adapter stellt. Der Wechsel des Authentifizierungsanbieters — von lokalen Passwörtern zu LDAP oder SAML — erfordert nur das Aktivieren des neuen Adapters über die Admin-API; kein Route-Handler oder Core-Service muss geändert werden.

Das Gateway entdeckt Adapter durch Scannen von `src/adapters/auth/` beim Bootstrap. Jedes Adapterverzeichnis muss eine `createAdapter()`-Funktion exportieren. Der lokale Adapter wird immer zuerst geladen und besonders behandelt, da er die `user:*`-CLI-Befehle und den ersten Admin-Account-Erstellungsfluss unterstützt. Alle anderen Adapter werden aus ihren Verzeichnissen geladen und können zur Laufzeit durch einen Admin ohne Serverneustart aktiviert oder deaktiviert werden.

### Verantwortlichkeiten

- Alle Auth-Adapter aus `src/adapters/auth/` beim Bootstrap entdecken und registrieren.
- Adapter-Aktivierungsstatus in `auth_adapter_configs` verwalten und persistieren.
- Anmeldedaten durch Delegierung an den aktivierten Adapter für den angeforderten Anbieter verifizieren.
- Zugriffstoken nach erfolgreicher Authentifizierung über `issueAccessToken` ausstellen.
- Den dokumentierten Capability-Satz beitragen: `auth:accountStore`, `auth:createLocalAdmin`, `auth:getLoginMethods`, `auth:registerProvider`, `auth:registerLoginButton`, `auth:registerPageScriptOrigins`, `auth:issueAccessToken`, `auth:getAuthClaims`, `auth:requireAuth`, `auth:requireRoleAccess`, `auth:revokeAccessTokensForSubject`, `auth:revokeSetupPendingAccessTokens` und `auth:routeContext`.
- Alle Auth-API-Routen und Adapter-Admin-Routen registrieren.

Nicht verantwortlich für: Benutzerprofile speichern (das ist das Profil-Gateway), Session-Management über die Token-Ausstellung hinaus, oder nicht-auth-bezogene Geschäftslogik.

### Lebenszyklus von Laufzeitanbietern

Laufzeitanbieter müssen wie LDAP das Authentication-Gateway als Autorität für Konfiguration und Aktivierungszustand verwenden. Der Anbieter stellt eine stabile `id`, `getConfigSchema()`, `configure(config)` und `isConfigured()` bereit; die Administration liest und schreibt `/api/v1/gateways/auth/adapters/<id>/config` und schaltet über `/enable` oder `/disable`. Das Modul darf keinen zweiten Aktivierungsstatus verwalten und die Modulaktivierung nicht mit der Adapteraktivierung gleichsetzen.

Beim Bootstrap muss `auth:registerProvider(provider, requires)` abgewartet werden, bevor Routen oder Anmeldedarstellung registriert werden. Das Promise wird erst aufgelöst, nachdem Cognis die gespeicherte Konfiguration und den Aktivierungszustand des Adapters wiederhergestellt hat. Anschließend wird die markenspezifische Schaltfläche registriert; beide Bereinigungsfunktionen werden aufbewahrt, und beim Abbau wird die Schaltfläche vor dem Anbieter entfernt. Ein Anbieter ohne gespeicherten aktivierten Zustand startet deaktiviert und muss die Einrichtung über den Gateway-eigenen Adapterkonfigurationsablauf abschließen.

### Browser-Schlüsselbundstart

Das Authentifizierungs-Gateway lädt seinen erforderlichen Schlüsselbundadapter, bevor es die Browser-Sitzungs-Flow-Hooks registriert. Dadurch kann jeder direkte Seitenaufruf und jede Aktualisierung den nicht exportierbaren Sitzungsschlüssel des aktuellen Tabs automatisch wiederherstellen. Ist die Wiederherstellung nicht verfügbar, öffnet die erste Auflösung geschützter Inhalte den kontextbezogenen Entsperrdialog.

### Weitergabe von Freigabefehlern

Browser-Sitzungsergebnisse bewahren einen neutralen Fehlergrund der alternativen Authentifizierung, damit eine öffentliche Ressourcenseite eine fehlende Ressource von anderen Nicht-verfügbar-Zuständen unterscheiden kann, ohne Authentifizierungs-Interna zu importieren.

Änderungen an Authentifizierungsquellen führen nach der Speicherung den Ablauf `reconcile-auth-sources` aus. Adapter-Hooks nutzen dessen Stufe `reconcile-accounts`, um Sitzungen zu widerrufen und quelleneigene Identitäten ohne anbieterspezifische Routenverzweigungen abzugleichen.

### Grenzen der Browsersitzung

Die Ungültigmachung der Passwortbestätigung wird nur für eine authentifizierte vollständige Kontositzung ausgeführt. Anonyme Seiten und Share-Gastseiten können den Schlüsselbund sperren oder ersetzen, ohne eine nur für Konten bestimmte Anfrage `DELETE /api/v1/auth/verify` zu senden.

Für den Zugriff auf HTML-Seiten liefert `getCookieSession` aus einem gültigen Sitzungscookie die Felder `sub`, `role`, `providerId` und `setupPending`. Bei einem fehlenden Cookie oder einem ungültigen Token liefert die Funktion `null`. Die Seitenidentität enthält kein `ttlSeconds`. Für eine individuelle Sitzungsdauer sendet der Client mit `PUT /api/v1/auth/login-session-timeout` den Wert `timeoutMinutes` als JSON-Ganzzahl. Der erlaubte Bereich reicht von 1 bis zum konfigurierten Maximum. Bei einem Maximum von 0 sind individuelle Sitzungsdauern deaktiviert.

Die Zeitlimit-Route kennzeichnet dadurch widerrufene Sitzungen mit `session_timeout_changed`. Cookie-Weiterleitungen und Identitätsprüfungen verwenden diesen Grund für die Fehlermeldung bei der Anmeldung. Längere Zeiten gelten ab der nächsten Anmeldung. Beim Neuladen bleibt eine kürzere persönliche Einstellung erhalten.

### Externe Profilanbieter

Der für die Kontobereitstellung verwendete Datensatz `AuthenticatedSession` erfordert die Zeichenketten `accountId` und `provider`. Er kann außerdem `externalUserId`, `email`, `emails`, `displayName`, `handle`, `username`, `accountNamespace`, `role` und `registrationToken` enthalten.

SSO-Module können `auth:registerExternalProfileProvider` über CTX registrieren. Der Resolver erhält Anbieter-ID, Cognis-Konto-ID, externe Benutzer-ID und authentifizierte Anbietersitzung und kann einen durchsuchbaren Benutzernamen, Anzeigename, Biografie, Ort, Website sowie Avatar- und Bannerdaten zurückgeben. Cognis verwendet außerdem einen in der Anbietersitzung gelieferten `handle` oder `username` als anfänglichen Profilnamen, statt eine undurchsichtige externe Konto-ID als Benutzernamen anzuzeigen. Der Profiladapter speichert diese Daten bei der ersten Erstellung des externen Kontos über seine eigenen Speicherfunktionen. Ein gültiger `profileVisibility`-Wert (`hidden`, `private`, `friends` oder `community`) wird als Sichtbarkeit des neuen Profils gespeichert.

### Synchronisierung externer Profile

Eine externe Authentifizierungsintegration kann die CTX-Abfrage `auth:syncExternalProfile` bereitstellen. Sie akzeptiert `{ providerId }` für das authentifizierte Konto, aktualisiert das anbieterseitige Profil über `auth:resolveExternalProfile` und wird erst abgeschlossen, nachdem Cognis Benutzername, Anzeigefelder, Avatar-Daten und Banner-Daten über die Profil- und Dateifunktionen gespeichert hat. Bild-URLs des Anbieters sind nur Eingaben für die Integration; die Abfrage muss Mediendaten zurückgeben, damit Browseroberflächen stets Cognis-eigene Dateien darstellen. Im Browser ruft eine Integration `auth:registerExternalProfileSynchronizer` mit ihrer Anbieter-ID und Synchronisierungsfunktion auf. Das Authentifizierungsregister zeigt die Aktion nur für den aktuellen Anbieter an, sodass keine andere installierte Integration das falsche Kontoprofil verarbeiten oder überschreiben kann.

### Gelöschte externe Identitäten

Beim Löschen eines extern authentifizierten Kontos wird vor dem Entfernen der kontoeigenen Daten ein nicht umkehrbarer Fingerabdruck seiner Anbieteridentität gespeichert. Eine spätere erfolgreiche Anbieterauthentifizierung entfernt diesen Löschvermerk transaktional während der Neuerstellung des Kontos und entspricht damit dem Verhalten verzeichnisgestützter Authentifizierung. Fehlgeschlagene Authentifizierung kann den Vermerk nicht entfernen, und der Fingerabdruck wird Browser-Clients nicht offengelegt.

### Anbieterbezogene Kontonamen

Neue externe Konten verwenden den Anbieter-Namensraum sowohl im lokalen Kontoschlüssel als auch im Profilnamen. Eine Anbietersitzung für den Namen `firehawksystems` mit `accountNamespace` auf `x` wird daher zu `x:firehawksystems`; ein lokales Konto `firehawksystems` und Identitäten wie `line:firehawksystems` bleiben getrennt. Bestehende Zuordnungen aus `(provider, external_user_id)` bleiben bei späteren Anmeldungen maßgeblich, auch wenn sich ein Anbietername ändert.

### Medienrichtlinie im Browser

Authentifizierte Seiten erlauben Medien aus gleichursprünglichen Routen und browsererzeugten `blob:`-URLs. Vertrauenswürdige UI-Clients können dadurch authentifizierte Audioantworten wiedergeben, ohne beliebige externe Medienquellen zuzulassen.

### Modul-Lebenszyklus

`auth:registerKeyringDataOwner(ownerId, purge)` ist eine öffentliche Serverfähigkeit. Doppelte Eigentümer-IDs werden abgelehnt; zurückgegeben wird ein identitätsgeprüfter Disposer. Module verwenden `module:<id>` und registrieren die Bereinigung mit `ctx.registerDisposer`; purge erhält die normalisierte Konto-ID. Nur Keyring-abhängigen Zustand bereinigen, Kontenidentität und fremde gemeinsame Ressourcen erhalten.

Version 1 von `auth:deprovisionOutcome` stellt Servermodulen `read(input, stageResults)` und `deletedAccount(input, stageResults)` bereit. Ein Bereinigungshook übergibt die ursprüngliche Eingabe und die Stufenergebnisse des Ablaufs. Er erhält eine Konto-ID erst, nachdem Auth die Löschung gespeichert hat. Eine Ablehnung, eine andere Aktion oder Ergebnisse einer anderen Komponente autorisieren keine Löschbereinigung.

### Sitzungseinrichtung

Jede authentifizierte Sitzung prüft `/api/v1/auth/setup-status`, auch nach SSO. Auth besitzt `auth:getSetupIntegrations(accountId, role)` und wertet den registrierten Prüfmodus aus. Der Anbieter liefert Skripte desselben Ursprungs mit `enforceSetup({ accountId })`. Einrichtung endet vor Navigation oder Offline-Nutzung; fehlende Verfügbarkeit hebt die Richtlinie nicht auf. Die Wiederherstellung durch den Gründeradministrator bleibt ausgenommen.

### Ladeanzeige bei Anmeldung

Anfragen für Zugangsdaten, TFA-Codes und SSO-Autorisierung zeigen das gemeinsame Laderad und blenden es vor interaktiver Einrichtung aus. Doppelte Anmeldungen werden während einer laufenden Anfrage ignoriert. Öffentliche Offline-Caches werden nach der Anmeldung im Hintergrund bereinigt und aktualisiert. Der letzte Anmeldezeitpunkt wird auch für SSO bei deaktiviertem lokalem Authentifizierungsadapter erfasst.

### Kontodatenschutz und Schlüsselbund-Isolation

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/gateways/auth/technical).

### Anmeldung und Übertragung

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/features/technical).

### Sitzungs- und Modulgrenzen

Auth veröffentlicht `session:isOfflineValid` als synchrone, netzwerkfreie Instanz für bestätigten Offline-Zugriff. Geprüft werden abgeschlossene Einrichtung, aktuelles Konto und Token sowie der Sitzungsablauf. Warteschlangen verwenden diesen Vertrag statt eigener Auswertung des Auth-Speichers. Die Kontoeinrichtung überspringt alternative Gastsitzungen. Der Server-Endpunkt setup-status verwendet Shares Klassifizierungsfähigkeit vor TFA- oder E-Mail-Integrationen. Für normale lokale und SSO-Konten bleibt die vorgeschriebene Einrichtung verbindlich.

Ist die Identitätsprüfung während einer Anfrage nicht verfügbar, verwendet die Offline-Autorisierung die zuvor bestätigte Sitzung für dasselbe Konto und Token. Eine ausdrückliche Ablehnung (HTTP 401 oder 403) macht die Sitzung ungültig.

### Kontogebundene Warteschlangen

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/ui/technical).

### Begrenzte SSO-Registrierungsversuche

Einladungspflichtige SSO-Identitäten werden vor dem Anlegen von Konto, Profil oder E-Mail zurückgehalten. Abgebrochene oder abgelaufene Versuche können nicht fortgesetzt werden; Registrierung und Zwei-Faktor-Anmeldung laufen exakt zur Frist ab. Der aktivierte öffentliche Registrierungsadapter erlaubt weiterhin SSO-Kontoerstellung unabhängig von öffentlicher nativer Registrierung. Bestehende Konten werden nicht anhand von Anbieter oder Alter gelöscht.

### Registrierte Kontoprüfungen

`auth:userValidationModes.register` erhält Kennung, übersetzte Beschriftung, optionale Ressourcenbasis, erforderliche Registrierungsfelder, Verfügbarkeitsfunktion, Prüffunktion und optionale Einrichtung. Registrierung ist nur beim Bootstrap möglich und an den Lebenszyklus des Besitzers gebunden. Auth prüft die gewählte Funktion durch `auth:evaluateUserValidation` (`resolvePolicy`, `validateAccount`, `verifyResult`), ohne Methodenkennungen fest einzubauen. Fehlende oder nicht verfügbare konfigurierte Richtlinien verweigern den Zugriff. Die Wiederherstellung durch den Gründeradministrator bleibt ausgenommen. Administration zeigt registrierte Metadaten; eine gespeicherte nicht verfügbare Auswahl bleibt erhalten.

Die Vertragsregistrierung von Adaptern folgt dem [gemeinsamen Gateway-Bootstrap-Vertrag](/docs/gateways).

### Laden von Schriftarten

Links im Anmeldefußbereich bilden zugängliche Zeilen; Anbieterbeschriftungen bleiben auf schmalen Bildschirmen lesbar.

### Abgesicherter Sitzungsstart

Die Auth-eigene Fähigkeit `auth:login` der Version 1 führt `auth:prepareLogin` (`authenticate`, `assessSession`, `authorizeSession`) aus und ruft dann `auth:completeSession` auf. Der primäre Ablauf `login` liefert Vorbereitungsdaten mit `authenticated`, niemals ein gewöhnliches Token; erforderliche Kontometadaten werden weiterhin angelegt. Für abgeschlossene Anmeldungen muss die Fähigkeit statt eines rohen Ablaufs aufgerufen werden. Produktionsroute und registrierte Ablaufprüfungen verwenden diese Grenze; TFA-Prüfung und Einrichtung rufen die Abschlussfähigkeit auf. Bestehende primäre Erweiterungen enden vor Prüfung und Abschluss.

`auth:completeSession` ist eine vertrauenswürdige Server-Fähigkeit der Version 1. Die nur lesenden Stufen von `auth:prepareSession` (`validateAccount`, `validateLifecycle`, `authorizeSession`) prüfen Kontofreigabe und optionalen Profilstatus. Beide Vorbereitungsabläufe beachten zurückgegebene und in Daten gespeicherte Ablehnungen sowie Ausnahmen vor der Aktivierung. Nach allen Erweiterungen aktiviert Auth das Profil und stellt je Konto serialisiert die Sitzung aus; danach gibt es keinen Richtlinien-Hook. Fehler eines vorhandenen Profildienstes ergeben `session_unavailable`; fehlende Profile bleiben erlaubt. Letzte Anmeldung und Token folgen erst nach erfolgreicher Prüfung. Die Sicherheit stammt aus besitzereigenen Versuchen und Faktorprüfungen, niemals aus Abschlussfeldern der Anfrage. Lebenszyklusprüfungen sperren veraltete Arbeit. Fehlgeschlagene Abschlüsse widerrufen nur ihre eigenen gewöhnlichen Tokens. Speicheroperationen über Komponentengrenzen sind nicht atomar: Eine Aktivierung kann nach erfolgreicher Prüfung bestehen bleiben, wenn ein abschließender Schreibvorgang erst speichert und dann fehlschlägt oder ein späterer Abschlussschritt scheitert. Fremde Profiländerungen werden nicht zurückgesetzt. Ausstehende, ungültige oder abgebrochene Faktoren aktivieren keine Profile und hinterlassen keine gewöhnlichen Tokens.

TFA stellt `tfa:assessSession` als Fähigkeit der Version 1 mit eigenem gestuftem Ablauf bereit. Ein bekannter aktiver TFA-Gateway ohne funktionierende Prüfung sperrt die Anmeldung. Bewusst nicht vorhandene oder administrativ deaktivierte TFA bleibt optional. Gespeicherte aktive Einrichtung bleibt bei Anbieterausfällen erforderlich; Wiederherstellungscodes bleiben verfügbar. Eine gespeicherte administrative Deaktivierung hebt diese Pflicht ausdrücklich auf. Fehler in optionalen Herausgebermetadaten entfernen keinen ansonsten gültigen Anbieter.

Faktorprüfung und Einrichtungsabschluss verwenden beide den Auth-eigenen Sitzungsabschluss. `auth:consumePendingLoginAttempt` verbraucht einen nicht abgelaufenen, primär authentifizierten Versuch nach erfolgreicher Faktorprüfung atomar. Gleichzeitige oder wiederholte Abschlüsse können ihn nicht erneut verwenden. Auch die Einrichtungsprüfung verhindert einen gleichzeitigen Abschluss derselben Einrichtung. Bei einem fehlgeschlagenen Abschluss werden weder gewöhnliches Token noch Cookie geliefert; nach Behebung erneut anmelden. Beim Bereinigen des Besitzers werden Prüf- und Abschlussabläufe sowie ausstehende Anmeldeversuche entfernt; veraltete laufende Arbeit wird sicher abgelehnt. Bedienelemente und Ablauf der bestehenden Tutorials bleiben gleich; nicht verfügbare Sitzungen zeigen übersetzte Fehlermeldungen.

### Eingeschränkte Zugangstoken

Das gespeicherte Tokenformat 2 verlangt explizite Sicherheitsfelder und verwirft nicht unterstützte Formate sowie ungültige oder mehrdeutige Datensätze. Abgewiesene Sitzungen erfordern eine erneute Anmeldung; Formate werden nicht automatisch umgewandelt. Gültige normale, eingeschränkte und widerrufene Zugangstoken behalten ihre Berechtigungen nach einem Neustart. Speicherfehler werden gemeldet statt als erfolgreiche Schreibvorgänge bestätigt.

Die Capability auth:revokeSetupPendingAccessTokens akzeptiert keine Argumente und widerruft alle ausstehenden Sitzungen aller Konten.

### Geltungsbereich der Anmeldung

Kontoaktionen erfordern bestätigte Kontositzungen. Aktionen für freigegebene Ressourcen prüfen Gastanmeldungen ausdrücklich und kontrollieren die aktuelle Freigabe vor den Ressourcenberechtigungen. Kontonamen bestimmen niemals den Anmeldetyp. Widerrufener oder abgelaufener Zugriff wird abgelehnt.

### Registrierung abschließen

Öffentliche Registrierung und Einladungseinlösung geben einen auf 30 Minuten begrenzten Onboarding-Nachweis zurück, keine Sitzung. Er erlaubt weder gewöhnliche Konto-APIs noch Browseridentität, Sitzungsverlängerung oder Faktorbestätigung. Danach ist eine normale Anmeldung mit unveränderter abschließender TFA-Prüfung erforderlich.

Auth besitzt den Vertrag auth:onboarding in Version 1. registerOperation({id, available?, execute}) erfasst den aktuellen Bootstrap-Bereich des aufrufenden Anbieters; die ID muss diesem Besitzer gehören. Doppelte Registrierung schlägt fehl. Entfernung, fehlgeschlagener Bootstrap und erneute Aktivierung machen laufende Arbeit ungültig. listOperations() liefert registrierte IDs einschließlich vorübergehend nicht verfügbarer Handler; diese Metadaten gewähren keine Berechtigung. issue(accountId) prüft die Existenz des Kontos. Ein Konto mit ausstehender Validierung muss nicht aktiviert sein.

Validierungsanbieter können mit `registrationCleanupDelayMs` eine Frist für unbestätigte öffentlich registrierte Konten setzen. Auth prüft die gewählte Richtlinie vor jedem Löschversuch erneut und wiederholt vorübergehend fehlgeschlagene Versuche, auch bei Speicherfehlern beim Widerruf. Bei einem Richtlinienwechsel oder einem bestätigten beziehungsweise bereits entfernten Konto endet die Bereinigung. Registration ermittelt den öffentlichen Browser-Client über `auth:registrationClient`.

POST /api/v1/auth/onboarding/operations nimmt {operation, input} entgegen. Auth prüft Zweck, Ablauf, Konto und Besitzerlebensdauer, und führt `auth:dispatchOnboarding` mit den Stufen `authorizeOperation` und `executeOperation` aus. Der registrierte Handler läuft in der zweiten Stufe. Ausführungsberechtigung und Rückgabewert bleiben beim jeweiligen Capability-Aufruf. Der Handler erhält {accountId, assertCurrent} und muss assertCurrent nach asynchroner Arbeit unmittelbar vor jeder Wirkung abwarten. Übermittelte Konto-IDs, gewöhnliche Eigentümerrechte und Gastidentitäten dürfen nicht verwendet werden. Bekannte Anbieterfehler dürfen genau {status, code} mit Status 400, 409, 422, 429 oder 503 und einem kurzen Code aus Kleinbuchstaben und Unterstrichen liefern. Unerwartete Fehler geben onboarding_operation_failed ohne interne Details zurück.

POST /api/v1/auth/onboarding/complete widerruft den Nachweis beim Abschluss oder Abbruch, ohne Sitzungsaustausch. Erfolgreiche normale Anmeldung und Löschung unbestätigter Konten widerrufen nur deren Onboarding-Nachweise. Unterbrochene Anfragen bleiben zeitlich begrenzt. Speicherformat 2 prüft den Onboarding-Zweck, Benutzerrolle, lokalen Anbieter, nicht ausstehende Einrichtung und höchstens 30 Minuten Gültigkeit ausdrücklich.

Tokendatei, Anbieterdatenbank und Zustellung bilden keine gemeinsame Transaktion. Bereits ausgeführte Wirkungen können nach späteren Fehlern bestehen bleiben. Browserbereinigung beim Schließen oder bei Netzfehlern ist nur ein bestmöglicher Versuch, keine Zustellgarantie.

Der Widerruf wirkt sofort in diesem Prozess; ein fehlgeschlagener Dateischreibvorgang kann jedoch die vorherige Berechtigung auf dem Datenträger bis zum erfolgreichen erneuten Versuch belassen. Der Abschluss ist für einen aufbewahrten widerrufenen Onboarding-Nachweis idempotent und wiederholt dessen Speicherung. Kontolesen, asynchrone Verfügbarkeit und Anbieterwirkungen sind nicht speicherübergreifend atomar. Die Ausstellung ist eine vertrauenswürdige Serverschnittstelle, kein öffentlicher Endpunkt zur Ausstellung für übermittelte Konto-IDs.

### Ausstehende Anmeldung

Eine Antwort mit `loginIntegrationId` und `loginUrl: "/login"` benennt den registrierten Prüfanbieter für eine unvollständige Anmeldung. Auth liefert `loginUrl: "/login"` nur, wenn ein gültiger Versuch an das passende Konto und den passenden Anbieter gebunden ist. Eine SSO-Integration benötigt diese ausdrückliche Markierung, um die Anmeldung unter `/login` fortzusetzen. Auth stellt die Sitzung erst nach der Faktorprüfung aus und reaktiviert erst dann das Profil.

| Endpunkt                            | Vertrag                                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/auth/login-attempt`    | Liefert `200` mit `{data: null}` oder einem Dialogdatensatz mit `loginIntegrationId`, `loginAttemptId`, Methodenbeschreibungen und `loginUrl`.                |
| `DELETE /api/v1/auth/login-attempt` | Akzeptiert ausschließlich JSON `{loginAttemptId}`. Beendet den exakt zum Cookie passenden Versuch und liefert `204`. Ungültige Anfragekörper führen zu `400`. |

Beide Routen setzen `Cache-Control: no-store` und führen den Auth-Ablauf `auth:loginContinuation` mit `validateRequest` und `applyContinuation` aus. Der Anmeldeversuch liegt fünf Minuten im Serverspeicher. Das Cookie `cognis_login_attempt` ist HttpOnly, SameSite=Lax und auf `/api/v1/auth` beschränkt. Auth wendet seine Richtlinie für das Attribut Secure an. Lesezugriffe lassen Ablaufzeit und Zustellstatus unverändert. Der Prüfanbieter aktualisiert den Dialogdatensatz über `auth:updateLoginPresentation`. Beim Neuladen stehen der vorhandene Dialog und die Wartefrist für erneute Zustellung zur Verfügung.

Bis zu zehn Minuten Wartezeit auf die Zustellung zählen nicht zur fünfminütigen Anmeldefrist. TFA ruft `auth:creditLoginDeliveryWait` Version 2 zu Beginn einer aktiven Abfrage auf und beendet die Wartezeit bei deren Rückkehr. Auth berücksichtigt die Wartezeit vor der Ablaufprüfung. Überlappende Zeiten zählen einmal. Abgelaufene und verbrauchte Versuche bleiben ungültig. Bei einer Zeitgutschrift erneuert Auth nur das passende Cookie für die verbleibende Dauer des Anmeldeversuchs.

Eine ausstehende Anmeldung ersetzt den Versuch aus dem eingehenden Cookie. Unabhängige Anfragen ohne ein solches Cookie erzeugen separate Versuche. Das gespeicherte Browser-Cookie bestimmt die Fortsetzung. GET und DELETE verändern das Cookie nicht. Ablauf, atomarer Verbrauch, passender Abbruch, Abmeldung, erfolgreiche Anmeldung nur mit dem ersten Faktor und Auth-Bereinigung machen den jeweiligen Versuch ungültig.

Die eingebundene Anmeldeseite verwaltet `auth:loginContinuation:resume` (`retrieve`, `apply`) und `auth:loginContinuation:cancel` (`cancel`, `navigate`). Die Passwortwiederherstellung verwirft laufende Arbeit am Dialog. Beim Entfernen der Ansicht oder bei fehlgeschlagener Initialisierung werden die Abläufe freigegeben. Browsercode verwendet Versuchs-IDs nur im Arbeitsspeicher und in Anfragekörpern. Der abfragbare Wurzelbereich der Integration ist auf das aktive Formular und den aktuellen Versuch beschränkt. Die Anmeldehilfe für Gäste erläutert die sichtbaren Bedienelemente für Zugangsdaten, Passwortwiederherstellung und Prüfung sowie „Erneut versuchen“ und „Abbrechen“. Die Anmeldeseite löst die Integrations-ID über den CTX-Katalog der Anmeldeoberfläche auf und ruft `createLoginAssuranceClient` des registrierten Moduls auf. Die Integration stellt die Prüfelemente bereit und übermittelt deren Werte. Wenn ein Bestätigungsversuch abgelaufen ist, stellt „Erneut versuchen“ die Eingabefelder und die eingerichteten SSO-Schaltflächen wieder her.

Auth veröffentlicht `auth:updateLoginPresentation` beim Start, zieht die Funktion bei einem fehlgeschlagenen Start oder bei Deaktivierung zurück und veröffentlicht sie bei Reaktivierung erneut. Bei der Rückkehr zur normalen Anmeldung werden die vorherigen Prüffelder entfernt, damit die Anmeldedaten gesendet werden können.

Sie prüft die Einwilligung einmal und übergibt den aufgelösten Inhalt an die Seite.

Anmeldeseite und TFA-Integrationsclients verwenden verbundene UI-Lebenszyklen. Das Ersetzen der Seite, des Formulars oder des Versuchs sowie erfolgreiches Abbrechen bereinigen den vorherigen Client sofort. Bei fehlgeschlagenem oder noch laufendem Abbruch bleibt der aktuelle Client aktiv. Auth übergibt dessen Lebenszyklus als `signal` an die TFA-Fabrik; weder die serverseitige Ablaufzeit noch eine bereits abgeschickte Anfrage werden dadurch geändert.

### Zeitlich begrenzte Challenge-Zustellung

`auth:getPendingLoginLifetime` Version 1 liest ausschließlich `{ id, accountId, expiresAt, signal }` eines vorhandenen, primär authentifizierten Versuchs. Der Aufruf erstellt oder verlängert keine Berechtigung. Auth legt den Versuch vor der automatischen Faktorvorbereitung an, ohne Sitzung oder Profilaktivierung. Die unveränderliche Fünf-Minuten-Frist begrenzt die Zustellung. Verbrauch, Abbruch, Ablauf, Ersetzung der Fortsetzung, Logout und Bereinigung beenden Challenge-Ressourcen. Cookie-gebundene Fortsetzung, Schutz vor veralteten Versuchen und Fortsetzen ohne Neuversand bleiben erhalten. Erfolgreiche Faktorprüfung beendet die Challenge, nicht den getrennten abschließenden Sitzungsabschluss. Ohne diesen Vertrag verweigert TFA den Vorgang.

### Passwortformular-Texte

Sicherheit verwendet die gemeinsamen XML-Schlüssel `ui.reuse.password_requirements` und `ui.reuse.passwords_match`. Der registrierte Einstellungsbereich lädt Auth- und Host-Kataloge, ohne aktivierte Registrierung vorauszusetzen. Passwortrichtlinie, Bestätigungsprüfung und Anbieterbeschränkungen bleiben unverändert. Stellen Sie Auth 2.2.13 mit den passenden Host-UI-Katalogen bereit.

### Passwortformular-Texte

Die Anleitung zur Kontosicherheit erklärt das Öffnen der unterstützten Passwortänderung, das Erfüllen der angezeigten Richtlinie, die Bestätigung desselben neuen Passworts sowie Speichern und Abbrechen. Erfolgreiches Speichern meldet das Konto ab; beim Abbrechen kann das Verwerfen der Eingaben bestätigt werden. Die beiden vorhandenen Ziele und die Abschlusskennung bleiben unverändert.

### Identität und Berechtigungen

Die verifizierten Auth-Ansprüche des Akteurs bleiben maßgeblich; die Richtlinie lädt seine Rolle weder erneut noch erhöht sie diese. Ein gewöhnliches Konto darf nur sich selbst bearbeiten, sofern Selbstverwaltung erlaubt ist. Administratoren dürfen andere Benutzer-, Lehrer- und Moderatorenkonten verwalten. Nur ein Eigentümer darf ein anderes Administrator- oder Eigentümerkonto verwalten. Ein Gründer mit gespeicherter Administrator- oder Eigentümerrolle gilt als Eigentümer; das Gründermerkmal allein erhöht keine andere Rolle. Die Benutzerverwaltung behält ihre zusätzlichen aktionsbezogenen Gründer-, Rollen- und Löschbeschränkungen.

Zielkennungen sind nichtleere, unveränderte Werte ohne Leerraum, Steuerzeichen oder Pfadtrenner. Kontenübergreifende Anfragen lesen `auth:accountStore.getInfo(accountId)` und verlangen die passende `accountId`, eine bekannte Rolle sowie einen booleschen Wert `isFounder`. Fehlende Konten ergeben `404 not_found`; ungültige Metadaten, Lesefehler oder nicht verfügbare Anbieter ergeben `503 account_policy_unavailable`. Es gibt weder eine Ersatzrolle noch zwischengespeicherte Zielberechtigungen. Ungültige Anfragen ergeben `400 bad_request`; Zugriffsablehnungen verwenden `403 forbidden`, `protected_self_account` oder `protected_admin_account`.

### Stufen und Lebensdauer

Auth registriert `auth:authorizeAccountTarget` mit den Stufen `validateRequest`, `readAccount` und `authorizeTarget` innerhalb seiner Bootstrap-Lebensdauer. Die Eingabe wird kopiert und eingefroren. Privater Vorgangszustand bindet jede Stufe an einen Aufruf; direkte Flow-Ausführung, wiederverwendete Eingaben und Änderungen öffentlicher Flow-Daten können keine Berechtigung erteilen. Erlaubte fremde Ziele werden nach den erweiterbaren Stufen erneut gelesen, damit ein verzögerter Hook keine frühere niedrigere Rolle oder ein gelöschtes Ziel beibehält.

Vertragsentfernung, fehlgeschlagener Bootstrap, Deaktivierung/Reaktivierung oder Austausch des Kontospeichers machen laufende Vorgänge und zuvor zurückgegebene Lebensdauerprüfungen ungültig. Verbraucher prüfen vor Folgeaktionen zusätzlich ihre Routenlebensdauer, den aktuellen verifizierten Akteur und die genaue Vertragsregistrierung. Unabhängige Anfragen teilen weder Metadaten-Promises noch gespeicherte Entscheidungen.

Dies ist eine zeitpunktbezogene Berechtigungsprüfung, keine Transaktion über Kontometadaten und den Speicher einer anderen Komponente. Änderungen nach dem letzten Lesen werden nicht gesperrt; `isCurrent()` prüft die Lebensdauer und liest keine Kontorollen erneut. Entscheidungen sind sofort zu verwenden und nicht für spätere Aktionen aufzubewahren.

### Vorbereitete Verwaltung und Deprovisionierung

Users kopiert und friert den verifizierten Akteur einmal ein. Die erste Ablehnung erfolgt vor der Vorbereitung von Anfragedaten oder Metadaten. Nach diesen Wartephasen und unmittelbar vor der ersten Änderung wird die Richtlinie erneut abgefragt. Nach Beginn einer erlaubten Rollenänderung schützt dieselbe Akteur- und Lebensdauerprüfung die Profilsynchronisierung; eine erneute Zielprüfung gegen die gerade gesetzte Administratorrolle würde eine zulässige Beförderung unterbrechen.

Die HTTP-Eingabe für `deprovision-user` enthält zusätzlich den eingefrorenen `actor` und die reine Funktion `isAuthorizationCurrent()`. Auth erfasst beide während `authorize-request` privat, prüft die Funktion streng und fragt in `persist-state` nach der erweiterbaren Vorbereitung erneut die Zielrichtlinie in Version 1 ab. Ein vorhandener, aber fehlender, ungültiger, werfender oder nicht exakt `true` liefernder Prüfwert führt zur Ablehnung. Spätere Änderungen an Eingaben oder Stufenergebnissen können diese Prüfung nicht entfernen. Kanonische Ablehnungen liefern `persisted: false`, `status` und `reason`; Users sendet genau eine entsprechende Antwort.

Der bestehende LDAP-Abgleich ist ein separater System-Eigentümerablauf ohne HTTP-Akteur und Prüfumschlag. Diese Auslassung ist kein Ersatzpfad für Users. Löschen und Deaktivieren beginnen mit der Kontospeicheränderung; Archivieren beginnt in `persist-state` mit dem Sitzungswiderruf. Die Bereinigung meldet dessen gespeicherte Anzahl, ohne ihn zu wiederholen. Nach Beginn einer Änderung kann die bestehende Abhängigkeitsbereinigung auch bei abgelaufener Berechtigung enden; vor einer späteren Profiländerung prüft die Route erneut Akteur und Lebensdauer. Es gibt keine speicherübergreifende Transaktion: Bereits begonnene externe Effekte können nicht abgebrochen oder zurückgerollt werden; Teilergebnisse bleiben möglich. Die geschützte Deprovisionierung übergibt `allowFounder: false`; die abschließende Richtlinie prüft das aktuelle Gründermerkmal zusammen mit der Zielrolle und erhält das bestehende Verbot für jede Gründerrolle, auch bei durch Eigentümer gestarteten Vorgängen. Nur Änderungen nach diesem letzten Lesen liegen außerhalb dieser zeitpunktbezogenen Grenze.

### Maßgebliche Deprovisionierungsergebnisse

`auth:deprovisionOutcome` in Version 1 ist ein Auth-eigener Objektvertrag mit `read(input, stageResults)` und `deletedAccount(input, stageResults)`. Die Methoden verlangen dasselbe ursprüngliche Eingabeobjekt und dieselbe Ergebnis-Map-Identität des echten Flow-Aufrufs. Kopien, vermischte Aufrufe und nicht abgeschlossene Vorgänge besitzen keinen Nachweis. Die Wiederverwendung eines Eingabeobjekts startet einen neuen Aufruf und macht den älteren Nachweis ungültig. Ergebnisse sind eingefroren; privater Eigentümerzustand bleibt maßgeblich, wenn spätere Hooks öffentliche Stufenergebnisse ersetzen oder Eingabefelder ändern.

`read` liefert das abschließende `{ persisted: true, username, action, revokedTokenCount? }` oder `{ persisted: false, status, reason }`, bei Nichtverfügbarkeit `undefined`. `deletedAccount` liefert die erfasste Kontokennung nur nach einer ausgeführten Löschung. Beide Methoden prüfen selbst Auth-Generation, Vertragsdeklaration und Anbieteridentität, auch bei behaltenen Referenzen nach Deaktivierung/Reaktivierung oder Austausch. Nachweise lesen keine Rollen erneut und machen begonnene Effekte nicht rückgängig.

Users bindet den Leser vor dem Flow, prüft Ziel und Aktion und verwendet nur den Nachweis für Antwort und spätere Profiländerung. Die Bereinigung von Auth-Kontoinstanzen, Calendar, Keyring, Profile, Classes, Messages und Internal Notification löst `deletedAccount` über `ctx` auf; öffentliche `persist-state`-Werte und veränderliche Eingabefelder erlauben keine Löschung. Fehlende, inkompatible oder fehlerhafte Anbieter führen zur Ablehnung. Auth und aktualisierte Verbraucher sind gemeinsam bereitzustellen; alternative Anbieter müssen diesen aufrufgebundenen Vertrag implementieren. Alte Verbraucher, die nur öffentliche Ergebnisse lesen, unterstützen diesen Schutz nicht. Bereinigungsreihenfolge und Grenzen bei bereits begonnenen Effekten bleiben erhalten.

Bekannte Companion-Grenze: [Jitsi in Revision 2dfe50b](https://github.com/Cognis-Labs-HQ/cognis-module-jitsi-meet/blob/HEAD/api/index.js#L380-L451) verwendet weiterhin öffentliche Persistenz- und Eingabefelder für die Bereinigung von Meetings und zugehörigen Ressourcen. Diese Revision muss auf `auth:deprovisionOutcome` umgestellt oder deaktiviert werden, bevor die Bereitstellung als geschützt gilt; die gebündelte Änderung sichert keinen alten externen Hook. Schreibgeschützte Quellprüfungen von Produktions-API und Bootstrap fanden keinen entsprechenden Verbraucher in Whiteboard `ef9e9b4` oder Terms `330bf49`. Dies sind Quellprüfungen, keine ausgeführten Kompatibilitätstests.

Auth benötigt die flach unveränderlichen Flow-Kontexte von Core 0.6.6. Stellen Sie diese Core-Version vor oder zusammen mit Auth und den Nachweisverbrauchern bereit. Zur Laufzeit wird der tatsächlich eingefrorene Kontext geprüft, kein Versionsname: Ein alter, veränderlicher Runner ist vor Zielmetadatenzugriffen oder Deprovisionierungseffekten nicht verfügbar; seine Erkennung macht ältere Entscheidungen und Nachweise ungültig. Getestete maximale Abhängigkeitsbereiche allein stellen diese Mindestgarantie nicht her. Nur Kontextreferenzen sind unveränderlich; verschachtelte Eingaben, Daten und Ergebnisinhalte bleiben veränderlich, daher sind authentifizierte Eigentümernachweise weiterhin erforderlich. Erweiterungen dürfen keine obersten Kontextreferenzen ersetzen; gemeinsamer Zustand gehört in veränderliche Datenfelder.

### Integration

Stellen Sie Auth 2.2.12 zusammen mit TFA 1.3.13 und API 0.13.36 bereit. Ältere oder alternative Auth-Implementierungen müssen den ausführbaren, versionierten Vertrag bereitstellen, bevor kontenübergreifende Verwaltung verfügbar ist. Es gibt keinen Ersatz durch direkte Kontospeicherabfragen oder eine Mindestrolle des Aufrufers. Eigene TFA-Einrichtung, Methodendetails und ausstehende Anmeldungen erhalten durch Abfrageparameter kein fremdes Kontoziel.

## Sicherheit

Authentifizierung prüft Zugangsdaten vor Sitzung und nötiger TFA. Konto-, Rollen- und Inhaltsrechte bleiben getrennt; verweigerte Schlüsselbundfreigabe ändert keine Identität.

SSO-Konten erhalten zufällige undurchsichtige IDs. Anbieter-IDs werden separat gespeichert und nur Administratoren angezeigt; öffentliche Benutzernamen enthalten sie nie. Auth reserviert Benutzernamen vor Profil- oder E-Mail-Änderungen: doppelte Namen desselben Anbieters werden abgelehnt, bei verschiedenen Anbietern wird bei Bedarf ein kurzes Zufallssuffix ergänzt. Benutzerlisten und Aktionsendpunkte unterscheiden den öffentlichen `username` von der internen `accountId`.

Für die Bereitstellung ist der mitgelieferte Auth-Anbieter 2.2.12 oder eine Alternative erforderlich, die diesen versionierten Vertrag implementiert; veränderbare öffentliche Flow-Ergebnisse dienen nicht als Ersatz. Die Bereinigung verwendet die bestätigte Löschung, statt nach der Löschung erneut zu autorisieren. Eine bereits gestartete externe Änderung kann vor einem späteren Fehler teilweise abgeschlossen sein; ein komponentenübergreifendes Zurückrollen ist nicht garantiert. Bestehende Oberflächenbedienelemente und Tutorials bleiben unverändert.

Diese Umstellung schützt die Bereinigung durch die mitgelieferten Komponenten. Bevor die Kontolöschung in einer Bereitstellung aktiviert wird, müssen externe Bereinigungs-Hooks aktualisiert oder deaktiviert werden, die weiterhin veränderbaren öffentlichen Flow-Ergebnissen vertrauen.

## Referenz

### Technische Spezifikation

| Seite / Bereich                            | Anleitung       | Zugriff             |
| ------------------------------------------ | --------------- | ------------------- |
| `/settings` · `#auth-security-reset-panel` | Kontosicherheit | Angemeldeter Nutzer |
| `/login` · `#login-continuation-help`      | Anmeldehilfe    | Alle                |

Die Anmeldehilfe befindet sich oben rechts im Anmeldebereich. Die Anleitung berücksichtigt Registrierung und Einmalanmeldung, wenn die jeweiligen Bedienelemente verfügbar sind.

Der Composer der Anmeldeseite und seine Anleitung sind an die Lebensdauer der Route gebunden. Beim Verlassen der Anmeldung wird die Initialisierung abgebrochen und eine aktive Anleitung abgemeldet.

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/adapters/social/messages/technical).
