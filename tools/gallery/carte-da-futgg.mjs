/**
 * LE CARTE DI TUTTI GLI ALBUM, SENZA CHIEDERE NIENTE A EA.
 *
 * TROVATO il 13/12/2026 preparando la pagina album del sito: `streamlined-pool`
 * di fut.gg — lo stesso file che il nostro listino legge ogni cinque minuti —
 * porta per ogni carta uscita squadra (`cl`), lega (`lg`), nazione (`nat`),
 * ruolo (`pos`), valutazione, rarita', e `g`: MISURATO, e' il punteggio Album
 * di EA (`sbsScore`), uguale su 6.201 carte su 6.201 lette dalla Web App.
 *
 * Fino a oggi l'elenco si rigenerava a mano dalla Web App
 * (`__futmagoCatalogoAlbum`) ed era fermo al 25/10: mancavano 54 squadre e
 * tutte le promo uscite dopo.
 *
 * uso: node tools/gallery/carte-da-futgg.mjs [file da scrivere] [elenco di prima]
 *
 * Dal 13/12/2026 lo fa da solo `.github/workflows/carte.yml` nel repository del
 * listino, ogni cinque minuti: FUTMAGO lo scarica aprendo l'Album.
 *
 * UNA CARTA CONOSCIUTA NON SI PERDE. MISURATO lo stesso giorno: 140 carte base
 * che EA da' negli album non sono nel file di fut.gg. L'elenco di prima fa da
 * base: quello che fut.gg non ha (piu') resta com'era.
 *
 * Il file: una tabella a colonne con ogni carta UNA volta, e per ogni album la
 * regola che la sceglie (club, lega o rarita').
 *
 *   id    differenze fra un definitionId e il successivo
 *   v     { giocatore: quante versioni esistono }, solo se diverso da quelle qui
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const R2 = 'https://r2.fut.gg/27';
const CATALOGO = 'https://raw.githubusercontent.com/Ilmagodifut/futmago-listino/galleria/catalogo-fc27.json';
const USCITA = process.argv[2] ?? 'packages/gallery/src/carte-fc27.json';
const PRIMA = process.argv[3] ?? USCITA;
const GIOCATORE = 0xffffff;

async function prendi(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`${r.status} su ${url}`);
  return r.json();
}

const m = await prendi(`${R2}/manifest.json`);
const v = m._version ?? 1;
const [pool, indice, catalogo] = await Promise.all([
  prendi(`${R2}/streamlined-pool.v${v}.${m['streamlined-pool']}.json`),
  prendi(`${R2}/player-prices-index.v${v}.${m['player-prices-index']}.json`),
  prendi(CATALOGO),
]);

const quante = pool.o.length;
for (const c of ['r', 'g', 'pos', 'nat', 'lg', 'cl']) {
  if (pool[c]?.length !== quante) throw new Error(`colonna ${c} non allineata: non scrivo niente`);
}
if (indice.d.length !== quante - 1) throw new Error('indice non allineato: non scrivo niente');
const ids = [indice.id0];
for (const d of indice.d) ids.push(ids[ids.length - 1] + d);

/*
 * L'elenco di prima: i ruoli (fut.gg da' solo il principale, quelli gia' letti
 * da EA si tengono) e le carte che fut.gg non ha.
 */
const COLONNE = ['g', 'o', 'nat', 'cl', 'lg', 'r', 'pos', 'olo'];
const conosciute = new Map();
if (existsSync(PRIMA)) {
  const prima = JSON.parse(readFileSync(PRIMA, 'utf8'));
  let id = 0;
  prima.carte.id.forEach((d, i) => {
    id += d;
    conosciute.set(id, COLONNE.map((c) => prima.carte[c][i]));
  });
}

/* L'olografica vale 1,5 volte la normale, a parita' di valutazione e rarita'. */
const minimo = new Map();
for (let i = 0; i < quante; i++) {
  const k = `${pool.o[i]}|${pool.r[i]}`;
  minimo.set(k, Math.min(minimo.get(k) ?? Infinity, pool.g[i]));
}
const olografica = (i) => (pool.g[i] / Math.max(1, minimo.get(`${pool.o[i]}|${pool.r[i]}`)) > 1.3 ? 1 : 0);

const album = {};
const squadre = new Set();
const leghe = new Set();
const rarita = new Set();
for (const a of catalogo.album) {
  if (a.clubs.length > 0) {
    album[a.id] = { c: a.clubs };
    a.clubs.forEach((x) => squadre.add(x));
  } else if (a.lega > 0) {
    album[a.id] = { l: a.lega };
    leghe.add(a.lega);
  } else if ((a.rarita ?? []).length > 0) {
    album[a.id] = { r: a.rarita };
    a.rarita.forEach((x) => rarita.add(x));
  }
}

const serve = (cl, lg, r) => squadre.has(cl) || leghe.has(lg) || rarita.has(r);
const righe = new Map();
const versioni = new Map();
const conta = (id) => versioni.set(id & GIOCATORE, (versioni.get(id & GIOCATORE) ?? 0) + 1);
const nelFile = new Set(ids);
for (let i = 0; i < quante; i++) {
  conta(ids[i]);
  if (!serve(pool.cl[i], pool.lg[i], pool.r[i])) continue;
  /* Il ruolo letto da EA vale solo se il principale e' ancora fra quelli. */
  const ruolo = 1 << pool.pos[i];
  const primaRuoli = conosciute.get(ids[i])?.[6] ?? 0;
  righe.set(ids[i], [
    pool.g[i], pool.o[i], pool.nat[i], pool.cl[i], pool.lg[i], pool.r[i],
    (primaRuoli & ruolo) !== 0 ? primaRuoli : ruolo,
    olografica(i),
  ]);
}
let tenute = 0;
for (const [id, riga] of conosciute) {
  if (nelFile.has(id) || !serve(riga[3], riga[4], riga[5])) continue;
  righe.set(id, riga);
  conta(id);
  tenute++;
}

const carte = { id: [], g: [], o: [], nat: [], cl: [], lg: [], r: [], pos: [], olo: [] };
const qui = new Map();
let prec = 0;
for (const id of [...righe.keys()].sort((a, b) => a - b)) {
  qui.set(id & GIOCATORE, (qui.get(id & GIOCATORE) ?? 0) + 1);
  carte.id.push(id - prec);
  prec = id;
  righe.get(id).forEach((x, i) => carte[COLONNE[i]].push(x));
}
if (carte.id.length < 5000) throw new Error(`solo ${carte.id.length} carte: non scrivo niente`);
const altre = {};
for (const [g, n] of qui) if (versioni.get(g) !== n) altre[g] = versioni.get(g);

/* Scrive solo se e' cambiato qualcosa: chi pubblica guarda se il file e' diverso. */
const nuovo = JSON.stringify({ album, carte, v: altre });
const vecchio = existsSync(PRIMA) ? JSON.parse(readFileSync(PRIMA, 'utf8')) : {};
const uguale = JSON.stringify({ album: vecchio.album, carte: vecchio.carte, v: vecchio.v }) === nuovo;
if (!uguale || !existsSync(USCITA)) {
  writeFileSync(USCITA, `${JSON.stringify({ versione: 2, generato: new Date().toISOString(), ...JSON.parse(nuovo) })}\n`);
}
console.log(`${Object.keys(album).length} album, ${carte.id.length} carte (${tenute} che fut.gg non ha), ${qui.size} giocatori${uguale ? ', niente di nuovo' : ''}`);
