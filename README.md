# HeimspielRadar Monorepo

> **Live:** [**heimspielradar.app**](https://heimspielradar.app)  
> **API:** [**api.heimspielradar.app**](https://api.heimspielradar.app)  
> Entdecke Amateur-Basketballspiele in deiner Nähe auf einer interaktiven Karte mit Hallen-Navigation, Kiosk-Infos und Offline-Fähigkeit.

Ein modernes Fullstack-Monorepo auf Basis von **Nx**, mit einem **Nest.js**-Backend und einem **React 19 (Vite)** Frontend (PWA). Die native Mobile App befindet sich im dedizierten Repository [**heimspielradar/HeimspielRadar-mobile**](https://github.com/heimspielradar/HeimspielRadar-mobile).

---

## 📁 Projektstruktur

```text
heimspielradar/
├── apps/
│   ├── backend/             # Nest.js API-Server (Port 3000, Prefix: /api) mit Drizzle ORM
│   └── frontend/            # React 19 + Vite PWA (Karten- & Listenansicht, Offline-Fähig)
├── libs/
│   └── shared-types/        # Geteilte TypeScript-Typen & Logik (@heimspielradar/shared-types)
├── docs/                    # Architekturentscheidungen (ADRs), Deployment- & Setup-Guides
├── nx.json                  # Nx-Monorepo Konfiguration
└── package.json             # NPM-Skripte & Abhängigkeiten
```

---

## 🚀 Architektur-Highlights & Features

### 1. Offline-Fähigkeit & Instant Masterpool (PWA)
- **Zero-Latency In-Memory Filtering:** Nach Standorterfassung (GPS oder Stadtsuche) lädt die Web-App im Hintergrund automatisch einen **50-km-Masterpool für bis zu 4 Wochen** (~1.700 Spiele, ~250 KB gzipped).
- **Synchrones Umschalten:** Standardfilter wie *Heute*, *Morgen*, *Dieses Wochenende*, *Nächstes Wochenende*, Ligen- und Umkreisfilter werden lokal über `evaluateMatchesQuery` ohne Ladebalken und mit 0 ms Latenz berechnet.
- **Service Worker & Cache-API:** Über Workbox (`NetworkFirst` mit 5s Timeout für `/api/matches*`, `/api/leagues*` und `/api/teams*`, `NetworkOnly` für Live-Boxscore-Sync-Status) liefert die App online immer aktuelle Such- und Statistikdaten, während Spieldaten im Cache (`api-matches-v2`, `api-leagues-v2`, `api-teams-v1`) für Hallen und Funklöcher voll offline-fähig bleiben (inklusive subtiler Offline-Status-Pill).
- **Offline-Queue & Auto-Sync für Kiosk- & Halleninfos:** In Hallen ohne Empfang erfasste Meldungen (`KioskSubmissionModal`) werden persistent in `localStorage` (`heimspielradar:kiosk-queue:v1`) zwischengespeichert und dedupliziert:
  - Optimistisches „Info ausstehend (Offline)“-Badge auf Match-Kacheln und im Hallen-Overlay.
  - Automatischer sequenzieller Hintergrund-Abgleich bei Verbindungsrückkehr (`online`-Event, App-Start oder `visibilitychange`) mit Bestätigungs-Toast.
  - Einsicht, Synchronisation und Löschen ausstehender Meldungen direkt in der Einstellungsseite (`/settings`).

### 2. Request Throttling & DDoS-Schutz
- **Cloudflare Edge Protection:** Cloudflare WAF fängt DoS-Spitzen an der Edge vor dem Server ab.
- **Tiered NestJS Rate-Limiting:**
  - Standard API-Limit: 60 Req / Min
  - Teams Typeahead: 120 Req / Min
  - Kiosk-Meldungen: 5 Req / 10 Min (Spam-Schutz)
- **Cloudflare Client-IP:** Echte IP-Erkennung über `cf-connecting-ip` und aktivierten `trust proxy`.

### 3. Selbstgehostetes Deployment & Datenbank
- **Server:** Läuft produktiv und energiesparend auf einem Raspberry Pi via Docker Compose hinter Cloudflare.
- **Datenbank:** PostgreSQL via **Drizzle ORM** (keine Abhängigkeit mehr von proprietären Cloud-Diensten wie Neon oder Render).

### 4. Hardwarebeschleunigte Vektorkarte & Deep Module (`useMapViewModel`)
- **MapLibre GL & OpenFreeMap:** Hardwarebeschleunigter WebGL-Vektor-Renderer mit butterweichen 60fps-Pan/Zoom-Gesten, dynamischem Pitch, gestochen scharfen Hallen- und Straßennamen, **„In diesem Bereich suchen“-Chip** nach Pan/Zoom, aufgeräumter Marker-Hierarchie (inkl. `🔥 N` Heimspieltag-Marathon-Badges & Fokus-Halo), 2-Stufen Hallen-Sheet (`VenueModal`), Google-Maps-Stil Mobile Floating Overlay + 5-Tab `MobileBottomNav` sowie optionalem **Dark-Mode-Kartenstil** (`styles/dark` in `/settings` umschaltbar) (ADR-0003). Keine API-Keys oder externe Kosten.
- **Deep Module `useMapViewModel`:** Zentraler Hook kapselt Koordinatenvalidierung, chronologische Venue-Gruppierung, dynamisches Mercator-Pixel-Clustering, GeoJSON-Suchradiuskreise und Bounding-Box-Fokussierung (`teamQuery`), wodurch der Karten-View-Adapter deklarativ und hochgradig wartbar bleibt.

### 5. Deep Module Routing (`AppRouter`), History-Backed Overlay Dismissals & Kompaktes Settings-Hub
- **Deep Module `AppRouter` (`apps/frontend/src/router/`):** Kapselt deklaratives Routing, Pfad-Parsing (`/`, `/leagues`, `/leagues/:id`, `/leagues/:id/teams/:teamId`, `/settings`, `/settings/notifications`, `/settings/storage`, `/settings/system`, `/matches/:id`, `/story`, `/story/:id`, `/admin`), Browser-History-Synchronisation und Overlay-Stack-Management hinter einem kompakten Interface (`useRouter`, `useOverlay`).
- **History-Backed Overlay Dismissals (LIFO Stack):** Öffnen von Bottom-Sheets (`VenueModal`), mobilen Filter-Drawern (`FilterBar`), dem Navigations-Drawer oder Dialog-Modals pusht transiente History-States. Beim Betätigen der Android-Hardware-Zurück-Taste oder Browser-Zurück-Geste wird das oberste Overlay sanft zur Basiskarte zurückgeschoben, anstatt die Anwendung zu schließen oder die Seite zu verlassen.
- **Globaler App-Header & Navigation Drawer:** Einheitliche Navigationsleiste über alle Routen mit Branding, kontextueller Zurück-Navigation und tastaturbedienbarem Slide-over Drawer (`Escape`, Backdrop-Dismiss, automatische Routenschließung).
- **Kompakter Settings-Hub (`/settings`) & Dedizierte Sub-Views:** Einzeilige Direkt-Optionen (Erscheinungsbild mit Segmented-Pill, Standard-Ansicht, Suchradius-Kreis und App-Installation) gebündelt in einer kompakten Card sowie drei dedizierte Drill-Down Sub-Views:
  - `/settings/notifications`: Web-Push Berechtigungsstatus, Spiel-Erinnerungen verwalten und `.ics`-Kalenderexporte.
  - `/settings/storage`: Detaillierte Speicherbelegung (Kombination aus `navigator.storage.estimate()`, LocalStorage und Cache Storage), Offline-Cache leeren und ausstehende Kiosk-Meldungen verwalten.
  - `/settings/system`: Vollständige System- & Diagnosedaten (Versionsstände, Commits, Backend-Uptime, DBB-Sync und Client-Kontext) in einer direkt geöffneten Ansicht mit 1-Klick Markdown-Export.

### 6. System / Light / Dark Theme Switcher & Zero-FOUC
- **3-stufige Theme-Auswahl:** Nutzer können unter `/settings` zwischen **System** (folgt OS `prefers-color-scheme`), **Hell** (Light Mode) und **Dunkel** (Dark Mode) wählen. Standardwert bei Erstaufruf ist `system`.
- **Zero-FOUC (Flash of Unstyled Content):** Ein synchrones Inline-Script in `index.html` wertet `localStorage` (`heimspielradar:theme`) und Media-Queries vor dem First-Paint aus und setzt die `.dark`-Klasse sowie dynamische `<meta name="theme-color">` Tags ohne sichtbares Flackern.
- **Semantische Theme-Tokens & Karten-Harmonisierung:** Alle Modals, Bottom-Sheets, Dialoge, Badges und Map-Bedienelemente (`maplibregl-ctrl-group`) passen sich nahtlos an das gewählte Theme an, während Kartentiles für maximale Lesbarkeit von Hallen und Straßen unverändert hell bleiben.

### 7. Umfassende System- & Diagnose-Statistiken
- **Vier Diagnose-Kategorien:** Im ausgebauten Bereich „System & Diagnose“ auf der `/settings`-Seite sowie im `AdminDashboard`:
  1. *Versionen & Commits:* Unabhängige Versionen von Frontend & Backend, 7-stellige Git-Commit-SHAs, klickbare GitHub-Commit-Links sowie automatische Version-Mismatch-Erkennung bei veraltetem PWA-Cache.
  2. *Build- & Laufzeit-Infos:* Frontend Build-Zeitstempel (`builtAt`), Backend-Laufzeit (`uptimeSeconds`) und Live-API-Ping-Latenz in `ms`.
  3. *PWA- & Daten-Pool Status:* Service-Worker-Status (`Aktiv`, `Update bereit`, `Inaktiv / Dev`), Netzwerkstatus (`Online` / `Offline`), 50-km-Masterpool-Cache-Füllstand und letzter DBB-Sync.
  4. *Client-Kontext:* Karten-Engine (MapLibre GL), Theme-Modus, Viewport-Auflösung und Standort-Quelle (GPS, Stadtsuche, Standard) mit Suchradius.
- **1-Klick „Debug-Info kopieren“:** Exportiert alle Diagnose-Werte als sauberen Markdown-Block direkt in die Zwischenablage für strukturierte Fehlerberichte.

### 8. Web-Push Notifications (VAPID) für Tip-Off-Reminder & Spielverlegungen
- **Zero-Config VAPID-Key-Management:** 3-stufiger Fallback beim Backend-Start: (1) Environment-Variablen `VAPID_PUBLIC_KEY` & `VAPID_PRIVATE_KEY`, (2) Datenbanktabelle `system_settings`, (3) automatische Generierung eines P-256 EC-Keypairs bei Erststart mit permanenter Persistierung in `system_settings`.
- **Echte Hintergrund-Zustellung & Cold-Start Wakeup:** Synchroner Service Worker Push-Handler auf Zeile 1 von `sw.js` (ohne asynchronen AMD-Loader-Wrapper) und RFC 8030 High-Urgency Header (`Urgency: high`) garantieren sofortige Push-Zustellung und Thread-Wakeup auch bei beendeter PWA. Beim Antippen wird direkt die Spiel-Detailansicht (`/matches/:id`) fokussiert.
- **Geplante Tip-Off-Reminder:** NestJS-Cronjob (alle 5 Minuten, Zeitzone `Europe/Berlin`) für Erinnerungen `1h`, `2h` vor Spielbeginn oder `1d` am Vorabend um 18:00 Uhr. Gated über `ENABLE_CRON_SYNC` / `DISABLE_CRON` gegen Doppel-Ausführung im Multi-Container-Setup (`heimspielradar-api` vs. `heimspielradar-admin`).
- **Echtzeit-Meldung bei Spielverlegungen:** Automatische Push-Zustellung bei Termin-, Anwurfzeit- oder Hallenänderungen im DBB-Sync (`ScraperService`) mit intelligentem Snapshot-Vergleich und Zurücksetzen des Erinnerungs-Status bei Verschiebung in die Zukunft.
- **Team Auto-Push (`team_push_subscriptions` & `team_push_deliveries`):** Nutzer können pro gefolgtem Team über ein Glocken-Popover (`🔔`) automatische Tip-Off-Erinnerungen (`1h`/`2h`/`1d`), Verlegungs-Alerts und sofortige **Endergebnis-Pushes** (mit 7-Tage-Anti-Spam-Guard und Deduplizierung gegen Einzelspiel-Reminder) für alle Liga- und Pokalspiele aktivieren und unter `/settings/notifications` verwalten.
- **Auto-Pruning:** Automatisches Bereinigen abgelaufener Abonnements bei Push-Service HTTP `404` / `410`.

### 9. Moderations- & Submissions-Lifecycle (`SubmissionsModule`)
- **Entkoppelte Submissions-Architektur:** Crowd-gesourcte Kiosk-, Eintritts- und Hallenmeldungen laufen über das dedizierte `SubmissionsModule` (`/api/submissions`), getrennt vom reinen Match-Query-Service (`MatchesService`).
- **One-Click Moderation & Benachrichtigung:** Automatische Moderations-Alerts an Moderatoren via Telegram mit 1-Klick Token-Freigabe (`/api/submissions/:id/approve` bzw. `/reject`) und direkter Freischaltung geprüfter Infos.

### 10. Dedizierte Administration & Kurations-Seam (`AdminModule`)
- **Entkoppelte Administration:** Featured-Matches-Kuration, manueller Sync-Trigger (`/api/admin/sync/trigger`), Failure-Retry, Top-Match-Berechnung und Systemstatus (`/api/admin/status`) sind vollständig im dedizierten `AdminModule` (`apps/backend/src/app/admin/`) gekapselt.
- **Saubere DI & Auth-Seam:** `AdminController` nutzt standardisierte NestJS-Constructor-DI ohne manuelle Fallback-Instantiierung; administrative Token-Validierung ist in `admin-auth.util.ts` isoliert. Das Daten-Ingestion-Modul (`ScraperModule`) ist auf DBB-Client, Nominatim-Geocoding und Scheduler getrimmt.

### 11. PWA Install-UX, App-Shortcuts, Homescreen-Badge & iOS Safe-Area
- **App-Shortcuts (Quick Actions):** Long-Press auf das Homescreen-Icon öffnet direkte Einstiegspunkte:
  - *Spiele heute* (`/?date=today`)
  - *Dieses Wochenende* (`/?date=weekend`)
  - *Listenansicht* (`/?view=list`)
  - *Story Generator* (`/story`)
  - URL-Query-Parameter (`?date=...`, `?view=...`) werden beim App-Start synchron ausgewertet und überschreiben gespeicherte Filter.
- **Dezentes PWA-Install-Banner:** Erscheint ab dem 2. Besuch (`visitCount >= 2`) im Hauptscreen mit direktem Install-Trigger auf Chromium/Desktop bzw. kompakter Anleitung auf iOS Safari („Teilen ➔ Zum Home-Bildschirm“).
- **Homescreen App-Badging (`navigator.setAppBadge`):** Die Anzahl der aktiven Spiel-Erinnerungen wird synchron auf dem Homescreen-App-Icon angezeigt und beim Speichern, Entfernen oder automatischen Prunen abgelaufener Spiele aktualisiert.
- **iOS Standalone & Safe-Area Support:** Vollständige Unterstützung für Dynamic Island, Notch und Home-Indicator (`viewport-fit=cover`, `black-translucent` Status-Bar, Safe-Area CSS-Utilities) bei Beibehaltung der `100dvh`-Viewport-Invariante.
- **Periodischer Service-Worker-Update-Check:** Überwachung auf Tab-Fokus (`visibilitychange` zu `visible`) und stündliches Intervall für automatisches Nachladen neuer Deployments bei dauerhaft geöffneten Homescreen-PWAs.

### 12. Ligen & Stats Hub, Liga-Dashboard & Team-Detailseite (`/leagues`)
- **Liga-Hub (`/leagues`):** Neuer Hauptmenüpunkt „Ligen & Stats“ mit kombinierter Liga- und Teamsuche (`GET /api/leagues?q=...`), Kaskaden-Filtern (Verband, Geschlecht, Altersklasse, Spielklasse), gepinnten **Favoriten-Ligen** & **Zuletzt angesehen** (`localStorage`) sowie **„Ligen in meiner Nähe“** auf Basis des aktiven Radar-Standorts (PostGIS `ST_DWithin`).
- **Liga-Dashboard (`/leagues/:id`, `GET /api/leagues/:id/dashboard`):**
  - **Tabelle & Charts:** Klassische Ligatabelle mit `Gesamt / Heim / Auswärts`-Umschalter, Spitzengruppe-/Abstiegszonen-Indikator und Form-Badges (letzte 5 Spiele W/L) sowie 4 interaktive **Recharts**-Visualisierungen (Offense vs. Defense Quadrant, Tabellenplatz-Verlauf, Liga Scoring-Mix 2er/3er/FW, Heim- vs. Auswärts-Korbdifferenz) mit Dark-/Light-Mode-abgestimmten Tooltips.
  - **Spielplan & Ergebnisse:** Kompletter Saisonspielplan nach Spieltag gruppiert mit Filtern (*Alle / Gespielt / Kommend* & Team-Filter).
  - **Spieler / Liga-Leader (`GET /api/leagues/:id/players`):** Sortierbarer Liga-Spielervergleich mit Kategorie-Pills (PPG, PTS, EFF, 3PM/Sp, 3PM, FW%, PF + dynamisch REB/AST/STL bei Voll-Scouting), Suche, Team- & Mindestspiele-Filter, Top-3-Podium, dynamischem **Recharts** Top-10 Vergleichsdiagramm und Cold-Start-Fortschrittsbalken.
  - **Team-Stats & H2H:** On-Demand gecachte DBB-Team-Wurfstatistiken (`GET /rest/competition/teamstatistic/id/{ligaId}`, 45-Minuten-Cache), interaktiver H2H-Direktvergleich zweier Teams und Kreuztabelle.
  - **Tabellenrechner & Restprogramm-Simulator (`/leagues/:id?tab=simulator`):** Deterministische DBB-Tie-Breaker-Engine in `libs/shared-types` (`league-simulator.ts`) mit 1-Klick-Tipps, optionalen exakten Ergebnissen, 1-Klick Auto-Fill via `computeMatchPrediction`, Platz-Delta (`▲`/`▼`), Best-/Worst-Case-Endplatz-Spanne, Restprogramm-Schwierigkeit (*Strength of Schedule*) und teilbarem URL-Szenario (`?sim=...`).
- **Team-Detailseite (`/leagues/:id/teams/:teamId`, `GET /api/leagues/:id/teams/:teamId` & `/roster`):** Rang, Bilanz, Formkurve, Heim-/Auswärts-Split, **Recharts** Win/Loss-Margin-Chart, Kader-Scoring-Anteile, dynamisches Team-Profil-Radar (5 Standard-Achsen / 8 Voll-Scouting-Achsen), dichte Kader-Statistiktabelle (inkl. 0-Punkt-Spieler & DSGVO-Sammelzeile für anonymisierte Spieler) und Team-Spielplan.
- **Spieler-Drawer (`GET /api/leagues/:id/players/:personId`):** Slide-over-Detailprofil mit Saison-KPIs, **Recharts** Game-by-Game Punkteverlauf, Scoring-Breakdown-Donut (2er/3er/FW), Liga-Perzentil-Ranking (`0–99%`), vollständigem Game-by-Game-Log und Direktlink ins Vollprofil.
- **Spieler-Hub, Profile & Vergleichs-Lab (`/players`, `/players/:personId`, `/players/compare`):** Neuer Hauptmenüpunkt „Spieler“ mit globaler Spielersuche (`GET /api/players`), sortierbarem Leaderboard, `⭐ Meine Spieler`-Merkliste (`localStorage`), 1-Klick „Liga-Boxscores nachladen“ (`POST /api/players/sync-league/:leagueId`), wettbewerbsübergreifenden Spieler-Profilseiten (`GET /api/players/:personId`) mit Wettbewerbs-Pills (Liga + Pokal), Saison-Highlights und Recharts-Charts sowie einem **Spieler-Vergleichs-Lab** für bis zu 4 Spieler (`/players/compare?ids=...`) mit globalem Compare-Tray, Bestwert-Tabelle, Multi-Spieler-Radar-Overlay & Scoring-Mix-Balkenchart.
- **Boxscore-Sync-Queue (`BoxscoreSyncService`):** Eigene deduplizierte FIFO-Queue-Lane in `sync_runs` (`syncType: 'boxscores'`, Status `queued` → `running` → `success | partial | error`) und `sync_failures` (`entityType: 'boxscore'`) – blockiert weder Bulk-Syncs noch sendet sie Telegram-Spam; abgeschlossene Boxscores werden dauerhaft in `match_player_stats` + `matches.quarter_scores` gecacht und im täglichen Delta-Sync für bereits besuchte Ligen automatisch nachgezogen.
- **Spiel-Detailseite (`MatchDetailView` `/matches/:id`, `GET /api/matches/:id/stats`) & App-weite Verlinkung:**
  - *Gespielte Spiele:* Viertelstände (`Q1–Q4` + `OT`) mit **Recharts** Führungsverlauf („Lead Worm“), Team-Stat-Vergleich (Butterfly/Tornado), Top-Performer-Chart und klassische Heim-/Gast-Boxscore-Tabellen (inkl. *„Anonymer Spieler“* und Direktklick in den Spieler-Drawer).
  - *Kommende Spiele:* Kompakte **Pre-Game Match-Preview** mit Tabellenplätzen, Form-Badges (letzte 5 Spiele), Saison-Siegquoten-Vergleich und H2H-Saisonbegegnungen sowie der integrierte **Next-Opponent Scouting Brief** (`#scouting`, auch direkt über die „Nächster Gegner“-Card auf `/teams/:teamId` erreichbar) mit Top-Gefahrenspielern, Viertel-Mustern, automatischen Gameplan-Hinweisen, 1-Klick WhatsApp-Text-Export, 1080×1350 PNG-Scouting-Card und A4-Druck-/PDF-Ansicht.
  - *Interne Deep-Links:* Liga-Badge & Trophy-Button (`MatchTile`, `MatchQuickActions`, `MatchDetailView`) navigieren direkt zu `/leagues/:id`, Teamnamen zu `/leagues/:id/teams/:teamId` und Boxscore-Actions bei gespielten Spielen zu `/matches/:id#boxscore`; externe `basketball-bund.net`-Links bleiben als Sekundärlinks erhalten.
- **Sync-Hardening:** `ScraperService.syncLeague` bewahrt bestehende `rawData.tabelle`-Tabellen beim wöchentlichen Deep-Sync und aktualisiert unbestätigte Ergebnisse (`confirmed === false`) weiter nach.

---

## 🛠️ Schnellstart & Entwicklung

### 1. Installation
```bash
npm install
cp .env.example .env.local
```

### 2. Lokale Services starten
```bash
# Backend (Port 3000, API: http://localhost:3000/api)
npm run start:backend

# Frontend (Port 4200, Web: http://localhost:4200)
npm run start:frontend
```

> **Native Mobile App:** Die iOS & Android Companion-App wurde in das eigenständige Repository [`heimspielradar/HeimspielRadar-mobile`](https://github.com/heimspielradar/HeimspielRadar-mobile) entkoppelt.

### 3. Quality Gates, Tests & Linting
Vor jedem Commit und Pull Request müssen folgende Gates grün sein:
```bash
npx oxlint                 # Rust-Linter (0 Errors, 0 Warnings)
npm run typecheck          # TypeScript Check für alle Projekte
npm test                   # Unit-Tests
npm run build              # Produktions-Build aller Projekte
npm run release:dry-run    # Nx Release Dry-Run (SemVer & Changelogs)
```

### 4. Unabhängiges Versioning & Changelogs (`nx release`)
Das Projekt nutzt **Nx Release** im unabhängigen Modus (`projectsRelationship: "independent"`), um `apps/frontend` und `apps/backend` getrennt anhand von Conventional Commits (`feat:`, `fix:`, `perf:`, etc.) zu versionieren:
```bash
# Release-Vorschau ohne Git-Tags/Commits:
npm run release:dry-run

# Release ausführen (versioniert manifests, generiert CHANGELOG.md & taggt {projectName}@{version}):
npm run release
```
GitHub Actions: Automatisch oder manuell auslösbar über den Workflow `.github/workflows/release.yml` (`workflow_dispatch` mit optionaler `dry_run`-Option).

---

## 🤖 Scraper Sync & GitHub Actions

Das Projekt enthält einen manuell auslösbaren GitHub-Actions-Workflow (`.github/workflows/scraper-sync.yml`), um DBB-Spieldaten zu synchronisieren.

### Workflow ausführen
```bash
gh workflow run scraper-sync.yml -f verbandId=1 -f backendUrl=https://api.heimspielradar.app
```

---

## 💎 Open Source Transparenz & Kosten

HeimspielRadar ist zu 100% Open Source und gemeinnützig orientiert. Alle Betriebskosten, Einnahmen und Ausgaben werden transparent in [**`TRANSPARENCY.md`**](TRANSPARENCY.md) offengelegt.
