/*
 * I VOTI DI FUT.GG (GG RATING) PER L'EVO DI FUTMAGO.
 *
 * CHIESTO il 21/12/2026: «non possiamo prendere i meta rating di fut.gg?». Per
 * le carte com'e' adesso si': sono nel file pubblico `player-gg-ratings`. Per
 * quelle evolute no (non esistono ancora): FUTMAGO parte dal voto vero e ci
 * aggiunge il guadagno calcolato.
 *
 * Uso:  node voti-futgg.mjs <cartella di uscita>
 * Scrive voti-futgg.json: { v, quando, id0, d (scarti fra gli id), o (overall),
 * pos (posizione migliore, id di EA), sc (voto x100) }.
 * Se fut.gg non risponde rimette l'ultima copia buona, se c'e', ed esce con 1:
 * il listino dei prezzi non ne dipende.
 */
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';

const [, , uscita = 'listino'] = process.argv;
const NOME = 'voti-futgg.json';
const leggi = async (u) => {
  const r = await fetch(u, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${u}: ${r.status}`);
  return r.json();
};
const ids = (a) => {
  const fuori = [a.id0];
  for (const x of a.d) fuori.push(fuori.at(-1) + x);
  return fuori;
};
try {
  const m = await leggi('https://r2.fut.gg/27/manifest.json');
  const da = (n) => leggi(`https://r2.fut.gg/27/${n}.v${m._version ?? 1}.${m[n]}.json`);
  const [voti, pool] = await Promise.all([da('player-gg-ratings'), da('streamlined-pool')]);
  const n = voti.sc?.length ?? 0;
  /* I due file elencano le stesse carte nello stesso ordine: se no, meglio niente. */
  if (n < 15000 || voti.d?.length !== n - 1 || voti.pos?.length !== n || pool.n !== n || pool.o?.length !== n || pool.id0 !== voti.id0 || ids(voti).at(-1) !== pool.idn) {
    throw new Error(`file non combacianti (${n} voti, ${pool.n} carte)`);
  }
  if (!voti.sc.every((x) => Number.isInteger(x) && x >= 0 && x <= 10000)) throw new Error('voti fuori scala');
  writeFileSync(`${uscita}/${NOME}`, JSON.stringify({ v: 1, quando: new Date().toISOString(), id0: voti.id0, d: voti.d, o: pool.o, pos: voti.pos, sc: voti.sc }));
  copyFileSync(`${uscita}/${NOME}`, NOME);
  console.log(`voti fut.gg: ${n} carte`);
} catch (errore) {
  if (existsSync(NOME)) copyFileSync(NOME, `${uscita}/${NOME}`);
  console.error(`voti fut.gg saltati: ${errore instanceof Error ? errore.message : errore}`);
  process.exit(1);
}
