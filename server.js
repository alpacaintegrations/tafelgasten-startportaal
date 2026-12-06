// Tafelgasten Startportaal
// Starten: node server.js  ->  http://localhost:3000
// Zonder AIRTABLE_TOKEN draait hij op het lokale bestand data/data.json.
// Met AIRTABLE_TOKEN (in .env of als omgevingsvariabele) leest en schrijft hij in de Airtable-base Startportaal.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------- .env inlezen (zonder extra pakketten) ----------
const envPad = path.join(__dirname, '.env');
if (fs.existsSync(envPad)) {
  for (const regel of fs.readFileSync(envPad, 'utf8').split(/\r?\n/)) {
    const m = regel.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const PORT = Number(process.env.PORT || 3000);
const TOKEN = process.env.AIRTABLE_TOKEN || '';
const BASE = process.env.AIRTABLE_BASE || 'appGIZrbn1Tfg7q4J';
const MAX_UPLOAD = 5 * 1024 * 1024; // Airtable accepteert max 5 MB per upload
// Optioneel: zet PORTAAL_WACHTWOORD om het hele portaal achter een simpel wachtwoord te zetten
// (tot de Microsoft-login erop zit). Leeg = geen wachtwoord.
const WACHTWOORD = process.env.PORTAAL_WACHTWOORD || '';
// Optioneel: client ID van Brandfetch (gratis, openbaar) voor betere logo's.
const BRANDFETCH = process.env.BRANDFETCH_CLIENT_ID || '';

function wachtwoordOk(req) {
  if (!WACHTWOORD) return true;
  const kop = req.headers.authorization || '';
  if (!kop.startsWith('Basic ')) return false;
  const gegeven = Buffer.from(kop.slice(6), 'base64').toString('utf8');
  const ww = gegeven.slice(gegeven.indexOf(':') + 1);
  const a = crypto.createHash('sha256').update(ww).digest();
  const b = crypto.createHash('sha256').update(WACHTWOORD).digest();
  return crypto.timingSafeEqual(a, b);
}

// ---------- Microsoft-login (Entra) ----------
// Aan zodra ENTRA_TENANT_ID, ENTRA_CLIENT_ID en ENTRA_CLIENT_SECRET gevuld zijn.
// Rollen komen uit de app-rollen 'Beheer' en 'Medewerker' van de app-registratie Startportaal.
const ENTRA = {
  tenant: process.env.ENTRA_TENANT_ID || '',
  client: process.env.ENTRA_CLIENT_ID || '',
  secret: process.env.ENTRA_CLIENT_SECRET || '',
};
const LOGIN_AAN = !!(ENTRA.tenant && ENTRA.client && ENTRA.secret);
const HOSTING_DOMEIN = process.env.RAILWAY_PUBLIC_DOMAIN || process.env.SLIPLANE_DOMAIN || '';
const BASIS_URL = (process.env.BASIS_URL || (HOSTING_DOMEIN ? `https://${HOSTING_DOMEIN}` : `http://localhost:${PORT}`)).replace(/\/$/, '');
const REDIRECT_URI = BASIS_URL + '/auth/callback';
const VEILIG = BASIS_URL.startsWith('https://');
const SESSIE_GEHEIM = process.env.SESSIE_GEHEIM || crypto.randomBytes(32).toString('hex');
const SESSIE_DUUR = 12 * 60 * 60 * 1000; // 12 uur ingelogd blijven

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const vanB64url = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
function teken(obj) {
  const inhoud = b64url(JSON.stringify(obj));
  const sig = b64url(crypto.createHmac('sha256', SESSIE_GEHEIM).update(inhoud).digest());
  return inhoud + '.' + sig;
}
function leesGetekend(waarde) {
  const [inhoud, sig] = String(waarde || '').split('.');
  if (!inhoud || !sig) return null;
  const goed = b64url(crypto.createHmac('sha256', SESSIE_GEHEIM).update(inhoud).digest());
  if (goed.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(goed), Buffer.from(sig))) return null;
  try {
    const obj = JSON.parse(vanB64url(inhoud).toString('utf8'));
    return obj.exp && obj.exp > Date.now() ? obj : null;
  } catch (e) {
    return null;
  }
}
function cookies(req) {
  const uit = {};
  for (const deel of String(req.headers.cookie || '').split(';')) {
    const i = deel.indexOf('=');
    if (i > 0) uit[deel.slice(0, i).trim()] = decodeURIComponent(deel.slice(i + 1).trim());
  }
  return uit;
}
function cookieKop(naam, waarde, maxSec) {
  return `${naam}=${encodeURIComponent(waarde)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxSec}${VEILIG ? '; Secure' : ''}`;
}
function gebruikerVan(req) {
  if (!LOGIN_AAN) return null;
  return leesGetekend(cookies(req).tg_sessie);
}
function stuurPagina(res, status, titel, tekst, knop) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  res.end(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titel)}</title><link rel="icon" href="/tg-icoon.png">
<style>body{margin:0;font-family:Arial,sans-serif;background:#f4f6fa;color:#2b2f36;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}
.k{background:#fff;border-radius:16px;padding:32px;max-width:420px;width:100%;box-shadow:0 6px 18px rgba(33,56,110,.09);border-top:4px solid #e51156;text-align:center}
img{height:34px;margin-bottom:20px}h1{font-size:20px;color:#21386e;margin:0 0 10px}p{color:#5d6470;line-height:1.5;margin:0 0 20px}
a.b{display:inline-block;background:#21386e;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px}</style></head>
<body><div class="k"><img src="/logo.png" alt="Tafelgasten"><h1>${esc(titel)}</h1><p>${esc(tekst)}</p>${knop ? `<a class="b" href="${esc(knop[1])}">${esc(knop[0])}</a>` : ''}</div></body></html>`);
}

async function loginStart(req, res, url) {
  const state = b64url(crypto.randomBytes(16));
  const nonce = b64url(crypto.randomBytes(16));
  const terug = (url.searchParams.get('terug') || '/').startsWith('/') ? url.searchParams.get('terug') || '/' : '/';
  const params = new URLSearchParams({
    client_id: ENTRA.client,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    response_mode: 'query',
    scope: 'openid profile email',
    state,
    nonce,
  });
  res.writeHead(302, {
    'Set-Cookie': cookieKop('tg_login', teken({ state, nonce, terug, exp: Date.now() + 10 * 60 * 1000 }), 600),
    Location: `https://login.microsoftonline.com/${ENTRA.tenant}/oauth2/v2.0/authorize?${params}`,
  });
  res.end();
}

async function loginTerug(req, res, url) {
  const login = leesGetekend(cookies(req).tg_login);
  const weg = cookieKop('tg_login', '', 0);
  if (url.searchParams.get('error')) {
    const omschrijving = url.searchParams.get('error_description') || '';
    const geenToegang = /AADSTS50105/.test(omschrijving);
    res.setHeader('Set-Cookie', weg);
    return stuurPagina(res, 403, geenToegang ? 'Geen toegang' : 'Inloggen mislukt',
      geenToegang ? 'Je account heeft nog geen toegang tot het startportaal. Vraag Nikaj of Stefan om je toe te voegen.' : 'Er ging iets mis bij het inloggen bij Microsoft. Probeer het opnieuw.',
      ['Opnieuw proberen', '/auth/login']);
  }
  if (!login || login.state !== url.searchParams.get('state')) {
    res.setHeader('Set-Cookie', weg);
    return stuurPagina(res, 400, 'Inloggen verlopen', 'De inlogpoging is verlopen of ongeldig. Probeer het opnieuw.', ['Opnieuw inloggen', '/auth/login']);
  }
  const tokenRes = await fetch(`https://login.microsoftonline.com/${ENTRA.tenant}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: ENTRA.client,
      client_secret: ENTRA.secret,
      grant_type: 'authorization_code',
      code: url.searchParams.get('code') || '',
      redirect_uri: REDIRECT_URI,
      scope: 'openid profile email',
    }),
  });
  const tokens = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokens.id_token) {
    console.error('Entra token-fout:', tokens.error, tokens.error_description);
    res.setHeader('Set-Cookie', weg);
    return stuurPagina(res, 502, 'Inloggen mislukt', 'Microsoft gaf geen geldige login terug. Probeer het opnieuw of neem contact op met Rick.', ['Opnieuw proberen', '/auth/login']);
  }
  // Het id_token komt rechtstreeks van Microsoft via TLS (code flow met client secret);
  // we controleren de inhoud: voor wie, van wie, niet verlopen, en de nonce van deze poging.
  let c;
  try {
    c = JSON.parse(vanB64url(tokens.id_token.split('.')[1]).toString('utf8'));
  } catch (e) {
    c = {};
  }
  const nu = Math.floor(Date.now() / 1000);
  const geldig =
    c.aud === ENTRA.client &&
    c.tid === ENTRA.tenant &&
    c.iss === `https://login.microsoftonline.com/${ENTRA.tenant}/v2.0` &&
    c.exp > nu &&
    c.nonce === login.nonce;
  if (!geldig) {
    res.setHeader('Set-Cookie', weg);
    return stuurPagina(res, 401, 'Inloggen mislukt', 'De login kon niet worden gecontroleerd. Probeer het opnieuw.', ['Opnieuw proberen', '/auth/login']);
  }
  const rollen = Array.isArray(c.roles) ? c.roles : [];
  const rol = rollen.includes('Beheer') ? 'beheer' : rollen.includes('Medewerker') ? 'medewerker' : '';
  if (!rol) {
    res.setHeader('Set-Cookie', weg);
    return stuurPagina(res, 403, 'Geen toegang', 'Je bent ingelogd, maar je account heeft nog geen rol in het startportaal. Vraag Nikaj of Stefan om je toe te voegen.', ['Opnieuw proberen', '/auth/login']);
  }
  const sessie = { naam: c.name || c.preferred_username || '', email: c.preferred_username || c.email || '', rol, exp: Date.now() + SESSIE_DUUR };
  res.writeHead(302, {
    'Set-Cookie': [weg, cookieKop('tg_sessie', teken(sessie), SESSIE_DUUR / 1000)],
    Location: login.terug || '/',
  });
  res.end();
}

// Airtable-ID's van de base Startportaal
const T = {
  secties: 'tblF7afx4w5fhLfXL',
  apps: 'tblzXufQqRBTEGrXZ',
};
const F = {
  sNaam: 'fldMkxVSou7j06gsB',
  sVolgorde: 'fldfGru4JRm04v2tz',
  aNaam: 'fldmupt5WLRVX88oH',
  aSectie: 'fldmKOxD89yaK6vVX',
  aLink: 'fldsNKUfRjJcDtR3a',
  aUitleg: 'fldSDGO3AQhQz7gxx',
  aLoom: 'fld03lNjrRrMUYpyL',
  aScreens: 'fldqtX9z51Yc6kbi4',
  aLogo: 'fld9zRsRGiImXqzE1',
  aZicht: 'fldhBVzXnShRct1Lv',
  aVolgorde: 'fldo66GlSHeves05H',
  aLogoDomein: 'fld2YvZQ05Memb819',
};
const BIJLAGE_VELD = { screenshots: F.aScreens, logo: F.aLogo };

// ---------- hulpfuncties ----------
// Video's worden opgeslagen als JSON-lijst [{titel, uitleg, url}].
// Oude invoer (één per regel: titel | link) wordt ook nog gelezen.
function schoonVideos(lijst) {
  return (Array.isArray(lijst) ? lijst : [])
    .map((v) => ({
      titel: String((v && v.titel) || '').trim().slice(0, 120),
      uitleg: String((v && v.uitleg) || '').trim().slice(0, 500),
      url: schoonLink(v && v.url),
    }))
    .filter((v) => /^https?:\/\/[^\s]+$/i.test(v.url))
    .map((v) => ({ ...v, titel: v.titel || 'Video' }));
}
function parseLoom(tekst) {
  const t = String(tekst || '').trim();
  if (t.startsWith('[')) {
    try {
      return schoonVideos(JSON.parse(t));
    } catch (e) {
      return [];
    }
  }
  return t
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const i = r.indexOf('|');
      return i > -1 ? { titel: r.slice(0, i).trim() || 'Video', uitleg: '', url: r.slice(i + 1).trim() } : { titel: 'Video', uitleg: '', url: r };
    })
    .filter((v) => /^https?:\/\//i.test(v.url));
}
function schoonLink(link) {
  const l = String(link || '').trim();
  if (!l) return '';
  return /^https?:\/\//i.test(l) ? l : 'https://' + l;
}
function schoonDomein(d) {
  const t = String(d || '').trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#]/)[0];
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(t) ? t : '';
}
function schoonZicht(z) {
  const geldig = ['Beheer', 'Medewerker'];
  const lijst = Array.isArray(z) ? z.filter((x) => geldig.includes(x)) : [];
  return lijst.length ? lijst : ['Beheer'];
}

// ---------- opslag: lokaal bestand ----------
const DATA_DIR = path.join(__dirname, 'data');
const DATA_PAD = path.join(DATA_DIR, 'data.json');
const SEED_PAD = path.join(DATA_DIR, 'seed.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const lokaal = {
  lees() {
    if (!fs.existsSync(DATA_PAD)) fs.copyFileSync(SEED_PAD, DATA_PAD);
    return JSON.parse(fs.readFileSync(DATA_PAD, 'utf8'));
  },
  schrijf(d) {
    fs.writeFileSync(DATA_PAD, JSON.stringify(d, null, 2));
  },
  id: (p) => p + crypto.randomBytes(7).toString('hex'),
  async alles() {
    const d = this.lees();
    return {
      secties: d.secties,
      apps: d.apps.map((a) => ({ ...a, loom: parseLoom(a.loomTekst) })),
    };
  },
  async nieuweSectie(naam) {
    const d = this.lees();
    const s = { id: this.id('s'), naam, volgorde: Math.max(0, ...d.secties.map((x) => x.volgorde || 0)) + 1 };
    d.secties.push(s);
    this.schrijf(d);
    return s;
  },
  async wijzigSectie(id, naam) {
    const d = this.lees();
    const s = d.secties.find((x) => x.id === id);
    if (!s) throw fout(404, 'Sectie niet gevonden');
    s.naam = naam;
    this.schrijf(d);
  },
  async verwijderSectie(id) {
    const d = this.lees();
    d.secties = d.secties.filter((x) => x.id !== id);
    this.schrijf(d);
  },
  async nieuweApp(v) {
    const d = this.lees();
    const inSectie = d.apps.filter((a) => a.sectieId === v.sectieId);
    const a = { id: this.id('a'), ...v, screenshots: [], logo: null, volgorde: Math.max(0, ...inSectie.map((x) => x.volgorde || 0)) + 1 };
    d.apps.push(a);
    this.schrijf(d);
    return a;
  },
  async wijzigApp(id, v) {
    const d = this.lees();
    const a = d.apps.find((x) => x.id === id);
    if (!a) throw fout(404, 'App niet gevonden');
    Object.assign(a, v);
    this.schrijf(d);
  },
  async verwijderApp(id) {
    const d = this.lees();
    d.apps = d.apps.filter((x) => x.id !== id);
    this.schrijf(d);
  },
  async upload(id, veld, bestand) {
    const d = this.lees();
    const a = d.apps.find((x) => x.id === id);
    if (!a) throw fout(404, 'App niet gevonden');
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const ext = (path.extname(bestand.filename) || '.png').toLowerCase().replace(/[^.a-z0-9]/g, '');
    const naam = this.id('f') + ext;
    fs.writeFileSync(path.join(UPLOAD_DIR, naam), bestand.data);
    const bijlage = { id: naam, url: '/uploads/' + naam, filename: bestand.filename };
    if (veld === 'logo') a.logo = bijlage;
    else a.screenshots = [...(a.screenshots || []), bijlage];
    this.schrijf(d);
  },
  async verwijderBijlage(id, veld, bijlageId) {
    const d = this.lees();
    const a = d.apps.find((x) => x.id === id);
    if (!a) throw fout(404, 'App niet gevonden');
    if (veld === 'logo') a.logo = null;
    else a.screenshots = (a.screenshots || []).filter((s) => s.id !== bijlageId);
    this.schrijf(d);
    const p = path.join(UPLOAD_DIR, path.basename(bijlageId));
    if (fs.existsSync(p)) fs.unlinkSync(p);
  },
};

// ---------- opslag: Airtable ----------
async function at(methode, url, body) {
  const res = await fetch(url, {
    method: methode,
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const tekst = await res.text();
  if (!res.ok) throw fout(502, 'Airtable gaf een fout (' + res.status + '): ' + tekst.slice(0, 300));
  return tekst ? JSON.parse(tekst) : {};
}
async function atAlles(tabel) {
  let records = [];
  let offset = '';
  do {
    const url = `https://api.airtable.com/v0/${BASE}/${tabel}?returnFieldsByFieldId=true&pageSize=100${offset ? '&offset=' + offset : ''}`;
    const r = await at('GET', url);
    records = records.concat(r.records || []);
    offset = r.offset || '';
  } while (offset);
  return records;
}
const rec = (tabel, id) => `https://api.airtable.com/v0/${BASE}/${tabel}${id ? '/' + id : ''}?returnFieldsByFieldId=true`;
const bijlage = (x) => ({ id: x.id, url: (x.thumbnails && x.thumbnails.large && x.thumbnails.large.url) || x.url, groot: x.url, filename: x.filename });

const airtable = {
  async alles() {
    const [s, a] = await Promise.all([atAlles(T.secties), atAlles(T.apps)]);
    return {
      secties: s.map((r) => ({ id: r.id, naam: r.fields[F.sNaam] || '', volgorde: r.fields[F.sVolgorde] || 0 })),
      apps: a.map((r) => {
        const f = r.fields;
        const logo = (f[F.aLogo] || [])[0];
        return {
          id: r.id,
          naam: f[F.aNaam] || '',
          sectieId: (f[F.aSectie] || [])[0] || null,
          link: f[F.aLink] || '',
          uitleg: f[F.aUitleg] || '',
          loomTekst: f[F.aLoom] || '',
          loom: parseLoom(f[F.aLoom]),
          screenshots: (f[F.aScreens] || []).map(bijlage),
          logo: logo ? bijlage(logo) : null,
          logoDomein: f[F.aLogoDomein] || '',
          zichtbaar: f[F.aZicht] || [],
          volgorde: f[F.aVolgorde] || 0,
        };
      }),
    };
  },
  async nieuweSectie(naam) {
    const s = await atAlles(T.secties);
    const volgorde = Math.max(0, ...s.map((r) => r.fields[F.sVolgorde] || 0)) + 1;
    const r = await at('POST', rec(T.secties), { fields: { [F.sNaam]: naam, [F.sVolgorde]: volgorde } });
    return { id: r.id, naam, volgorde };
  },
  async wijzigSectie(id, naam) {
    await at('PATCH', rec(T.secties, id), { fields: { [F.sNaam]: naam } });
  },
  async verwijderSectie(id) {
    await at('DELETE', `https://api.airtable.com/v0/${BASE}/${T.secties}/${id}`);
  },
  velden(v) {
    return {
      [F.aNaam]: v.naam,
      [F.aSectie]: v.sectieId ? [v.sectieId] : [],
      [F.aLink]: v.link || null,
      [F.aUitleg]: v.uitleg || '',
      [F.aLoom]: v.loomTekst || '',
      [F.aZicht]: v.zichtbaar,
      [F.aLogoDomein]: v.logoDomein || '',
    };
  },
  async nieuweApp(v) {
    const { apps } = await this.alles();
    const volgorde = Math.max(0, ...apps.filter((a) => a.sectieId === v.sectieId).map((a) => a.volgorde || 0)) + 1;
    const r = await at('POST', rec(T.apps), { fields: { ...this.velden(v), [F.aVolgorde]: volgorde } });
    return { id: r.id };
  },
  async wijzigApp(id, v) {
    await at('PATCH', rec(T.apps, id), { fields: this.velden(v) });
  },
  async verwijderApp(id) {
    await at('DELETE', `https://api.airtable.com/v0/${BASE}/${T.apps}/${id}`);
  },
  async upload(id, veld, bestand) {
    const veldId = BIJLAGE_VELD[veld];
    if (veld === 'logo') await at('PATCH', rec(T.apps, id), { fields: { [F.aLogo]: [] } }); // één logo per app
    await at('POST', `https://content.airtable.com/v0/${BASE}/${id}/${veldId}/uploadAttachment`, {
      contentType: bestand.contentType,
      filename: bestand.filename,
      file: bestand.data.toString('base64'),
    });
  },
  async verwijderBijlage(id, veld, bijlageId) {
    const veldId = BIJLAGE_VELD[veld];
    const r = await at('GET', rec(T.apps, id));
    const rest = (r.fields[veldId] || []).filter((x) => x.id !== bijlageId).map((x) => ({ id: x.id }));
    await at('PATCH', rec(T.apps, id), { fields: { [veldId]: rest } });
  },
};

const opslag = TOKEN ? airtable : lokaal;

// Standaardlogo's in public/logos, gekoppeld op de naam van de app (bijv. outlook-mail.png voor "Outlook mail").
// Een logo dat via het portaal is geüpload gaat altijd voor.
const sleutel = (naam) => String(naam || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const STANDAARD_LOGOS = {};
try {
  for (const f of fs.readdirSync(path.join(__dirname, 'public', 'logos'))) {
    const m = f.match(/^(.+)\.(png|jpe?g|svg|webp)$/i);
    if (m) STANDAARD_LOGOS[sleutel(m[1])] = '/logos/' + encodeURIComponent(f);
  }
} catch (e) {}

// ---------- HTTP ----------
function fout(status, bericht) {
  const e = new Error(bericht);
  e.status = status;
  return e;
}
function stuurJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function leesBody(req, max = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let grootte = 0;
    const delen = [];
    req.on('data', (c) => {
      grootte += c.length;
      if (grootte > max) {
        reject(fout(413, 'Bestand te groot'));
        req.destroy();
      } else delen.push(c);
    });
    req.on('end', () => {
      try {
        const t = Buffer.concat(delen).toString('utf8');
        resolve(t ? JSON.parse(t) : {});
      } catch (e) {
        reject(fout(400, 'Ongeldige gegevens'));
      }
    });
    req.on('error', reject);
  });
}
function appVelden(b) {
  const naam = String(b.naam || '').trim();
  if (!naam) throw fout(400, 'Vul een naam in');
  return {
    naam,
    sectieId: b.sectieId || null,
    link: schoonLink(b.link),
    uitleg: String(b.uitleg || ''),
    loomTekst: JSON.stringify(schoonVideos(b.loom)),
    zichtbaar: schoonZicht(b.zichtbaar),
    logoDomein: schoonDomein(b.logoDomein),
  };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function stuurBestand(res, map, relatief) {
  const p = path.resolve(map, '.' + path.sep + relatief);
  if (!p.startsWith(path.resolve(map) + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) {
    res.writeHead(404);
    return res.end('Niet gevonden');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(url.pathname);
  const m = req.method;
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!LOGIN_AAN && !wachtwoordOk(req)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Tafelgasten Startportaal", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Wachtwoord nodig');
  }
  if (p === '/gezond') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('ok');
  }
  if (p === '/robots.txt') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('User-agent: *\nDisallow: /\n');
  }
  try {
    // --- login ---
    let gebruiker = null;
    if (LOGIN_AAN) {
      if (p === '/auth/login') return await loginStart(req, res, url);
      if (p === '/auth/callback') return await loginTerug(req, res, url);
      if (p === '/auth/logout') {
        res.setHeader('Set-Cookie', cookieKop('tg_sessie', '', 0));
        return stuurPagina(res, 200, 'Je bent uitgelogd', 'Tot de volgende keer.', ['Opnieuw inloggen', '/auth/login']);
      }
      const vrij = ['/logo.png', '/tg-icoon.png'].includes(p) || p.startsWith('/logos/');
      gebruiker = gebruikerVan(req);
      if (!gebruiker && !vrij) {
        if (p.startsWith('/api/')) throw fout(401, 'Je bent niet (meer) ingelogd. Vernieuw de pagina.');
        res.writeHead(302, { Location: '/auth/login?terug=' + encodeURIComponent(p) });
        return res.end();
      }
      // Alleen beheer mag iets wijzigen; dat controleert de server, niet alleen de knoppen.
      if (p.startsWith('/api/') && m !== 'GET' && gebruiker.rol !== 'beheer') throw fout(403, 'Alleen beheer kan wijzigingen maken');
    }
    // Wijzigingen alleen als JSON vanaf het portaal zelf (blokkeert formulieren van andere sites).
    if (p.startsWith('/api/') && (m === 'POST' || m === 'PATCH') && !String(req.headers['content-type'] || '').includes('application/json')) throw fout(415, 'Ongeldig verzoek');

    if (p === '/api/data' && m === 'GET') {
      const d = await opslag.alles();
      if (gebruiker && gebruiker.rol !== 'beheer') d.apps = d.apps.filter((a) => (a.zichtbaar || []).includes('Medewerker'));
      for (const a of d.apps) if (!a.logo && STANDAARD_LOGOS[sleutel(a.naam)]) a.logo = { id: '', url: STANDAARD_LOGOS[sleutel(a.naam)], standaard: true };
      return stuurJson(res, 200, {
        ...d,
        modus: TOKEN ? 'airtable' : 'lokaal',
        brandfetch: BRANDFETCH,
        login: LOGIN_AAN,
        gebruiker: gebruiker ? { naam: gebruiker.naam, email: gebruiker.email, rol: gebruiker.rol } : null,
      });
    }

    if (p === '/api/secties' && m === 'POST') {
      const b = await leesBody(req);
      const naam = String(b.naam || '').trim();
      if (!naam) throw fout(400, 'Vul een naam in');
      return stuurJson(res, 201, await opslag.nieuweSectie(naam));
    }
    let r = p.match(/^\/api\/secties\/([A-Za-z0-9]+)$/);
    if (r && m === 'PATCH') {
      const b = await leesBody(req);
      const naam = String(b.naam || '').trim();
      if (!naam) throw fout(400, 'Vul een naam in');
      await opslag.wijzigSectie(r[1], naam);
      return stuurJson(res, 200, { ok: true });
    }
    if (r && m === 'DELETE') {
      const { apps } = await opslag.alles();
      if (apps.some((a) => a.sectieId === r[1])) throw fout(409, 'Deze sectie heeft nog apps. Verplaats of verwijder die eerst.');
      await opslag.verwijderSectie(r[1]);
      return stuurJson(res, 200, { ok: true });
    }

    if (p === '/api/apps' && m === 'POST') return stuurJson(res, 201, await opslag.nieuweApp(appVelden(await leesBody(req))));
    r = p.match(/^\/api\/apps\/([A-Za-z0-9]+)$/);
    if (r && m === 'PATCH') {
      await opslag.wijzigApp(r[1], appVelden(await leesBody(req)));
      return stuurJson(res, 200, { ok: true });
    }
    if (r && m === 'DELETE') {
      await opslag.verwijderApp(r[1]);
      return stuurJson(res, 200, { ok: true });
    }

    r = p.match(/^\/api\/apps\/([A-Za-z0-9]+)\/(screenshots|logo)$/);
    if (r && m === 'POST') {
      const b = await leesBody(req);
      const data = Buffer.from(String(b.base64 || ''), 'base64');
      if (!data.length) throw fout(400, 'Leeg bestand');
      if (data.length > MAX_UPLOAD) throw fout(413, 'Bestand is groter dan 5 MB');
      const contentType = String(b.contentType || '');
      if (!/^image\/(png|jpe?g|gif|webp)$/.test(contentType)) throw fout(400, 'Alleen afbeeldingen (png, jpg, gif, webp)');
      await opslag.upload(r[1], r[2], { filename: String(b.filename || 'afbeelding.png').slice(0, 120), contentType, data });
      return stuurJson(res, 201, { ok: true });
    }
    r = p.match(/^\/api\/apps\/([A-Za-z0-9]+)\/(screenshots|logo)\/([A-Za-z0-9._-]+)$/);
    if (r && m === 'DELETE') {
      await opslag.verwijderBijlage(r[1], r[2], r[3]);
      return stuurJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/')) throw fout(404, 'Onbekende route');
    if (m !== 'GET') throw fout(405, 'Niet toegestaan');
    if (p.startsWith('/uploads/')) return stuurBestand(res, UPLOAD_DIR, p.slice('/uploads/'.length));
    return stuurBestand(res, path.join(__dirname, 'public'), p === '/' ? 'index.html' : p.slice(1));
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error(e);
    return stuurJson(res, status, { fout: e.message || 'Er ging iets mis' });
  }
});

server.listen(PORT, () => {
  console.log(`Startportaal draait op http://localhost:${PORT}`);
  console.log(TOKEN ? `Gegevens: Airtable-base ${BASE}` : 'Gegevens: lokaal bestand data/data.json (geen AIRTABLE_TOKEN gevonden)');
  console.log(LOGIN_AAN ? `Microsoft-login: aan (terugkeer-adres ${REDIRECT_URI})` : WACHTWOORD ? 'Toegang: wachtwoord' : 'Toegang: open (geen login)');
  if (LOGIN_AAN && !process.env.SESSIE_GEHEIM) console.log('Let op: SESSIE_GEHEIM is leeg, iedereen moet na een herstart opnieuw inloggen.');
});
