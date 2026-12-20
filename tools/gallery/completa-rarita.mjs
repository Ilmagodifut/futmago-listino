/*
 * GLI ALBUM DI RARITA' SI COMPLETANO DA SOLI, ANCHE SENZA LE PAGINE DI FUT.GG.
 *
 * CHIESTO il 20/12/2026: dal 17/12 fut.gg risponde 403 al lavoro sulle pagine
 * della Galleria, il catalogo e' rimasto fermo al 14/12 e i Jolly invernali
 * (con i loro Hero e ICON) non sono arrivati. «Ci servira' un'automazione che
 * aggiorna tutto da solo».
 *
 * Il file pubblico fc-core-data di fut.gg (r2.fut.gg, quello che il lavoro
 * legge gia') funziona e ha l'elenco delle rarita' con quante carte hanno.
 * Ogni rarita' NUOVA (non in rarita-viste.json) con almeno una carta:
 *   - «… Hero» / «… ICON»  -> anche negli album Heroes / Icons: e' successo
 *     con Barclaysmen, Ultimate Scream, Thunderstruck e Jolly invernali;
 *   - «<promo> qualcosa»   -> anche nell'album della sua promo, se c'e'
 *     (Winter Wildcards Red -> album Winter Wildcards);
 *   - le «Evolution» no: non sono carte da album;
 *   - una promo nuova senza album -> avviso su Telegram: se nella Galleria ha
 *     un album, i gradi (soglie e premi) stanno solo sulla pagina di fut.gg.
 * Avvisa anche se le pagine di fut.gg non si leggono da piu' di 3 ore.
 *
 * Uso:  node tools/gallery/completa-rarita.mjs <catalogo.json> <uscita.json> <stato.json> [ok|ko]
 *   ok/ko = l'ultima lettura delle pagine di fut.gg e' riuscita o no.
 * Esce con 0 e scrive <uscita.json> (uguale all'entrata se non c'e' niente da aggiungere).
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , fileIn, fileOut, fileStato, pagine = 'ok'] = process.argv;
const leggi = (f, base) => {
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return base;
  }
};
const catalogo = leggi(fileIn, null);
const stato = leggi(fileStato, { mandati: {} });
stato.mandati ??= {};
const viste = new Set(leggi(new URL('./rarita-viste.json', import.meta.url), { viste: [] }).viste);
const avvisi = [];
let cambiatoStato = false;

if (catalogo === null || !Array.isArray(catalogo.album)) {
  console.error('catalogo illeggibile: niente da fare');
  process.exit(0);
}

/* ── 1. Le pagine di fut.gg si leggono? ─────────────────────────────────── */
if (pagine === 'ko') {
  if (stato.futggKoDal === undefined) {
    stato.futggKoDal = new Date().toISOString();
    cambiatoStato = true;
  } else if (Date.now() - Date.parse(stato.futggKoDal) > 3 * 3600000) {
    avvisi.push({
      chiave: `futgg-ko:${stato.futggKoDal}`,
      testo:
        `⚠️ Le pagine Galleria di fut.gg non si leggono dal ${new Date(stato.futggKoDal).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}.\n` +
        `Le rarita' nuove (Hero, ICON, varianti) entrano lo stesso negli album; gli album NUOVI di promo o club no: servono i gradi dalla pagina.`,
    });
  }
} else if (stato.futggKoDal !== undefined) {
  /* 20/12/2026: «ogni tanto ricontrolla se tolgono i blocchi» -> lo si dice appena succede. */
  if (Date.now() - Date.parse(stato.futggKoDal) > 3 * 3600000) {
    avvisi.push({
      chiave: `futgg-ok:${stato.futggKoDal}`,
      testo: `✅ fut.gg ha tolto il blocco: le pagine Galleria si leggono di nuovo. Gli album (anche quelli NUOVI, con i gradi) tornano ad aggiornarsi da soli.`,
    });
  }
  delete stato.futggKoDal;
  cambiatoStato = true;
}

/* ── 2. Rarita' nuove ───────────────────────────────────────────────────── */
let rarita = [];
try {
  const manifesto = await (await fetch('https://r2.fut.gg/27/manifest.json', { signal: AbortSignal.timeout(20000) })).json();
  const dati = await (
    await fetch(`https://r2.fut.gg/27/fc-core-data.v${manifesto._version ?? 1}.${manifesto['fc-core-data']}.json`, { signal: AbortSignal.timeout(30000) })
  ).json();
  rarita = dati.rarities ?? [];
} catch (errore) {
  console.error(`rarita' di fut.gg non lette: ${errore instanceof Error ? errore.message : errore}`);
}
const nomeDi = new Map(rarita.map((r) => [r.eaId, r.name]));
const perId = new Map(catalogo.album.map((a) => [a.id, a]));
const aggiunte = [];
const aggiungi = (album, r) => {
  if (album === undefined || (album.rarita ?? []).includes(r.eaId)) return;
  album.rarita = [...(album.rarita ?? []), r.eaId].sort((a, b) => a - b);
  aggiunte.push(`${r.name} → ${album.nome}`);
};

for (const r of rarita) {
  if (viste.has(r.eaId) || !((r.numberOfPlayers ?? 0) > 0) || typeof r.name !== 'string') continue;
  if (/evolution/i.test(r.name)) continue;
  const nome = r.name.trim();
  const prima = aggiunte.length;
  if (/\bhero\b/i.test(nome)) aggiungi(perId.get('rarities/heroes'), r);
  if (/\bicon\b/i.test(nome)) aggiungi(perId.get('rarities/icons'), r);
  /* La promo: un album di rarita' che ha gia' una rarita' il cui nome e' l'inizio di questo. */
  let promo = false;
  for (const a of catalogo.album) {
    if (a.categoria !== 'Rarita' || a.id === 'rarities/heroes' || a.id === 'rarities/icons') continue;
    const base = (a.rarita ?? []).map((id) => nomeDi.get(id)).filter((n) => typeof n === 'string' && !/\b(hero|icon)\b/i.test(n));
    if (base.some((b) => nome.toLowerCase().startsWith(b.toLowerCase() + ' ') || nome.toLowerCase() === b.toLowerCase())) {
      aggiungi(a, r);
      promo = true;
    }
  }
  const giaDentro = catalogo.album.some((a) => (a.rarita ?? []).includes(r.eaId));
  if (!promo && !giaDentro && aggiunte.length === prima) {
    avvisi.push({
      chiave: `promo-nuova:${r.eaId}`,
      testo:
        `🆕 Rarita' nuova: «${nome}» (${r.numberOfPlayers} carte), nessun album la prende.\n` +
        `Se nella Galleria ha un album suo, servono i gradi dalla pagina fut.gg per aggiungerlo.`,
    });
  }
}

if (aggiunte.length > 0) {
  catalogo.generato = new Date().toISOString();
  for (const t of aggiunte) console.log(`AGGIUNTA: ${t}`);
  avvisi.push({ chiave: `aggiunte:${aggiunte.sort().join('|')}`, testo: `✅ Aggiunte agli album da sole:\n` + aggiunte.map((t) => `• ${t}`).join('\n') });
}
writeFileSync(fileOut, JSON.stringify(catalogo));

/* ── Invio (come avvisi.mjs: server futmago-licenza, gettone OIDC di GitHub) ── */
const SERVER = 'https://futmago-licenza.futmago-api.workers.dev/v1/avviso-galleria';
const urlGettone = process.env.ACTIONS_ID_TOKEN_REQUEST_URL ?? '';
const chiaveGettone = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN ?? '';
async function manda(testo) {
  if (urlGettone === '' || chiaveGettone === '') return true;
  const g = await fetch(`${urlGettone}&audience=futmago-licenza`, { headers: { authorization: `Bearer ${chiaveGettone}` }, signal: AbortSignal.timeout(15000) });
  if (!g.ok) throw new Error(`gettone ${g.status}`);
  const r = await fetch(SERVER, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${(await g.json()).value}` },
    body: JSON.stringify({ testo }),
    signal: AbortSignal.timeout(15000),
  });
  return r.ok;
}
for (const a of avvisi) {
  if (stato.mandati[a.chiave] !== undefined) continue;
  const testo = `🖼️ FUTMAGO · Album\n${a.testo}`;
  console.log(`AVVISO: ${testo}`);
  try {
    if (await manda(testo)) {
      stato.mandati[a.chiave] = new Date().toISOString();
      cambiatoStato = true;
    }
  } catch (errore) {
    console.error(`server avvisi: ${errore instanceof Error ? errore.message : errore}`);
  }
}
if (cambiatoStato) writeFileSync(fileStato, JSON.stringify(stato, null, 1));
console.log(`completa-rarita: ${aggiunte.length} aggiunte, ${avvisi.length} avvisi`);
