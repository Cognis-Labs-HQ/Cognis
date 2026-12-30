# Anwendung

Praktische Abläufe für UI.

## Voraussetzungen

Melde dich zum Speichern von Kontoeinstellungen an.

## Beispiele

Ändere und speichere eine Einstellung, besuche eine andere Seite und öffne nach Größenänderung die Seitenleiste per Doppelpfeil.

### Erweiterte Einstellungsbearbeitung

Unter Erweitert → Einstellungen kann nach einer einmaligen, im serverseitigen Benutzerprofil gespeicherten Sicherheitsbestätigung das vollständige Dokument der UI-Einstellungen als JSON bearbeitet werden. Gültige Änderungen werden über das normale Einstellungssystem gespeichert und angewendet. Bestätigungen von Versionshinweisen werden getrennt gespeichert, damit sie dieses Dokument nicht unübersichtlich machen.

### Administrationssteuerung

Unter Administration → Komponenten nutzen Statusbeschriftung, Zustandsanzeige und Ein-/Ausschalter ihre Inhaltsbreite. Schmale Komponentenzeilen zeigen den Namen über den Bedienelementen und die Aufklappsteuerung daneben; die Bedienelemente können innerhalb der verfügbaren Breite umbrechen. Lange Namen, Statusbeschriftungen und Versionsdetails bleiben lesbar.

### Neue Zeichenkette hinzufügen

1. Füge das Schlüssel/Wert-Paar in jedem Sprachpaket unter `src/ui/languages/<locale>/strings.xml` hinzu, beginnend mit `en`:

    ```xml
    <string name="ui.app.mypage.my_label">My label</string>
    ```

2. Nutze `ui.reuse.*`-Schlüssel für Labels, die auf mehreren Seiten erscheinen, und `ui.app.<page>.*` für seitenspezifische Texte.

3. Lies den Wert in JS mit `i18n.translate()`:

    ```js
    const i18n = await createI18n();
    element.textContent = i18n.translate("ui.app.mypage.my_label");
    ```

4. Für statische HTML-Templates füge ein `data-i18n`-Attribut hinzu und rufe `applyStaticTranslations(i18n)` nach dem Rendern einmal auf:

    ```html
    <span data-i18n="ui.app.mypage.my_label"></span>
    ```

    ```js
    applyStaticTranslations(i18n, root);
    ```

    Verwende `data-i18n-placeholder` für `placeholder`-Attribute und `data-i18n-aria-label` für `aria-label`-Attribute.

## Erwartete Ergebnisse

Gemeinsame Seiten nutzen die Auswahl und passen Navigation an die Breite an.

## Fehlerbehebung

Prüfe die Speicherbestätigung vor Neuladen; geladene Schriften können Umbrüche ändern, ohne die gewählte Größe zu ändern.
