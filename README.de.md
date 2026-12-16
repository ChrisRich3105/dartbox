# 🎯 Dartbox – Kurzanleitung auf Deutsch

Dartbox macht aus einem kleinen PC (z. B. einem Dell Wyse Thin Client) eine fertige Box für dein [Autodarts](https://autodarts.io)-Board – mit oder ohne Bildschirm, online oder ganz offline.
Die ausführliche Anleitung (englisch) steht in der [README.md](README.md).

> Dartbox ist ein Community-Projekt und **nicht mit Autodarts verbunden**. Es installiert den offiziellen Autodarts-Client und nutzt dessen lokale Schnittstelle.

## Was du bekommst

- **Mit Bildschirm:** Vollbild-Browser mit Autodarts oder dem lokalen Playroom. **Ohne Bildschirm:** alles übers Handy.
- **WLAN-Einrichtung per Hotspot:** kein bekanntes WLAN? Die Box öffnet `Dartbox-xxxx` (Passwort `dartsetup`), die Einrichtungsseite erscheint auf dem Handy von selbst.
- **Hub** unter `http://dartbox.local/` – Autodarts, Board Manager, Playroom, WLAN, Updates.
- **Lokaler Playroom** unter `http://dartbox.local:8081/` – X01, Cricket (beide auch in Teams), Around the Clock, Shanghai, Killer, Halve-It, Count Up, Baseball, Gotcha, Golf, Scram, Nine Lives und acht Trainingsmodi mit Statistik, auf Wunsch gegen Computer-Gegner vom Anfänger bis zur Weltklasse. Ohne Internet und ohne Autodarts-Abo.
- **Das Spiel läuft auf der Box:** Sie zählt, liest das Board, wirft für die Computer-Gegner und speichert das Ergebnis; jeder Bildschirm (Monitor der Box, Handys, Laptops) ist nur ein Fenster darauf. Wer das Playroom öffnet, sieht das laufende Spiel und kann Darts eingeben, korrigieren oder zurücknehmen – ein Handy, das einschläft, oder ein geschlossener Tab ändern nichts. Ein Spiel übersteht Neustart und Update. Sounds und Caller spielt automatisch der Bildschirm der Box, ein Handy nur, wenn es das Spiel gestartet hat und der Bildschirm der Box aus ist (⚙ Einstellungen → Ton: *Spielsounds auf diesem Bildschirm*).
- **Statistik zum Antippen:** Zeitraum (7 oder 30 Tage, ein Jahr, gesamt) und Art (alles, Spiele, Training) wählbar. Das **Trefferbild** zeigt die *Felder* oder *Zahlen* nach Treffern eingefärbt, die *Positionen* jedes Darts und beim *Zielen* die Stelle, an der du für deine Streuung am meisten punktest. Ein Feld oder eine Zahl antippen zeigt Treffer, Anteil, Rang und die Aufteilung in Single, Double und Triple. Nach dem Spiel lässt sich zwischen dem ganzen Spiel und jedem Spieler umschalten.
- **Als Tabelle herunterladen:** In der Statistik lädt *Spiele von …* oder *Alle Spiele* eine CSV-Datei für Excel, Numbers oder LibreOffice – eine Zeile pro Spieler und Spiel mit Datum, Ergebnis, Platz, Legs, Schnitt, Checkout-Quote, 180ern usw.; auf Deutsch mit `;` und Dezimalkomma, damit Excel sie direkt in Spalten öffnet. Turniere lassen sich genauso herunterladen.
- **Trainer:** ein persönlicher Trainer für jeden Spieler. Er misst dein Niveau objektiv – über den *Leistungstest* (zehn Minuten, immer gleich) und jeden Dart mit bekanntem Ziel aus Trainings und Spielen – auf derselben Skala wie die Computer-Gegner, getrennt nach Scoring und Doppeln, mit 95-%-Bereich. Er schlägt immer die nächste Übung mit passenden Einstellungen und einem Ziel knapp über deinem Niveau vor und meldet eine Verbesserung erst, wenn sie größer ist als die normale Schwankung. Minuten pro Übung, Schwerpunkt und Zielniveau werden pro Spieler auf der Box gespeichert. **Präzision:** Du bekommst ein Ziel (fest oder jede Aufnahme ein neues zufälliges Triple, Doppel oder Feld), und das Board misst, wie viele Millimeter jeder Dart neben der Mitte des Felds landet – 10 Punkte bis 5 mm, für alle weiteren 5 mm einer weniger. Danach zeigt ein vergrößertes Ziel deine Streuung, wohin deine Darts abdriften (*5 mm zu weit außen*) und welchem Niveau das entspricht; die gemessenen Abstände fließen direkt in dein Niveau ein. Unter *Alle Übungen* lässt sich jede Übung, passend zu deinem Niveau, auch selbst starten. **Wohin zielen:** eine Heatmap des Boards für deine Streuung zeigt, wo ein Dart im Schnitt die meisten Punkte bringt – bei enger Gruppierung die T20, bei größerer Streuung die T19 oder die Gegend links vom Bull.
- **X01-Hilfen:** Ist kein Finish mehr möglich, zeigt der Hinweis den Stellwurf für einen guten Rest (z. B. 61 mit einem Dart: *25 → 36*). Optional (im Setup einschaltbar, standardmäßig aus): **Ausbullen** – vor dem ersten Leg wirft jeder einen Dart aufs Bull, wer am nächsten dran ist, beginnt – und ein **Handicap (fairer Start)**: Schwächere starten niedriger, passend zum gemessenen 3-Dart-Schnitt; jeder Startwert lässt sich ändern.
- **Persönliche Bestleistungen:** höchste Aufnahme, höchstes Finish, bestes 501-Leg, bester Schnitt, Bob's 27 u. a. – mit Datum in der Statistik, gefeiert im Spiel, sobald du eine knackst. Im Trainer: heutige Darts gegen ein Tagesziel und deine Serie in Tagen.
- **Liga:** Elo-Tabelle wie beim Büro-Tischtennis. Jedes Spiel kann ein Ligaspiel sein, auch mit drei oder mehr Spielern: Es zählt als Duell zwischen je zweien nach Platzierung. Nach dem Sieger kann um die weiteren Plätze weitergespielt werden (*Weiterspielen um Platz 2*); nicht ausgespielte Plätze zählen nicht gegeneinander. Wer am Board ist, wird angetippt; bei vier Spielern stellt die Tabelle die Teams (**1. & 4. gegen 2. & 3.**) und zeigt Siegchance und Punkte. Dazu Form, Serien, Duos, Duelle, Monatswertung (Spieler des Monats, bester Schnitt, meiste 180er, höchstes Finish) und Saisons: *Neue Saison starten* setzt alle Wertungen auf 1000 zurück, alte Saisons bleiben einsehbar.
- **Turniere:** K.-o.-System, Jeder gegen jeden oder Gruppen mit anschließender K.-o.-Runde, für 3 bis 32 Spieler (auch Computer-Gegner). Die Reihenfolge ist die Setzliste (*Auslosen* mischt sie), bei ungerader Zahl bekommen die Gesetzten ein Freilos. Die Box führt Turnierbaum und Gruppentabellen und startet das nächste Spiel per Tipp; Ergebnisse kommen aus den gespeicherten Spielen, ein zurückgenommenes Spiel korrigiert also auch das Turnier. Spiele zweier Computer-Gegner lassen sich *sofort auswerten*. Optional Ausbullen vor jedem Spiel.
- **Ruhebildschirm:** Spielt ein paar Minuten niemand, zeigt der Bildschirm der Box Uhrzeit, laufendes Turnier, letzte Ergebnisse, Ligatabelle, Hausrekorde und wer heute geworfen hat. Ein Tippen oder ein Dart ins Board holt das Playroom zurück. Auf der Box nach 3 Minuten an, auf Handys aus; ⚙ Einstellungen → Anzeige.
- **Als App aufs Handy:** Hub und Playroom lassen sich als Icon auf den Startbildschirm legen – Android: Chrome ⋮ → „Zum Startbildschirm hinzufügen“, iPhone: Safari Teilen → „Zum Home-Bildschirm“ (öffnet dort im Vollbild).
- **Netzwerk im Hub:** Kabel und WLAN auf einen Blick (Adressen, WLAN-Signal, Kanal, Geschwindigkeit), **Datenverbrauch der Box** (heute, Monat, 30 Tage, pro Tag/Stunde als Diagramm), **feste IP-Adresse** und eigene DNS-Server je Verbindung – mit 2 Minuten Zeit zum Bestätigen, sonst kommen die alten Einstellungen zurück –, und auf Wunsch **WLAN aus, solange ein Kabel steckt**.
- **Box zurücksetzen** (Hub → System): Ergebnisse und Statistik, Spieler, Datenverbrauch-Zähler und auf Wunsch auch die Backups löschen – mit `RESET` bestätigen, vorher wird ein Backup gemacht, *Rückgängig* holt alles zurück. Per SSH: `sudo dartbox-ctl reset` / `sudo dartbox-ctl reset-undo`.
- **Bildschirm ohne WLAN am Kabel:** Die Box gibt ihr WLAN-Internet über den Netzwerkanschluss weiter. Ein Bildschirm (oder jedes andere Gerät) per Kabel direkt an der Box bekommt per DHCP eine Adresse, öffnet den Hub unter `http://10.43.0.1/` und erreicht Autodarts über die Box.
- **Board-Panel im Playroom:** Board-Chip oben rechts antippen – Live-Kamerabild, Status, Kalibrierung je Kamera und direkt **Zurücksetzen**, **Kalibrieren**, Erkennung starten/stoppen, Kameras neu starten.
- **Die Box passt aufs Board auf:** Darts erscheinen sofort (Live-Verbindung zum Board Manager). Hängt das Darts-Ziehen 10 s auf dem leeren Board, setzt die Box es selbst zurück; sieht das Board eine Minute lang eine Hand, obwohl sich nichts bewegt, warnt sie und startet die Erkennung einmal neu (leeres Board, kein Spiel offen). Warnungen auch bei einer Kamera ohne Bild und wenn mehr als ein Fünftel der letzten 100 Darts von Hand korrigiert wurde (dann: kalibrieren). `BOARD_AUTO_FIX=0` schaltet das automatische Beheben ab.
- **Caller mit natürlicher Stimme** („Hundertachtzig!“, „Anna, du brauchst 32.“), Jubel-Effekte, Töne, Dartboard-Ansicht – alles einzeln abschaltbar. Stimme wählen und Probe hören: ⚙ Einstellungen → Caller. Weitere Stimmen: `CALLER_VOICES_EXTRA` in `/etc/dartbox/dartbox.conf`, dann Installer erneut ausführen.
- **Online-Updates** mit Versionshinweisen, Selbsttest und automatischem Zurückrollen.

## Installation

**Am einfachsten: das Installations-Image.** Jedes [Release](https://github.com/ChrisRich3105/dartbox/releases/latest) enthält `dartbox-<version>-amd64.iso` – der offizielle Debian-Installer mit eingebautem Dartbox, ganz ohne Kommandozeile:

1. ISO auf einen USB-Stick schreiben (z. B. mit [balenaEtcher](https://etcher.balena.io/)).
2. **Netzwerkkabel** anstecken, den PC vom Stick starten (beim Wyse **F12**) und **Install Dartbox** wählen.
3. ⚠️ **Die erste interne Festplatte wird gelöscht** (nie der Stick). Der PC installiert sich selbst und **schaltet sich nach einigen Minuten aus** – Stick abziehen und wieder einschalten.
4. Der erste Start schließt die Einrichtung selbst ab (ca. 10–20 Minuten, Internet nötig) und startet dann in Dartbox. Danach weiter mit Schritt 3 unten (Autodarts verbinden).

Die Box hat den Benutzer `darts` mit dem Startpasswort `dartbox` (beim ersten Login muss ein neues gewählt werden), kein Root-Login. Eigene Images (Benutzer, Sprache, Zeitzone): `bash image/build-iso.sh --help`.

**Oder manuell:**

1. **Debian 12 oder 13 (amd64, „netinst“)** installieren. Wichtig im Installer:
   - *Root-Passwort*: **leer lassen** (zweimal Enter). Dann darf dein Benutzer `sudo` – das macht alles Weitere einfacher. Wer eines setzt, nimmt unten Weg B.
   - *Benutzer*: z. B. `darts`.
   - *Softwareauswahl*: *Debian desktop environment* und *GNOME* **abwählen**, *SSH-Server* und *Standard-Systemwerkzeuge* **anwählen**. SSH vergessen? Kein Problem, Dartbox installiert es in Schritt 2 mit – bis dahin direkt an der Box arbeiten.
2. An der Box als dein Benutzer anmelden (oder per `ssh darts@ip-der-box`; die IP zeigt `hostname -I`). Ein minimales Debian hat noch kein `curl`, das kommt zuerst.
   Unsicher, welcher Weg? `sudo true` eingeben: klappt es → Weg A, meldet es „nicht in der sudoers-Datei“ → Weg B.

   **A – dein Benutzer darf sudo** (Root-Passwort leer gelassen):
   ```bash
   sudo apt install -y curl
   curl -fsSL https://raw.githubusercontent.com/ChrisRich3105/dartbox/main/get.sh | sudo bash
   ```
   **B – Debian mit Root-Passwort:** mit `su -` root werden (fragt das **Root**-Passwort), als root installieren und deinen Benutzer mit `--user` angeben:
   ```bash
   su -
   apt install -y curl
   curl -fsSL https://raw.githubusercontent.com/ChrisRich3105/dartbox/main/get.sh | bash -s -- --user darts
   exit
   ```
   (`darts` durch deinen Benutzernamen ersetzen.) Danach darf auch dein Benutzer `sudo` – einmal ab- und wieder anmelden.

   Das dauert 10–20 Minuten und installiert alles – auch SSH-Server, Autodarts-Client und Caller-Stimmen. Am Ende steht, was noch zu tun ist.
3. **Autodarts einmalig verbinden:** ab- und wieder anmelden, dann `autodarts` starten – es öffnet eine Textoberfläche im Terminal (nicht die Webseite) –, dort anmelden/Board verknüpfen und im Bereich **Service** den Dienst installieren.
4. `sudo reboot`

**Sprache:** folgt dem Browser. Für die ganze Box fest auf Deutsch: in `/etc/dartbox/dartbox.conf` `LANGUAGE=de` setzen. Pro Gerät: Playroom → ⚙ Einstellungen → Sprache.

## Zurück in den Einrichtungsmodus

| So | Wirkung |
|---|---|
| **Power-Taste 3×** | Einrichtungs-Hotspot (gespeicherte WLANs bleiben) |
| **Power-Taste 5×** | Alle WLANs vergessen → Hotspot |
| Power-Taste 1× | Sauber herunterfahren |
| USB-Stick mit leerer Datei `dartbox-reset` | Alle WLANs vergessen → Hotspot |
| USB-Stick mit `dartbox-wifi.txt` (`SSID=…` / `PASSWORD=…`) | Direkt mit diesem WLAN verbinden |

## Updates

Neue Versionen erscheinen im Hub unter **System** mit den Neuigkeiten. **Update** installiert sie: vorher ein Backup, danach ein Selbsttest – schlägt etwas fehl, geht die Box automatisch auf die alte Version zurück. **Zurückrollen** geht jederzeit von Hand.

## Hilfe

| Problem | Lösung |
|---|---|
| Box nach fester IP nicht mehr erreichbar | Ohne Bestätigung kommen nach 2 Minuten die alten Einstellungen zurück (auch nach einem Neustart). Sonst: Power-Taste 5× (oder USB-Stick mit `dartbox-reset`) – vergisst die WLANs **und** stellt das Kabel wieder auf automatisch. |
| `curl: Kommando nicht gefunden` | Minimales Debian ohne curl: `sudo apt install -y curl` (Weg A) bzw. als root `apt install -y curl` (Weg B). |
| „nicht in der sudoers-Datei“ | Debian wurde mit Root-Passwort installiert: Weg B nehmen (`su -`, Root-Passwort). Nach der Dartbox-Installation darf dein Benutzer sudo (neu anmelden). |
| `ssh: … Connection refused` | Bei der Debian-Installation fehlte *SSH-Server*. An der Box: `su -c "apt install -y openssh-server"` (oder mit `sudo`) – oder einfach Dartbox installieren, das bringt ihn mit. |
| Board Manager `:3180` nicht erreichbar | Autodarts-Dienst fehlt: `autodarts` starten → in der Terminal-Oberfläche **Service** → installieren. |
| Board hängt beim Darts-Ziehen / muss kalibriert werden | Im Playroom den Board-Chip antippen → **Zurücksetzen** bzw. **Kalibrieren** (vorher Darts ziehen). |
| `dartbox.local` geht nicht | IP-Adresse nehmen, oder mit Schrägstrich tippen: `dartbox.local/`. Bei einer FRITZ!Box klappt meist auch `http://dartbox/`. |
| Kein Ton am Fernseher | Playroom → ⚙ Einstellungen (Töne/Caller an, Lautstärke), Ton am TV über HDMI/DP prüfen, nach der Installation einmal neu starten. |

## Unterstützen

Dartbox ist kostenlos und Open Source. Wenn es dir gefällt: [☕ Spendier mir einen Kaffee](https://www.buymeacoffee.com/chrisrich3105)
