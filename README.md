# Bokhyllan — Personligt bibliotek för flera användare

En modern, lösenordsskyddad webbapplikation där varje användare kan skapa och hantera sitt eget privata bokbibliotek — med fullt stöd för att skilja på olika **upplagor**, ladda upp egna **omslagsbilder** och **skanna streckkoder / ISBN** direkt med mobilen.

## Funktioner

- **Lösenordsskyddad & fleranvändarstöd**: Varje användare registrerar ett eget konto med eget biblioteksnamn och helt isolerad boksamling (och isolerade omslagsbilder). Stöd för valfri `REGISTRATION_CODE` (inbjudningskod).
- **Specifika upplagor**:
  - Sök böcker via **Libris** (svenska utgåvor!), **Open Library** och **Google Books**.
  - Välj exakt vilken upplaga du äger (format, förlag, utgivningsår, språk, sidantal, ISBN-10/13, upplagebeteckning, översättare, illustratör).
  - Kopplar automatiskt ihop flera upplagor av samma bok (`workKey`) så du ser *"Andra upplagor du äger"* på detaljsidan och kan gruppera eller filtrera på fleruplageböcker i galleriet.
- **Egna omslagsbilder**: Dra-och-släpp, välj bildfil eller fota omslaget direkt med mobilkameran. Större bilder skalas ner automatiskt i webbläsaren innan uppladdning. Automatiskt hämtade omslag cachas lokalt på servern.
- **Mobil ISBN-streckkodsskanner**:
  - **Live-kamera** (ZXing EAN-13/EAN-8, kräver HTTPS på mobil).
  - **Skanna från foto** (fungerar även utan live-kamera — flerstegsavkodning med native `BarcodeDetector` + roterad/kontrastförbättrad/beskuren ZXing-fallback).
  - Direktsparande med ett klick eller förifylld upplageväljare.
- **Galleri med kraftfull sökning, sortering & filtrering**:
  - Växla mellan **Gallerivy**, **Listvy** och **Grupperade upplagor**.
  - Instant sökning på titel, författare, ISBN, förlag, upplaga, taggar, hylla och anteckningar.
  - 9 sorteringsalternativ och filtrering på lässtatus, format, språk, skick, hylla/plats, förlag, tagg, utgivningsår och *"Endast böcker med flera upplagor"*.
- **Export**: Exportera hela ditt bibliotek som JSON eller Excel-vänlig CSV.

## Teknisk stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons, `@zxing/browser`
- **Backend**: Node.js 24 LTS, Express, TypeScript, inbyggd `node:sqlite` (WAL-läge, inga externa databas-daemons eller C++-kompileringar)

## Lokal utveckling

Kräver **Node.js >= 22.13** (rekommenderat Node 24 LTS).

```bash
npm install
cp .env.example .env
npm run dev
```

Frontend startar på `http://localhost:5173` och proxyar `/api` till backend på `http://127.0.0.1:3000`.

### Övriga kommandon

```bash
npm run typecheck   # Typkontroll av både frontend och backend
npm test            # Kör API- och enhetstester
npm run build       # Bygger dist/client och dist/server
npm start           # Kör produktionsbygget lokalt
```

## Deployment på Ubuntu-server

Se **[DEPLOY.md](./DEPLOY.md)** för en komplett steg-för-steg-guide (inklusive rekommendation att lagra databasen och uppladdade bilder i `/var/lib/library` utanför repot, systemd-unit, Caddy/Nginx HTTPS-konfiguration, Docker Compose och säkra SQLite-backups).
