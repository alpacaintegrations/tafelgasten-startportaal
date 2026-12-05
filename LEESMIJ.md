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

## Online zetten (Railway)
1. Railway: New Project, Deploy from GitHub repo, kies `tafelgasten-startportaal`.
2. Variables: `AIRTABLE_TOKEN` (verplicht online: zonder token gaan wijzigingen bij elke herstart verloren). Optioneel `BRANDFETCH_CLIENT_ID` (gratis via developers.brandfetch.com, voor betere logo's) en `PORTAAL_WACHTWOORD`: dan vraagt de browser om een wachtwoord (gebruikersnaam maakt niet uit).
3. Settings, Networking: Generate Domain.

## Let op
- Er zit nog geen Microsoft-login op. "Bekijk als" is tijdelijk om beide weergaven te testen. Zonder `PORTAAL_WACHTWOORD` kan iedereen met de link alles zien en aanpassen.
- Zoekmachines worden geweerd (noindex), maar dat is geen beveiliging.
- Logo's komen automatisch van de website achter de link (eerst Brandfetch als `BRANDFETCH_CLIENT_ID` is ingevuld). Staat de app op een ander domein dan het merk, vul dan bij Bewerken 'Logo ophalen van' in (bijv. mailblue.nl). Een eigen logo uploaden kan ook.
- Screenshots en logo's: maximaal 5 MB per bestand, png, jpg, gif of webp.
