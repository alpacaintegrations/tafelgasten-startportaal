# Tafelgasten Startportaal

## Lokaal starten
1. Installeer Node.js (versie 18 of hoger) als je dat nog niet hebt: https://nodejs.org
2. Open een terminal in deze map.
3. Typ `node server.js` en druk op Enter.
4. Open http://localhost:3000 in je browser.

Er hoeft niets geïnstalleerd te worden (geen `npm install`).

## Lokaal of Airtable
- Zonder token draait het portaal op testgegevens in `data/data.json`. Wijzigingen blijven alleen op jouw computer.
- Met Airtable: kopieer `.env.example` naar `.env` en zet bij `AIRTABLE_TOKEN` een Personal Access Token met de scopes `data.records:read` en `data.records:write`, alleen voor de base **Startportaal**. Herstart daarna `node server.js`.
- Onderaan de pagina staat welke van de twee actief is.

## Airtable-base Startportaal (appGIZrbn1Tfg7q4J)
- **Secties**: Naam, Volgorde
- **Apps**: Naam, Sectie, Link, Uitleg, Loom (lijst met video's: titel, uitleg, link; wordt door het portaal beheerd), Screenshots, Logo, Logo-domein, Zichtbaar voor, Volgorde

## Microsoft-login (Entra)
- App-registratie **Startportaal** in de Entra van Tafelgasten, type Web, single tenant.
- App-rollen `Beheer` (mag alles aanpassen) en `Medewerker` (alleen kijken, ziet alleen apps die voor medewerkers zichtbaar staan).
- Bedrijfstoepassing Startportaal: Toewijzing vereist = Ja. Mensen toevoegen via Gebruikers en groepen, met een rol.
- Omleidings-URI's: `http://localhost:3000/auth/callback` en straks `https://<railway-adres>/auth/callback`.
- In `.env`: `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `BASIS_URL`, `SESSIE_GEHEIM`.
- De client secret verloopt (standaard na 6 maanden). Zet een herinnering om op tijd een nieuwe te maken.

## Online zetten (Railway)
1. Railway: New Project, Deploy from GitHub repo, kies `tafelgasten-startportaal`.
2. Variables: alle regels uit `.env` behalve `PORT`, met `BASIS_URL` op het Railway-adres. `AIRTABLE_TOKEN` is verplicht online: zonder token gaan wijzigingen bij elke herstart verloren). Optioneel `BRANDFETCH_CLIENT_ID` (gratis via developers.brandfetch.com, voor betere logo's) en `PORTAAL_WACHTWOORD`: dan vraagt de browser om een wachtwoord (gebruikersnaam maakt niet uit).
3. Settings, Networking: Generate Domain.

## Let op
- Zonder Entra-gegevens draait het portaal zonder login, met "Bekijk als" om te testen. Zet het dan niet online zonder `PORTAAL_WACHTWOORD`.
- Zoekmachines worden geweerd (noindex), maar dat is geen beveiliging.
- Logo's komen automatisch van de website achter de link (eerst Brandfetch als `BRANDFETCH_CLIENT_ID` is ingevuld). Staat de app op een ander domein dan het merk, vul dan bij Bewerken 'Logo ophalen van' in (bijv. mailblue.nl). Een eigen logo uploaden kan ook.
- Screenshots en logo's: maximaal 5 MB per bestand, png, jpg, gif of webp.
