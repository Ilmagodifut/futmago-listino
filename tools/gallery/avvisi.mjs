/*
 * I CONTROLLI DEL CATALOGO, E GLI AVVISI SU TELEGRAM.
 *
 * CHIESTO il 10/12/2026, dopo Barclaysmen (rarita' Hero e ICON mancanti) e i 57
 * album del 03/12 senza club: «come possiamo fare che sia sempre tutto ok senza
 * il bisogno che io controlli?» -> «Telegram».
 *
 * Uso:  node tools/gallery/avvisi.mjs <nuovo.json> <online.json> <stato.json>
 *
 * Esce con 2 se il catalogo NON va pubblicato (resta quello online), 0 altrimenti.
 * Ogni avviso si manda una volta sola: `stato.json` ricorda quelli gia' mandati
 * (lo conserva il lavoro, sul ramo `avvisi`).
 *
 * Telegram: sul bot del titolare, passando dal server futmago-licenza (vedi Invio).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [, , fileNuovo, fileOnline, fileStato] = process.argv;
const leggi = (f, base) => {
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return base;
  }
};
const nuovo = leggi(fileNuovo, { album: [] });
const online = leggi(fileOnline, { album: [] });
const stato = leggi(fileStato, { mandati: {} });
stato.mandati ??= {};
const saltati = existsSync('tools/gallery/saltati.json') ? leggi('tools/gallery/saltati.json', []) : [];

const avvisi = []; // { chiave, testo, grave }
let blocca = false;

const perId = (c) => new Map((c.album ?? []).map((a) => [a.id, a]));
const N = perId(nuovo);
const O = perId(online);

/* ── 1. Pagine di fut.gg che non si leggono ─────────────────────────────── */
if (saltati.length > 0) {
  avvisi.push({
    chiave: `saltati:${saltati.length}`,
    grave: true,
    testo: `⚠️ ${saltati.length} pagine di fut.gg non lette:\n` + saltati.slice(0, 8).map((s) => `• ${s}`).join('\n'),
  });
}

/* ── 2. Album spariti rispetto a quello online ──────────────────────────── */
const spariti = [...O.keys()].filter((id) => !N.has(id));
if (spariti.length > 3) {
  blocca = true;
  avvisi.push({
    chiave: `spariti:${spariti.length}:${new Date().toISOString().slice(0, 13)}`,
    grave: true,
    testo: `🛑 Catalogo NON pubblicato: spariscono ${spariti.length} album (fut.gg cambiata?). Resta quello online.\n` + spariti.slice(0, 8).map((s) => `• ${s}`).join('\n'),
  });
} else if (spariti.length > 0) {
  avvisi.push({ chiave: `spariti:${spariti.sort().join(',')}`, grave: false, testo: `ℹ️ Album tolti da fut.gg:\n` + spariti.map((s) => `• ${s}`).join('\n') });
}

/* ── 3. Album nuovi ─────────────────────────────────────────────────────── */
const nuovi = [...N.values()].filter((a) => O.size > 0 && !O.has(a.id));
if (nuovi.length > 0) {
  const perCategoria = new Map();
  for (const a of nuovi) perCategoria.set(a.categoria, (perCategoria.get(a.categoria) ?? 0) + 1);
  const gettoni = nuovi.reduce(
    (t, a) => t + (a.gradi ?? []).reduce((s, g) => s + Number((/^(\d+) Gallery Tokens?/.exec(g.premio) ?? [])[1] ?? 0), 0),
    0,
  );
  avvisi.push({
    chiave: `nuovi:${nuovi.map((a) => a.id).sort().join(',')}`,
    grave: false,
    testo:
      `🆕 ${nuovi.length} album nuovi in FUTMAGO (${gettoni} gettoni):\n` +
      [...perCategoria].map(([c, n]) => `• ${c}: ${n}`).join('\n'),
  });
}

/* ── 4. Album che non filtrano niente: FUTMAGO li scarta ────────────────── */
const vuoti = [...N.values()].filter(
  (a) => (a.clubs ?? []).length === 0 && !(a.lega > 0) && (a.rarita ?? []).length === 0 && a.id !== 'rarities/holographics' &&
    /* «Bronze, Silver or Gold players»: tutte le carte del gioco, escluso apposta da FUTMAGO. */
    a.id !== 'rarities/starter-set',
);
if (vuoti.length > 0) {
  avvisi.push({
    chiave: `vuoti:${vuoti.map((a) => a.id).sort().join(',')}`,
    grave: true,
    testo: `⚠️ ${vuoti.length} album senza club, lega o rarita' (ai clienti NON compaiono):\n` + vuoti.slice(0, 10).map((a) => `• ${a.id}`).join('\n'),
  });
}

/* ── 5. Album di rarita': fut.gg ha rarita' con lo stesso nome che noi non prendiamo ── */
try {
  const manifesto = await (await fetch('https://r2.fut.gg/27/manifest.json')).json();
  const dati = await (await fetch(`https://r2.fut.gg/27/fc-core-data.v${manifesto._version ?? 1}.${manifesto['fc-core-data']}.json`)).json();
  const rarita = dati.rarities ?? [];
  const singolare = (p) => p.toLowerCase().replace(/(es|s)$/, '');
  for (const a of N.values()) {
    if (a.categoria !== 'Rarita' || (a.rarita ?? []).length === 0) continue;
    const parola = singolare(a.nome.trim());
    if (parola.length < 4) continue;
    const re = new RegExp(`\\b${parola.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    const mancano = rarita.filter((r) => re.test(r.name) && (r.numberOfPlayers ?? 0) > 0 && !a.rarita.includes(r.eaId));
    if (mancano.length === 0) continue;
    avvisi.push({
      chiave: `rarita:${a.id}:${mancano.map((r) => r.eaId).sort((x, y) => x - y).join(',')}`,
      grave: true,
      testo:
        `🔎 Album «${a.nome}»: fut.gg ha rarita' con lo stesso nome che FUTMAGO non mostra:\n` +
        mancano.map((r) => `• ${r.eaId} ${r.name} (${r.numberOfPlayers} carte)`).join('\n') +
        `\nDa guardare: se l'album le accetta, vanno aggiunte.`,
    });
  }
} catch (errore) {
  console.error(`controllo rarita' saltato: ${errore instanceof Error ? errore.message : errore}`);
}

/* ── Invio: solo gli avvisi mai mandati ─────────────────────────────────── */
/*
 * 10/12/2026: «Mandami gli avvisi dove mi mandi i messaggi dei acquisti e
 * rinnovi»: partono dal server futmago-licenza (`/v1/avviso-galleria`), che li
 * gira al bot del titolare. Il lavoro si presenta col gettone OIDC di GitHub
 * (permesso `id-token: write`): nessun segreto da custodire.
 * Fuori da GitHub Actions gli avvisi restano solo nel registro.
 */
const SERVER = 'https://futmago-licenza.futmago-api.workers.dev/v1/avviso-galleria';
const urlGettone = process.env.ACTIONS_ID_TOKEN_REQUEST_URL ?? '';
const chiaveGettone = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN ?? '';
async function gettoneGithub() {
  const r = await fetch(`${urlGettone}&audience=futmago-licenza`, {
    headers: { authorization: `Bearer ${chiaveGettone}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`gettone ${r.status}`);
  return (await r.json()).value;
}
let cambiato = false;
for (const a of avvisi) {
  if (stato.mandati[a.chiave] !== undefined) continue;
  const testo = `🖼️ FUTMAGO · Album\n${a.testo}`;
  console.log(`AVVISO${a.grave ? ' (grave)' : ''}: ${testo}`);
  let mandato = urlGettone === '' || chiaveGettone === '';
  if (!mandato) {
    try {
      const r = await fetch(SERVER, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${await gettoneGithub()}` },
        body: JSON.stringify({ testo }),
        signal: AbortSignal.timeout(15000),
      });
      mandato = r.ok;
      /* Se il server non risponde l'avviso NON si segna: riparte al giro dopo. */
      if (!r.ok) console.error(`server avvisi: ${r.status}`);
    } catch (errore) {
      console.error(`server avvisi: ${errore instanceof Error ? errore.message : errore}`);
    }
  }
  if (mandato) {
    stato.mandati[a.chiave] = new Date().toISOString();
    cambiato = true;
  }
}
/* Si dimentica cio' che ha piu' di 60 giorni. */
for (const [k, quando] of Object.entries(stato.mandati)) {
  if (Date.now() - Date.parse(quando) > 60 * 86400000) {
    delete stato.mandati[k];
    cambiato = true;
  }
}
if (cambiato) writeFileSync(fileStato, JSON.stringify(stato, null, 1));
console.log(`avvisi: ${avvisi.length} trovati${blocca ? ', catalogo BLOCCATO' : ''}`);
process.exit(blocca ? 2 : 0);
