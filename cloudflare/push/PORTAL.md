# H₂O Portal · Einrichtung und Prüfung

Release 2026.10.15.1 erweitert die bestehenden persönlichen Handy-Zugänge.
Die öffentlichen GitHub-Dateien enthalten nur Programmcode und Grafiken. Den
produktiven Kalender-Link ausschließlich in der geschützten Anwendung eingeben.

## Privaten Google-Kalender verwenden

Die Kalenderverwaltung verwendet ausschließlich die private Einrichtung unter
Kalender → Verbindung. Sie liest die geheime iCal-Adresse desselben bestehenden
Kalenders. Eine vorhandene private Verbindung beibehalten; sie gilt zentral für
Geräte mit derselben Datenquelle. Die Adresse wird verschlüsselt gespeichert und
nicht an andere Geräte zurückgegeben. Der Gerätehauskalender benötigt die
bestätigte OneDrive-/Kontodienst-Verbindung. Persönliche Portalzugänge und Abos
bleiben unverändert.

Alle berechtigten Google-Kalenderverwalter sehen im gemeinsamen Kalender sämtliche
Termine, unabhängig von ihren H₂O-Gruppen. Einrichtung und Schutz stehen in
[Privater Kalender](../../docs/KALENDER-DATENSCHUTZ-ANALYSE.md).

## Bestehenden Dienst aktualisieren

1. Den **bestehenden** Worker `feuerwehr-wasser-deckel-push` mit dem vollständigen
   Inhalt von `worker.bundle.js` aktualisieren und veröffentlichen. Keine neuen
   Secrets oder Datenbanken anlegen. Vorhandene Secrets und DB-Bindung beibehalten.
2. In Cloudflare unter **Settings → Trigger Events → Cron Triggers** den
   Ausdruck `* * * * *` hinzufügen (jede Minute). Bei einer CLI-Bereitstellung
   übernimmt `wrangler.jsonc` diesen Trigger. Nur Workers Free und D1 Free verwenden.
3. `/health` muss `portalVersion: 1` melden. Die Portal-Tabellen werden beim
   ersten Portalaufruf mit `CREATE TABLE IF NOT EXISTS` ergänzt. Alternativ
   `portal.sql` einmal in der bestehenden D1-Datenbank ausführen. Bestehende
   Konten, Schlüssel und Buchungen werden dadurch nicht geändert.
4. Auf dem iPad Website aktualisieren und OneDrive verbinden. Unter
   **Einstellungen → Kalender → Verbindung → Privaten Google-Kalender einrichten**
   die geheime iCal-Adresse des bisherigen Kalenders prüfen und speichern. Den gespeicherten Zugriff anschließend erneut prüfen. Erinnerungen werden nur beim jeweiligen Termin nach
   ausdrücklicher Bestätigung verschickt.
5. **Kalendereinträge laden:** Geburtstage (Geburtstag, Birthday, Geb. oder 🎂)
   werden bei eindeutig passendem vollständigem Mitgliedernamen automatisch
   zugeordnet. Reihenfolge, Groß-/Kleinschreibung und übliche Umlautschreibweisen
   dürfen abweichen. Teilnamen und doppelte Namen bleiben zur manuellen Prüfung
   offen. Ohne Zuordnung kein Bonus. Manuelle Zuordnungen haben Vorrang und
   gelten für die Geburtstagsserie. Sonstige Einträge werden als Probe erkannt,
   wenn der Titel Probe, Gesamtprobe, Hauptprobe oder Übungsprobe enthält;
   übrige Einträge als Sonderprobe. Die Freigabe für Anmeldung und Erinnerung
   bleibt ausdrücklich manuell. Einträge können auch von der Teilnahmefunktion
   ausgenommen werden. Bestehende manuelle Einordnungen bleiben erhalten.
6. Unter **Einstellungen → Getränkeverwaltung → Treuepunkte** stehen
   Einzahlungsbonus, Monats-Challenge und Geburtstagspunkte gemeinsam.
   Geburtstag: standardmäßig 1, einstellbar von 1 bis 100 ganzen Punkten.
   Bereits gebuchte Geburtstagsboni ändern sich nicht nachträglich.
7. In **Einstellungen → H₂O Portal** das Mitglied auswählen und dessen
   persönlichen QR-Code anzeigen. Vorhandene Links bleiben gültig. Die
   Verwaltung kann den Portalzugang damit unabhängig von der Getränkeansicht
   öffnen. Ein vorhandenes Home-Bildschirm-Symbol übernimmt Name/Icon je nach
   Betriebssystem erst nach erneutem Hinzufügen.
8. Mitglieder öffnen ihren persönlichen Link und aktivieren freiwillig
   **Erinnerungen erlauben**. iPhone/iPad: Portal zuerst zum Home-Bildschirm
   hinzufügen und dort öffnen. Keine App-Store-App, Google- oder Microsoft-
   Anmeldung auf dem Handy erforderlich.

## Verhalten

- Der Cron-Dienst prüft den Google-Kalender mit einem Cache von fünf Minuten.
  Listenabrufe lesen den gespeicherten D1-Stand; offene Portale laden diesen etwa
  jede Minute nach. Nach 15 Minuten ohne neuen Stand wird er als veraltet
  angezeigt. Schreibaktionen prüfen den Kalender gesondert. Google kann
  seine iCal-Ausgabe zusätzlich verzögern. Der angezeigte Abrufzeitpunkt ist
  daher keine Zusage einer sofortigen Google-Synchronisierung.
- Vorschau: ungefähr ein Jahr. UID und ursprüngliche Serieninstanz bestimmen
  die Termin-ID. Titel, endgültige Terminart und eine Verschiebung derselben
  Kalenderinstanz ändern die Rückmeldungszuordnung nicht. Löschen und als neuen
  Termin anlegen erzeugt eine neue Identität und benötigt eine neue Freigabe.
- Geburtstage erscheinen nicht als Probetermine. Das eigene Portal zeigt am
  Geburtstag eine Glückwunschnachricht. Die Gutschrift verwendet Europe/Berlin
  und wird atomar mit dem Jahresnachweis gespeichert. Mehrere Kalendereinträge,
  Wiederholungen, Gerätewechsel und Kontoresets erzeugen keinen zweiten Bonus
  für dasselbe Mitglied und Jahr. Ein Kontoreset entfernt die Punkte, hebt den
  Jahresnachweis aber nicht auf. Ausgefallene Geburtstage werden nicht an einem
  späteren Tag nachgebucht. Ein aktueller Kalender und korrekte Zuordnung sind
  nötig; Termine am 29. Februar folgen dem tatsächlich gelieferten Kalender.
- Unter **Einstellungen → H₂O Portal → Kalendereinträge** wird pro freigegebenem Termin die **Terminart für die iPad-Erfassung** gewählt. Am iPad wird sie bei der Terminauswahl vorausgewählt; vor Beginn kann die Auswahl manuell angepasst werden. Zusagen sind keine Anwesenheiten.
  Entschuldigungen können ausdrücklich in der Personenliste vorgemerkt werden;
  bestehende Anwesenheiten/Markierungen werden nicht überschrieben.
- Gruppenführer sehen Zusagen, Entschuldigungen und offene Rückmeldungen mit
  Namen. Berechtigung ausschließlich aus der administrierten GF-Qualifikation,
  nicht aus einer selbst gewählten Ausbildungsstufe. Nach erfolgreichem
  OneDrive-Abgleich werden Namen und Rollen im Dienst aktualisiert. Änderungen
  können bis zum nächsten erfolgreichen Abgleich verzögert sein.
- Automatische Terminerinnerungen werden unter **Verwaltung → Einstellungen →
  Kalender & Gruppen → Termine → Automatische Probe-Erinnerung** eingeschaltet.
  Tage vorher (0–7) und Uhrzeit sind einstellbar; Vorgabe 1 Tag vorher, 19:30 Uhr,
  zunächst ausgeschaltet. Die eigene verschlüsselte Einstellung mit Versionsschutz
  ist unabhängig von früheren Vorlauf-Feldern in der Kalenderverbindung.
  Maßgeblich sind Berliner Kalendertage und Ortszeit, einschließlich Zeitumstellung.
  Der minütliche Cron beginnt zur gewählten Zeit mit dem bestehenden Versand in
  kleinen Chargen von höchstens zwei Mitgliedern pro Lauf. Größere Gruppen erhalten
  die Erinnerung daher über mehrere Minuten. Nur freigegebene zukünftige Proben
  und Sonderproben werden berücksichtigt. Entschuldigte, widerrufene Zugänge und
  nicht mehr berechtigte Mitglieder bleiben ausgeschlossen. Bei veraltetem Kalender
  wird nicht versendet. Bereits fällige Erinnerungen werden nach Aktivierung oder
  Änderung nicht nachgeholt; laufende Chargen stoppen beim Ausschalten.
  Eine stabile automatische Versandkennung nutzt die vorhandene Claimsperre gegen
  doppelte Zustellungen. Manuelles Erinnern bleibt separat ausdrücklich möglich.
  Fehlgeschlagene oder unklare Zustellungen werden nicht automatisch wiederholt.
- Unklare/fehlgeschlagene Push-Zustellungen werden nicht automatisch ein zweites
  Mal gesendet. „Angenommen“ bestätigt die Annahme beim Push-Anbieter, nicht
  Anzeige oder Lesen. Bereits übergebene Pushs sind nicht zurückrufbar.
- Bei Kalenderfehlern bleibt der letzte Stand sichtbar und als veraltet markiert;
  Antworten, Bonusgutschriften und Erinnerungen werden dann nicht neu ausgeführt.

## Datenablage

- **GitHub:** Code, Icon und anonymisierte Tests; kein produktiver Kalender-Link,
  keine Namen, Geburtstage, Rückmeldungen oder persönlichen Zugangsschlüssel
  dieser Funktion. Auch das Manifest enthält keinen persönlichen Link.
- **OneDrive:** bestehende Mitglieder-/Qualifikationsdaten, private
  Dienstverbindung und persönliche Zugangsschlüssel.
- **Cloudflare D1:** zusätzlich verschlüsselte Kalenderdaten, Kalender-Link,
  Freigaben, Geburtstagszuordnungen, Namen/GF-Berechtigungen und Rückmeldungen.
  Leser erhalten nur die eigenen Rückmeldungen; GF erhalten die freigegebene
  Namensübersicht. Technische Kennungen/Jahresnachweise und Push-Endpunkte liegen
  ebenfalls dort. Das ist ein geschützter externer Datenspeicher, keine
  Anonymisierung der dort gespeicherten personenbezogenen Daten.
- **Handy:** der persönliche Link und eingeschränkte Push-Berechtigung werden nur
  nach Installation/Push-Zustimmung lokal gespeichert. Kalender und Namen werden
  nicht im Service Worker gecacht. Antworten werden ausschließlich online
  bestätigt. Der persönliche Link ist eine Zugangsberechtigung und muss privat
  bleiben; er ist kein zusätzliches Passwort.
- Versandnachweise werden nach 30 Tagen, Rückmeldungen nach 400 Tagen bereinigt.
  Abgelaufene Terminfreigaben und zugehörige Rückmeldungen werden nach der
  unten beschriebenen Sechs-Stunden-Regel bereinigt.
  Geburtstags-Jahresnachweise bleiben zur Verhinderung doppelter Boni erhalten.
  Die bisherige Getränke-OneDrive-Sicherung umfasst nicht die neuen
  Portal-Tabellen; für deren Wiederherstellung die vollständige D1-Datenbank
  einschließlich Jahresnachweisen sichern. Teilwiederherstellungen vermeiden.

## Technische Prüfung

`node cloudflare/push/build.cjs`, `node scripts/update-release.cjs` und
`node --test tests/*.test.cjs`. Kalenderverarbeitung mit lokalem ICAL.js 2.2.1
(MPL-2.0, unveränderte Distributionsdatei und Lizenz unter `js/vendor`).
Quellcode: https://github.com/kewisch/ical.js/tree/v2.2.1

Vor dem echten Einsatz: Google-Abruf im veröffentlichten Worker, Annahme und
Anzeige auf einem iPhone und Android, Abmeldung, GF-Rollenentzug und eine
Test-Rückmeldung am iPad prüfen. Node-/Chromium-Prüfungen ersetzen keine echten
Apple-/Google-Push- oder Microsoft-Sitzungen. Kostenloskontingente und das
10-ms-CPU-Limit müssen mit eurem echten Kalender kontrolliert werden; kein
kostenpflichtiges Upgrade automatisch aktivieren.

## Kalenderverwaltung und Bereinigung (Stand 16. Oktober 2026)

Die bebilderte Benutzerhilfe steht direkt in **Hilfe** der Haupt-App und unter
**Hilfe zum H₂O Portal** auf dem Handy. Sie verwendet die Originalgrafiken aus
`assets/drinks/` und die Fahrzeugbilder des Repositorys.

Bei jedem Probetermin **Terminart für die iPad-Erfassung** wählen: Allgemeine
Probe, Sonderprobe, Unterricht, Ausschusssitzung oder Einsatz. Diese Zuordnung
ist von der Portal-Einordnung Probe/Sonderprobe getrennt. Die iPad-Auswahl
übernimmt sie, solange noch keine laufende Erfassung geschützt werden muss.

Für Sonderproben entweder **Alle Mitglieder** oder ausgewählte Mitglieder
freigeben. Eine leere Auswahl ist nicht zulässig. Einzeln speichern und danach
die angezeigte Empfängerzahl kontrollieren. Die Sammelaktion **Automatische
Erkennung übernehmen** verarbeitet die erkannten Einträge des aktuellen Filters
und gibt Proben dabei frei; individuelle Empfänger vorher einzeln festlegen.

Abgelaufene Termine verschwinden beim Aktualisieren aus der aktiven Verwaltung
und dem Handy-Portal. Ohne laufende Erfassung wählt das iPad den nächsten Termin;
eine ausdrückliche spontane Auswahl wird beibehalten. Eine laufende Erfassung
wird nicht automatisch abgeschlossen.

Der aktuelle Worker bereinigt alte Terminfreigaben und zugehörige Rückmeldungen
frühestens sechs Stunden nach Ende, sofern der Kalender erfolgreich geprüft wurde.
Geburtstagsserien und Jahresnachweise bleiben erhalten. Google-Quellkalender und
separat gespeicherte Anwesenheits-/Terminprotokolle werden nicht gelöscht.
Die 400-Tage-Frist ist nur ein zusätzlicher Rückfall für verbliebene Rückmeldungen,
keine Aufbewahrungszusage für jeden abgelaufenen Termin.

Der bestehende Worker muss dafür mit dem aktuellen vollständigen Bundle manuell
veröffentlicht werden. Vorher D1 sichern, vorhandene Bindungen und Secrets
beibehalten. Keine neue Datenbank und keine Umstellung produktiver Konten nötig.

## Persönliche Nachweise

Im persönlichen Portal erscheint unter Termine „Meine Nachweise“. Es werden
ausschließlich die eigenen gespeicherten Fristen und Fahrzeugberechtigungen
angezeigt. `/portal/evidence` bestimmt die Person aus dem verifizierten Zugang;
eine mitgesendete Mitgliedskennung kann keine andere Person auswählen.
Öffentlicher Kalender und Gruppenführerübersicht enthalten keine Nachweise.

Unter Einstellungen → Mitglieder werden Geräteträger ausdrücklich gekennzeichnet.
Bestehende Atemschutzdaten werden bis zur ersten ausdrücklichen Auswahl weiterhin
als relevant erkannt. Die drei vorhandenen Atemschutznachweise sind G26.3, Unterweisung AGT
und FFI. Für alle anderen Mitglieder wird nach der Vorgabe der Verwaltung
mindestens G26.2 geprüft. Eine gültige G26.3 ersetzt die G26.2; eine G26.2
ersetzt umgekehrt nicht die G26.3 der Atemschutzgeräteträger. Fahrer werden über ihre LF-/TSF-Berechtigung erkannt. Das Kontrollintervall
ist pro Person von 1 bis 36 Monaten einstellbar, Standard zwölf Monate. Die
Vorwarnung beträgt wie bisher 60 Tage. Datumsanzeigen berechnen sich für Europe/Berlin.

Die Daten bleiben in OneDrive die Quelle; beim Mitgliederabgleich wird die auf
Gültigkeitsdaten und Fahrzeugberechtigungen begrenzte Projektion verschlüsselt
im vorhandenen Kontodienst gespeichert. Medizinische Befunde, Dokumentinhalte,
Führerscheinnummern und PINs sind nicht Teil dieser Projektion. Der Datenstand
wird pro Person bei bestätigter Übertragung gesetzt. Ältere Clients ohne diese
Felder überschreiben bestehende Nachweise nicht.

Nach Veröffentlichung des aktuellen worker.bundle.js und Neuladen der iPad-App
unter Einstellungen → Mitglieder „Nachweise fürs Handy aktualisieren“ wählen.
Das Portal benötigt für die Anzeige keine OneDrive-Anmeldung. Bei einem alten
Worker oder noch nicht übertragenen Nachweisen erscheint ein entsprechender
Hinweis. Es werden keine Nachweis-Erinnerungen automatisch verschickt.


## Bestehende Probe und andere Termine gezielt korrigieren (2026.10.18.5)

Unter **Einstellungen → Kalender** werden künftig auch bereits gespeicherte
Termine angezeigt. In jeder Terminübersicht sieht man direkt, ob **alle Mitglieder**
oder **nur eine Teilgruppe** betroffen sind. Mit **„Mitglieder ändern“** öffnet
sich die Bearbeitung des bestehenden Termins ohne Wechsel seiner Terminart.

Unter **„Wer ist betroffen?“** stehen zwei Möglichkeiten:
**Alle Mitglieder** oder **Nur ausgewählte Mitglieder**. Im zweiten Fall
können Mitglieder gesucht, einzeln gewählt und alle sichtbaren Ergebnisse
ausgewählt oder abgewählt werden. Der Zähler zeigt sofort die ausgewählten
Personen. Eine leere Teilgruppe lässt sich nicht speichern. Bei einer nicht
vollständigen Mitgliederliste wird verhindert, dass bisherige Empfänger
ungewollt verschwinden. Nach dem Speichern werden die bestätigten Empfänger
vom Worker neu gelesen und kontrolliert.

Diese Einschränkung gilt nicht nur für Sonderproben, sondern ebenso für
gewöhnliche Proben sowie für Termine mit einer anderen iPad-Terminart
(z. B. Unterricht oder Ausschusssitzung). Die Auswahl ändert **nicht**
die Terminart. Ausgewählte Mitglieder können sich am persönlichen Handyportal
anmelden; andere Mitglieder sehen den Termin dort nicht. Eingeschränkte
Termine fehlen weiterhin absichtlich in der öffentlichen, ohne Login
verfügbaren Kalenderliste.

Der Cloudflare-Worker meldet die allgemeine Teilnehmerauswahl mit
`recipientFeatureVersion: 2`. Bereits vorhandene Sonderproben mit
Empfängerauswahl der alten Version 1 bleiben während der Umstellung
bearbeitbar. Zum Eingrenzen einer **normalen Probe** ist die Worker-Version 2
erforderlich. Fehlt sie in der aktiven Cloudflare-Installation, zeigt die
Verwaltung einen konkreten Hinweis und sendet keine inkompatible
Änderung. Wird der bestehende Worker über die in `AUTO-DEPLOY.md`
dokumentierte GitHub-Build-Verbindung automatisch veröffentlicht,
kommt die Änderung mit einem erfolgreichen Cloudflare-Produktionsbuild
auf `main`; andernfalls muss `worker.bundle.js` im vorhandenen Worker
veröffentlicht werden. Es werden **keine** Datenbankmigrationen benötigt.

## Persönliche Eigenangaben zu Nachweisen

Unter „Status“ können Mitglieder mit der synchronisierten AGT-Zuordnung FFI,
G26.2/G26.3 und die Sicherheitsunterweisung selbst melden. Die Passkey-Sitzung
bestimmt das Mitglied; Rollen, Fahrzeuge und Kontrollintervalle werden niemals
vom Eingabeformular übernommen. Bei G26 wird die dokumentierte Gültigkeit als
Monat/Jahr erfasst. FFI und Unterweisung verwenden die bestehende jährliche
Frist. Es werden keine Befunde oder Dokumentkopien erhoben.

Fahrberechtigte können das tatsächliche Datum einer Führerscheinkontrolle und
optional eine Kontrollperson melden. Die Eigenangabe ersetzt die zuletzt
bestätigte Kontrolle erst nach Prüfung durch die Verwaltung unter
„Einstellungen → H₂O Portal → Mitglied auswählen → Persönliche Nachweise prüfen“.
Die Verwaltung kann Eigenangaben bestätigen, ablehnen oder korrigieren.

Die neuen Tabellen `portal_evidence_entries` und `portal_evidence_audit` werden
additiv angelegt. Angaben und Änderungsereignisse sind mit dem bestehenden
Kontodienst-Schlüssel verschlüsselt. Versionsprüfungen verhindern Übernahme
veralteter Formulare; dieselbe Speichernummer kann nach unklarer Übertragung
wiederholt werden. Der Verlauf ist für das jeweilige Mitglied und die Verwaltung
sichtbar; Gruppenführer erhalten nur die freigegebene AGT-Übersicht mit Herkunft
und Datum. Finanzdaten und Kontostände werden dabei nicht verändert.

OneDrive/SharePoint bleibt die Quelle für Mitgliedschaft und Berechtigungen.
Portal-Eigenangaben liegen als separate Ergänzung im Kontodienst: Ein unveränderter
Mitgliederabgleich erhält sie. Ändert die Verwaltung den ursprünglichen Nachweis
in den Mitgliederdaten gezielt, hat diese neue Basis Vorrang; alte Eigenangaben
werden nicht erneut aktiv, wenn das frühere Datum später wieder eingetragen wird.
Portalbestätigungen werden nicht automatisch in die lokalen Gerätehaus-Nachweise
zurückgeschrieben. Die konkrete Einsatzfreigabe ist gesondert zu prüfen.


## Hauptkalender: schnelle Anzeige und Aktualisierung

Der private Abruf `/admin/portal/year` unterstützt `background: true`.
Bei einem abgelaufenen Jahresstand wird die vorhandene verschlüsselte Rohprojektion
bereits nach dem Lesen aus D1 zurückgegeben (`stale: true`, `refreshing: true`).
Google wird mit `ctx.waitUntil` weiter abgerufen. Freigaben, Empfängerregeln,
Mitglieder und Darstellung werden weiterhin für jede Antwort neu angewendet;
es werden keine alten dekorierten oder quellenfremden Antworten wiederverwendet.
Optionale Google-Farben verzögern diesen Abruf nicht. Ohne gespeicherten Stand
oder ohne Worker-Kontext bleibt der vollständige Abruf erhalten.

Die Hauptansicht zeigt die lokal berechnete Monatsstruktur vor dem Verbindungsabruf.
Bei `refreshing` hält sie den gekennzeichneten Stand sichtbar und schließt sich mit
genau einem weiteren Abruf ohne Hintergrundoption an dieselbe laufende Aktualisierung
an. Es gibt kein schnelles Polling und keinen zusätzlichen Google-Import.
Zugriffsentzug und Quellenwechsel verwerfen auch verspätete Antworten. Der Kalender
bleibt im Browser nur im Arbeitsspeicher. Jahreswechsel laden weiterhin beide Jahre.
Die obere Terminkarte wartet beim Aktualisieren nicht auf die privaten Rückmeldungen.


## Alternative Passwortanmeldung (vorbereitet, nicht produktiv eingerichtet)

Eine identitätsgeprüfte, 24 Stunden gültige Verwaltungsfreigabe kann wahlweise
für einen Passkey oder einen Passwortzugang verwendet werden. Mitgliedschaft,
Rollenprüfung, Portalberechtigungen und Sitzungen gelten für beide Anmeldearten.
Es gibt keine offene Registrierung und keinen Zugang über die Getränke-PIN.

Benutzername: 3–64 ASCII-Zeichen (a–z, Zahlen, Punkt, Unterstrich, Bindestrich),
ohne Unterschied zwischen Groß-/Kleinschreibung. Passwort: frei gewählt, ohne Mindestlänge oder Zeichenvorgaben; nur leer ist unzulässig.
Technische Obergrenze: 128 Unicode-Zeichen,
maximal 512 UTF-8-Bytes; kein Trimmen, keine stille Kürzung, Einfügen und Leerzeichen
sind erlaubt. Wiederholungen und einfache Passwörter sind entsprechend der Projektvorgabe ebenfalls
zulässig. Hashverfahren, Pepper, Versuchslimits, Freigaben und Sitzungsprüfung bleiben bestehen.

Vor Einsatz einen eigenen, zufälligen Worker-Secret `H2O_PASSWORD_PEPPER` mit
mindestens 32 Zufallsbytes (z. B. 64 Hexzeichen) sicher bereitstellen. Das bestehende
Generator-Skript enthält diesen Wert für eine **neue** Einrichtung. Bei vorhandenen
Diensten niemals die übrigen Schlüssel neu erzeugen/ersetzen. Keine Secrets in Chat,
Repository, öffentlichen Logs oder `.well-known`-Dateien speichern. Ohne dieses
Secret schlagen Passwortanmeldung und Einrichtung geschlossen mit HTTP 503 fehl;
Passkeys funktionieren weiter. Kein produktiver Secret wurde hier geändert.

D1 speichert zufälliges Salt, Credential-ID, Benutzername-HMAC und Passwortverifier;
keine Klartextpasswörter und keinen Klartextbenutzernamen. Verifierformat v1:
PBKDF2-HMAC-SHA512, 100.000 Iterationen, 256 Bit Ausgabe, danach HMAC-SHA256 mit dem
separaten Worker-Secret und fester Zweckbindung. Die Plattform begrenzt PBKDF2 auf
100.000 Iterationen. Das liegt unter der OWASP-Empfehlung von 220.000 für SHA512;
der verpflichtende Pepper schützt zusätzlich gegen einen isolierten D1-Abzug,
ersetzt aber keinen höheren KDF-Aufwand bei gemeinsamem Verlust von Datenbank und
Secret. Vor Freigabe Kosten/Laufzeit im echten Workers-Tarif prüfen und die
Plattformbegrenzung bei künftiger KDF-Aufrüstung berücksichtigen. Kein automatischer
Tarifwechsel. Quellen: https://github.com/cloudflare/workerd/issues/1346 und
https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html .
Ein Verlust/Wechsel des Peppers erfordert eine neue Passwortfreigabe für betroffene
Mitglieder; eine Wiederherstellung darf nie eine schwächere Hashprüfung einschalten.

Anmeldeversuche werden vor der KDF je Client-IP (30/5 Minuten) und zusätzlich nach
Benutzername-HMAC (10/5 Minuten, auch über mehrere IPs) begrenzt. Fehler verraten nicht,
ob Benutzername oder Passwort falsch war. Unbekannte Namen erhalten dieselbe KDF-Arbeit.
Sitzungstokens sind zufällig und werden serverseitig nur gehasht gespeichert, maximal
90 Tage ab Anmeldung gültig. Vorhandene Sitzungen behalten ihre bisherige Frist.
Abmelden entfernt nur das aktuelle Token. Erneute Bestätigung rotiert
nur diese Sitzung. Sicherheitsänderungen benötigen eine höchstens fünf Minuten alte
Anmeldung; die Oberfläche fragt bei Passwortsitzungen erneut nach dem aktuellen Passwort.
Eine Passwortänderung ersetzt die Credential-ID und sperrt alle bisherigen
Passwortsitzungen; Passkeys bleiben erhalten. Verwaltungs-Wiederherstellung sperrt
Passkeys, Passwort und alle Sitzungen. Mitgliedsaustritt und Zugangsrotation gelten
sofort auch für Passwortsitzungen. Kein automatischer E-Mail-Reset wurde eingeführt.

Vor Veröffentlichung: Worker-Secret sicher einrichten, Worker und Website gemeinsam
freigeben, D1-Sicherung sowie echten Runtime-/CPU-Test durchführen und mit einem
künstlichen Mitglied Einrichtung, Fehlversuche, Wiederherstellung, Mitgliedsaustritt
und beide Anmeldearten auf iPhone/Android prüfen. Die lokalen Tests verwenden keine
produktiven Daten oder Zugänge.

### Geschützte Übersicht für Push und Kalenderabos

`POST /admin/portal/subscriptions` erfordert den vorhandenen Server-Adminzugang und die aktive
Datenquelle. Die Antwort enthält nur Mitgliederkennungen, aktuelle Push-Geräteanzahl,
`calendarLastFetchedAt` und den Prüfzeitpunkt; keine Namen, Geräteendpunkte oder Abo-Links.
Die Verwaltung ergänzt Namen aus OneDrive ausschließlich im Arbeitsspeicher.

`portal_calendar_usage` speichert je Mitglied genau einen verschlüsselten letzten erfolgreichen
ICS-GET samt Quell- und Linkbindung. HEAD und fehlgeschlagene Abrufe verändern den Stand nicht.
Eine fehlgeschlagene Statusspeicherung verhindert nicht die Kalenderauslieferung. Ein Zurücksetzen
des Abo-Links macht den alten Status ungültig; Wiederherstellung und Austritt löschen ihn.
IP-Adressen, User-Agent oder Abrufverläufe werden für diese Funktion nicht gespeichert. Ein Abruf
ist kein Beleg für ein noch bestehendes Abo; direkte Google-Freigaben werden nicht erfasst.

### Versandfehler im Echtzeitprotokoll prüfen

Ein erfolgreicher Cron-Aufruf bestätigt nur die Ausführung, nicht den Versand oder die
Anzeige auf einem Handy. Auch „angenommen“ zählt Geräte und bedeutet ausschließlich
Annahme durch deren Push-Dienst. Mehrere Geräte desselben Mitglieds und das Gerät des
sendenden Gruppenführers werden berücksichtigt; Entschuldigte werden übersprungen.

Im Echtzeitprotokoll meldet `H2O-Push fehlgeschlagen` den Transport (`ios`, `android`
oder `web`), HTTP-Status und bekannte Apple-/Google-Fehlercodes. Bei Ausnahmen wird nur
ein fest vorgegebener Fehlertyp ausgegeben. Providertexte, Tokens, Endpunkte, Namen,
Mitglieder- und Terminkennungen werden nicht protokolliert. `H2O-Push Versandlauf`
zeigt die Geräteanzahlen eines bearbeiteten manuellen oder automatischen Teillaufs.
Die Konfiguration zur dauerhaften Protokollspeicherung bleibt unverändert.

Für eine Diagnose den Echtzeit-Stream vor dem nächsten autorisierten Versand öffnen.
Eine Änderung der Uhrzeit startet bereits versuchte automatische Empfänger desselben
Termins nicht erneut; auch bei Fehlern verhindert die bisherige Versandreservierung
einen zweiten automatischen Versuch. Diese Diagnoseergänzung ändert diese Regel nicht
und bestätigt keine reale Zustellung auf iOS oder Android.

Bei Web-Push speichert das Gerät den angemeldeten Portalzugang für den Abruf unter
`/portal/notification`. Eine erneute Anmeldung kann diesen Zugang ersetzen, während
das Push-Abo erhalten bleibt. Beim Öffnen des angemeldeten Portals erneuert
`deckel-push.js` deshalb den lokal gespeicherten Hintergrundzugang, sobald der Server
das eigene bestehende Gerät bestätigt hat. Weder ein neues Push-Abo noch eine neue
Berechtigungsabfrage ist nötig. Fremde Konten und abgelehnte Anmeldungen werden nicht
übernommen; ein Schreibfehler darf den Zustand nicht als aktiv bestätigen.
Der Server akzeptiert weiterhin ausschließlich gültige Portal-Sitzungen. Bei einem
401 beim Detailabruf zeigt der Service Worker weiterhin nur die allgemeine Erinnerung.

Manuelle Erinnerungsantworten enthalten bei Fehlern außerdem `failures`: nach Transport,
HTTP-Status und freigegebenem Fehlercode zusammengefasste Geräteanzahlen. Es werden keine
Geräte- oder Mitgliederkennungen ausgegeben. Portal und Gerätehaus zeigen diese Angaben
direkt in der Versandrückmeldung. Die Daten werden nicht zusätzlich gespeichert; die
Zugriffsprüfung für Gruppenführer, Verwaltung und Fitnesstrainer bleibt unverändert.

Native Push-Aufrufe und der FCM-OAuth-Austausch verwenden `redirect: 'manual'`.
Workers unterstützt `redirect: 'error'` nicht und wirft dafür bereits vor dem
Netzwerkaufruf einen TypeError. 3xx-Antworten bleiben Fehler; Zugangsdaten werden
nicht an ein Weiterleitungsziel gesendet. Dokumentation:
https://developers.cloudflare.com/workers/runtime-apis/request/#properties
Die Transporttests bilden diese Workers-Einschränkung ab und prüfen 3xx sowohl
bei APNs als auch beim Google-Tokenaustausch und beim FCM-Versand.

### Sitztausch im Besetzungsvorschlag

Gruppenführer können vor Terminende zwei besetzte Fahrzeugplätze oder einen
besetzten Platz mit einer bestätigten Reserve tauschen. Der Worker prüft beide
Zielrollen und Fahrzeugberechtigungen. Das verschlüsselte Ergebnis ist an Termin,
Zusagen und Qualifikationen gebunden; bei Änderungen wird der alte Stand nicht
übernommen. Die Versionsprüfung verhindert konkurrierendes Überschreiben.
Das Gerätehaus kann die bestätigten Änderungen beim Fahrzeugabschluss prüfen und
in die tatsächliche Besetzung übernehmen; Rückmeldungen und Anwesenheit werden
dadurch nicht geändert. Die vorgeschlagenen Tauschplätze verfallen zwei Tage nach
Terminende. Die bestätigte Berichtsbesetzung folgt der normalen Berichtsspeicherung.
