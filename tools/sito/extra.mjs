/**
 * NOMI E SFONDI PER LA PAGINA ALBUM DEL SITO (ilmagodifut.com/album-web-app-fc27).
 *
 * CHIESTO il 27/12/2026: le soluzioni album del sito si aggiornano da sole. Le
 * carte e i prezzi la pagina li legge gia' dai rami `carte` e `dati`; qui ci sono
 * solo le due cose che li' mancano: come si chiama un calciatore mai visto e
 * lo sfondo di una rarita' nuova. FUTMAGO non usa questo ramo.
 *
 * uso: node tools/sito/extra.mjs <cartella nuova> [cartella di prima]
 * Se qualcosa non e' sano esce con errore e resta pubblicato quello di prima.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [USCITA, PRIMA = ''] = process.argv.slice(2);
const EA = 'https://www.ea.com/ea-sports-fc/ultimate-team/web-app/content/27A3C9F1-6B2E-4D7A-8C1F-2E9B5A4D6C7E/2027/fut/items/web/players.json';
const CARTE = 'https://raw.githubusercontent.com/Ilmagodifut/futmago-listino/carte/carte-fc27.json';
const R2 = 'https://r2.fut.gg/27';
const chiedi = async (u) => {
  const r = await fetch(u, { headers: { accept: 'application/json, image/webp' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${r.status} su ${u}`);
  return r;
};
const json = async (u) => (await chiedi(u)).json();

const prima = PRIMA && existsSync(`${PRIMA}/extra.json`) ? JSON.parse(readFileSync(`${PRIMA}/extra.json`, 'utf8')) : { nomi: {}, sfondi: {} };
mkdirSync(USCITA, { recursive: true });

const [ea, carte, m] = await Promise.all([json(EA), json(CARTE), json(`${R2}/manifest.json`)]);
const gente = [...(ea.LegendsPlayers ?? []), ...(ea.Players ?? [])];
if (gente.length < 15000 || carte.carte.id.length < 5000) throw new Error('dati corti: non scrivo niente');
const core = await json(`${R2}/fc-core-data.v${m._version ?? 1}.${m['fc-core-data']}.json`);

/* Solo i calciatori che hanno una carta da album: nome intero e nome corto. */
const servono = new Set();
let id = 0;
for (const d of carte.carte.id) servono.add((id += d) & 0xffffff);
const nomi = { ...prima.nomi };
for (const p of gente) {
  if (!servono.has(p.id)) continue;
  const intero = p.c || `${p.f ?? ''} ${p.l ?? ''}`.trim();
  if (intero) nomi[p.id] = [intero, p.c || p.l || p.f];
}

/* Gli sfondi delle rarita' speciali, gia' piccoli. Uno gia' preso non si riscarica. */
const inUso = new Set(carte.carte.r);
const sfondi = {};
for (const r of core.rarities ?? []) {
  if (!inUso.has(r.eaId) || !r.isSpecial || !r.imagePath) continue;
  const chiave = r.imagePath.split('.').at(-2).slice(0, 10);
  const file = `${r.eaId}-${chiave}.webp`;
  try {
    if (PRIMA && existsSync(`${PRIMA}/${file}`)) copyFileSync(`${PRIMA}/${file}`, `${USCITA}/${file}`);
    else {
      const b = Buffer.from(await (await chiedi(`https://game-assets.fut.gg/cdn-cgi/image/quality=80,format=webp,width=288/${r.imagePath}`)).arrayBuffer());
      if (b.length < 2000 || b.toString('latin1', 8, 12) !== 'WEBP') throw new Error('non e\' una webp');
      writeFileSync(`${USCITA}/${file}`, b);
    }
    sfondi[r.eaId] = [file, /^[0-9a-f]{6}$/i.test(r.textColor?.[0] ?? '') ? `#${r.textColor[0]}` : '#ffffff'];
  } catch (e) {
    console.error(`sfondo ${r.eaId} non preso: ${e.message}`);
    const v = prima.sfondi[r.eaId];
    if (v && existsSync(`${PRIMA}/${v[0]}`)) { copyFileSync(`${PRIMA}/${v[0]}`, `${USCITA}/${v[0]}`); sfondi[r.eaId] = v; }
  }
}
writeFileSync(`${USCITA}/extra.json`, JSON.stringify({ versione: 1, nomi, sfondi }));
console.log(`${Object.keys(nomi).length} nomi su ${servono.size} calciatori, ${Object.keys(sfondi).length} sfondi`);
