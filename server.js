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
  if (!wachtwoordOk(req)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Tafelgasten Startportaal", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Wachtwoord nodig');
  }
  if (p === '/robots.txt') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('User-agent: *\nDisallow: /\n');
  }
  try {
    if (p === '/api/data' && m === 'GET') return stuurJson(res, 200, { ...(await opslag.alles()), modus: TOKEN ? 'airtable' : 'lokaal', brandfetch: BRANDFETCH });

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
});
