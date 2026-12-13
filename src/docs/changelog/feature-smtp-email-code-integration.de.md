# Gemeinsame E-Mail-Codelänge

**Feature-Zweig:** feature-smtp-email-code-integration

## Eine SMTP-Einstellung für E-Mail-Codes

Das Feld Codelänge des Benachrichtigungs-SMTP-Adapters steuert E-Mail-Verifizierung sowie Einrichtung und Anmeldung mit E-Mail-Code-TFA. Der übersetzte Informationshinweis erklärt die gemeinsame Richtlinie, den Standardwert von 6 Ziffern und den Bereich von 4–10 Ziffern. Verbraucher lesen die aktuelle SMTP-Richtlinie bei der Codeausgabe und speichern keine zweite Codelänge. Leere numerische Konfigurationsfelder behalten ihren vorhandenen Wert.

Mit der Eingabetaste im Feld „Testempfänger“ senden Sie eine Testnachricht mit den aktuellen Formularwerten, ohne die Einstellungen zu speichern. Das Feld nutzt den verfügbaren Platz neben der Testschaltfläche.

Die Eingabe eines Testempfängers und der Versand einer Testmail ändern die Adaptereinstellungen nicht. Beim Schließen bleiben Änderungen an den Einstellungen geschützt.

## Nach Ablauf des Countdowns erneut senden

Die Schaltflächen zeigen die verbleibende Wartezeit an und werden automatisch wieder aktiv. Eine andere Testadresse kann sofort verwendet werden.

Lassen Sie die Einstellungen bei verzögerter Zustellung der Bestätigungs-E-Mail geöffnet. Nach der Zustellung erscheint die Codeeingabe. Auch Adaptertests, Debug-Nachrichten und Einladungen warten auf das ursprüngliche Ergebnis, ohne den Versand erneut auszulösen.

Lassen Sie den Freigabedialog geöffnet, während SMTP die Zustellung erneut versucht. Anschließend bleiben nur Adressen mit fehlgeschlagener Zustellung für einen weiteren Versuch im Dialog. Das Schließen beendet die Abfragen. Bereits eingereichte Nachrichten werden weiter zugestellt.

Einrichtung und Anmeldung verwenden getrennte Versandzwecke. Wird ein erneuter Versand abgelehnt oder schlägt er fehl, bleibt der bisherige Code bis zum Ablauf gültig. Der Ersatzcode gilt erst nach erfolgreicher Zustellung.

Lassen Sie die Einstellungen geöffnet, wenn SMTP den Versand während der Einrichtung der Zwei-Faktor-Authentifizierung wiederholt. Nach der Zustellung erscheint die Eingabeaufforderung ohne erneute Codeanforderung.

Lassen Sie die Anmeldemaske während erneuter Zustellversuche geöffnet. Nach der Zustellung liefert dieselbe Anfrage die Codelänge und die Wartezeit für den erneuten Versand. Fehlgeschlagene Freigabe-E-Mails werden einzeln ohne Empfängeradresse protokolliert.

Dauert die E-Mail-Zustellung länger als fünf Minuten, können Sie die Anmeldeseite neu laden, solange der verlängerte Anmeldeversuch gültig ist.

Geht die Antwort beim Versand einer Freigabe verloren, rufen Sie das Ergebnis im selben Dialog erneut ab. Nach Ablauf der Frist leert der Dialog die Empfängerliste. Prüfen Sie vor dem erneuten Versand, wer den Link erhalten hat.

Wenn Sie die E-Mail-Verifizierung kurz vor Ablauf der Anmeldefrist wählen, bleibt die restliche Anmeldezeit während der Zustellung erhalten.

## Bestehende Codes behalten ihre Länge

Eine Änderung der SMTP-Einstellung gilt für neu ausgegebene Codes, einschließlich Ersatzcodes beim erneuten Senden. Ausstehende Einrichtungs- und Anmeldecodes behalten ihre ursprüngliche Länge, bis sie verwendet, ersetzt oder abgelaufen sind. Einrichtungs- und Anmeldefelder verwenden die Längenmetadaten des aktiven Codes. Die erforderliche E-Mail-Verifizierung akzeptiert den vollständigen ausstehenden Code ohne gesonderte feste Eingabebegrenzung.

Beim Fortsetzen einer ausstehenden Anmeldung nach dem Neuladen der Seite bleibt die ursprüngliche Eingabelänge erhalten, ohne einen weiteren Code zu senden. Spätere Änderungen der Anbieterrichtlinie gelten für neu ausgegebene Codes; eine ältere Antwort kann eine neuere Anmeldeaufforderung nicht ersetzen.

## Nicht verfügbare Sender führen zu Fehlern

Die Ausgabe von E-Mail-Verifizierungs- und E-Mail-Code-TFA-Codes erfordert einen verfügbaren und konfigurierten SMTP-Richtlinienanbieter. Fehlende oder deaktivierte Anbieter führen nicht stillschweigend zu einem Standardwert des Verbrauchers. Das Deaktivieren der SMTP-Methode oder des Gateways entfernt ausstehende Codes; die erneute Aktivierung beginnt mit einem frischen Zustand.

## Erweiterungsvertrag und sichere Konfiguration

Die eigenständige Fähigkeit `notify:emailCodeLength` entfällt. Erweiterungen müssen `notify:emailDeliveryPolicy().codeLength` lesen; das Benachrichtigungs-Gateway und beide E-Mail-Adapter sind gemeinsam bereitzustellen. Die Anbieterkonfiguration wird vor der Laufzeitanwendung normalisiert und gespeichert. Bei fehlgeschlagener Anwendung wird der Anbieter deaktiviert und seine vorherige gespeicherte Konfiguration im deaktivierten Zustand zur Wiederherstellung durch einen Administrator zurückgesetzt. Die gewöhnliche SMTP-Authentifizierung und die Zustimmung zur E-Mail-Verifizierung bleiben unverändert.

Das Speichern und Ändern der Konfiguration, Aktivierungsänderungen und das Laden gespeicherter Einstellungen werden pro Sender nacheinander ausgeführt, einschließlich der Rücknahme fehlgeschlagener Speichervorgänge. Verschiedene Sender bleiben unabhängig. Das Ersetzen eines registrierten Senders während laufender Konfigurationsvorgänge schlägt ausdrücklich fehl und ist erst nach deren Abschluss möglich. Konfigurations-Listener laufen nach Freigabe der Transaktion und können daher auf eine weitere Änderung warten. Die Daten von `notify:onSenderConfigChange` enthalten keine Felder, die im Anbieterschema als `password` deklariert oder von `getConfiguredSecretFields()` aufgeführt werden, auch keine neu übermittelten Werte. Öffentliche normalisierte Felder und der Aktivierungszustand bleiben verfügbar; Listener dürfen sich nicht auf ungeschützte Zugangsdaten verlassen.

## Schlüsselbund und Tutorial-Steuerung

Die neutrale Schaltfläche zur Verwendung des Benutzerpassworts steht jetzt links. Mit der Eingabetaste richten Sie den Schlüsselbund mit dem eingegebenen Passwort ein. Im schwebenden Tutorial-Menü verwendet Überspringen den Stil von Abbrechen.

## Rückmeldung zum Komponentenstatus

Die Verwaltung zeigt an, welche Adapter, Gateways und Module aktiviert oder deaktiviert wurden. Bei längeren Vorgängen wird der Fortschritt angezeigt. Bei einem Fehler nennt die Meldung die Komponente und die Steuerelemente werden aktualisiert.

## Registrierung und Zielgruppen

Eigentümer können neue Konten für jeden SSO-Anbieter und die öffentliche Registrierung getrennt zulassen. Mitteilungen richten sich standardmäßig an alle Benutzer. Aktionen bleiben auf Mobilgeräten lesbar. Erfolgreicher Versand leert das Benachrichtigungsformular. E-Mail und Token sind gleichwertige Einladungsoptionen.

## Module einrichten und öffnen

Installationshinweise unterscheiden erforderliche und optionale Module. Beim Installieren und anschließenden Aktivieren erscheint der Dialog für dieselben Abhängigkeiten nur einmal. Bei gültiger Konfiguration entfällt der Einrichtungsdialog. Links öffnen die betreffende Komponente und scrollen dorthin. Ein Zahnrad kennzeichnet Zeilen mit Einstellungen. Beim erneuten Aufruf erscheint der Modulkatalog. Im Dialog zum Verwerfen ist Abbrechen hervorgehoben.

## Lernsprachen und neue Hinweise

Benachrichtigungen und Bibliothekslinks berücksichtigen die Lernsprachen des Kontos. Veraltete Links führen zur Sprachauswahl. Die erste aktivierte Sprache schaltet Study sofort frei. Beim Aktivieren einer Komponente oder eines Moduls werden ungelesene Versionshinweise direkt auf der aktuellen Seite angezeigt.

## Explore-Anleitung auf jeder Ebene abschließen

Explore bietet die Kartenerstellung nur an, wenn die Plusschaltfläche auf der aktuellen Ebene verfügbar ist. Auf schreibgeschützten Ebenen wie dem Alphabet zeigt der letzte verfügbare Schritt „Abschließen“ an. Die Anleitung bleibt auf der aktuellen Ebene.

## Schaltfläche zum Hinzufügen von Lernkartenstapeln

Die Plusschaltfläche bei den Lernkarten verwendet dasselbe Symbol wie im Kalender. Damit können Sie einen Stapel erstellen oder importieren.

## Hinweise zum nächsten Schritt

Ein sanftes Pulsieren zeigt den nächsten Schritt in Anleitungen, beim Einrichten von Study, beim Erstellen von Karten und bei der Modulkonfiguration. Bei Lernkarten hebt es bei Bedarf die Antwortanzeige und danach die nächste Karte hervor. Bei reduzierter Bewegung entfällt der Effekt.

## Referenzen in Kartenreihenfolge

Die Referenzen zeigen jedes Vorkommen in der Reihenfolge auf der Karte, auch bei wiederholten Buchstaben. Bei „test“ öffnen die erste und die letzte Schaltfläche dieselbe Karte für „t“.

## Wörterbuchkarten in Explore öffnen

Nach dem Erstellen einer Karte aus einem Wörterbucheintrag öffnet sich die Karte in Explore. Wer die Karte lesen darf, kann sie direkt im Suchergebnis öffnen. Für andere Bedeutungen lassen sich weiterhin Karten erstellen.

## Einzeilige Schaltfläche „Senden“ in Nachrichten

Die Beschriftung „Senden“ bleibt in einer Zeile. Das Nachrichtenfeld nutzt auf Smartphones und größeren Bildschirmen den übrigen Platz.

## Direkte Rückmeldung in der Dokumentation

Die gewählte Ansicht wird sofort hervorgehoben. Bei längeren Ladezeiten erscheint das gemeinsame Ladesymbol. Schlägt das Laden fehl, wird die weiterhin sichtbare Ansicht wieder markiert.

## Hinweis bei geändertem Zeitlimit

Die Anmeldung meldet, wenn ein geändertes Zeitlimit die Sitzung beendet hat. Lade die Sicherheitseinstellungen neu, um das aktuelle Limit zu sehen. Bei gesperrter Auswahl „Nie“ zeigt der Mauszeiger die Sperre an.

## Einheitliche Schaltflächen im Schlüsselbund

„Passwort ändern“ hat dieselben Innenabstände und abgerundeten Ecken wie die anderen Schaltflächen im Schlüsselbund und behält seine neutrale Farbe.

## Zielrollen und Moduleinstellungen

Die Rollentabelle zeigt die Anzahl ausgewählter Rollen. Änderungen an Abhängigkeiten aktualisieren den Katalog bei geöffnetem Dialog. Das Deaktivieren verbundener Module löst keine wiederholten Tutorialwarnungen mehr aus. Die Moduldetails verlinken externe Einstellungen.

## Adaptereinrichtung und E-Mail-Versand

Der Einrichtungsdialog erkennt gespeicherte SMTP-Zugangsdaten. Beim Verlassen der Seite enden die Abfragen für Testversand und Bestätigung. Verspätete Antworten öffnen keine Dialoge und zeigen keine Meldungen auf der nächsten Seite.

## Rundsendungen auf kleinen Bildschirmen

Die Ansicht passt sich der verfügbaren Breite an. Wiedergabe und Pause steuern die Sichtbarkeit. Der Papierkorb löscht eine Rundsendung und ihre Antworten nach Bestätigung endgültig.

## Anleitung zur Registrierung

Die Anleitung erklärt die Aktivierung von Registrierungswegen und die Vergabe von Einladungsrechten. Sie überspringt nicht verfügbare Bedienelemente.

## Offline-Speicher

Cognis entfernt bei Updates veraltete Pakete und speichert unveränderte Katalogdaten nicht erneut. Bei vollem Browserspeicher entfernt Cognis veraltete Moduldateien und begrenzt weitere Versuche. Beim Aktivieren des Offline-Modus in den Einstellungen fordert Cognis dauerhaften Speicher an, sofern der Browser dies unterstützt. Der Browser legt das Speicherlimit fest.

## Änderungen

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
