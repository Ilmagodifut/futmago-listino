/*
 * L'IMPRONTA DELLA GALLERY DI FUT.GG: l'elenco di tutti i set, in una riga.
 *
 * CHIESTO il 03/12/2026: «devi controllare fut.gg in continuazione e appena
 * si aggiorna aggiornare di conseguenza FUTMAGO». Rileggere i ~200 set ogni
 * pochi minuti peserebbe su fut.gg; questa legge solo l'indice e le pagine di
 * categoria (una dozzina) e stampa l'elenco ordinato dei set. Se cambia, il
 * lavoro `galleria.yml` rifa' subito il catalogo intero.
 *
 * Stessa lettura di `indirizzoDeiSet` in scarica.mjs: link delle pagine piu'
 * gli slug che stanno solo nei dati (SD Eibar, Granada CF).
 *
 * Uso:  node tools/gallery/impronta.mjs   (esce con 1 se fut.gg non risponde)
 */
const RADICE = 'https://www.fut.gg';

async function pagina(percorso) {
  const risposta = await fetch(RADICE + percorso, {
    headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    signal: AbortSignal.timeout(20000),
  });
  if (!risposta.ok) throw new Error(`${percorso}: ${risposta.status}`);
  return risposta.text();
}

try {
  const indice = await pagina('/fut-gallery/');
  const categorie = [...new Set([...indice.matchAll(/href="(\/fut-gallery\/[a-z0-9-]+\/)"/g)].map((m) => m[1]))].filter(
    (c) => c !== '/fut-gallery/' && !c.includes('/tags/') && !c.includes('/changelog/'),
  );
  const set = new Set();
  for (const categoria of categorie) {
    await new Promise((r) => setTimeout(r, 350));
    const html = await pagina(categoria);
    for (const m of html.matchAll(/href="(\/fut-gallery\/[a-z0-9-]+\/[a-z0-9-]+\/)"/g)) set.add(m[1]);
    for (const m of html.matchAll(/categoryId:(\d+),name:"(?:[^"\\]|\\.)*",slug:"([a-z0-9-]+)"/g)) set.add(`${categoria}${m[2]}/`);
  }
  if (set.size < 100) throw new Error(`solo ${set.size} set: pagina cambiata?`);
  console.log([...set].sort().join(' '));
} catch (errore) {
  console.error(String(errore instanceof Error ? errore.message : errore));
  process.exit(1);
}
