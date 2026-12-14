/*
 * UNA RARITA' CONOSCIUTA NON SI PERDE.
 *
 * TROVATO il 13/12/2026: l'album Icons era passato da 12,157,161 a 12,157, e
 * 18 Icone (Zidane, Pirlo...) erano sparite. Parte delle rarita' si ricava dalla
 * formazione d'esempio di fut.gg, che cambia: se oggi non c'e' una 161, la
 * 161 spariva dall'album. Qui si riaggiungono quelle del catalogo online.
 */
const DI_PARTENZA = { 'rarities/icons': [161] };
const idDi = (percorso) => String(percorso).replace(/^\/?fut-gallery\//, '').replace(/^\/|\/$/g, '');

export function conRaritaConosciute(set, online) {
  const prima = new Map((online?.album ?? []).map((a) => [idDi(a.id), a.rarita ?? []]));
  return set.map((s) => {
    if (!(s.rarita?.length > 0)) return s;
    const id = idDi(s.id);
    const tutte = new Set([...s.rarita, ...(prima.get(id) ?? []), ...(DI_PARTENZA[id] ?? [])]);
    return { ...s, rarita: [...tutte].sort((a, b) => a - b) };
  });
}
