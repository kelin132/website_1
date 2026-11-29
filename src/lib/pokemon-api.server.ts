import { POKEMON_API_ORIGIN, pokemonSpriteUrl } from "./pokemon-api.ts";

type Species = { Name: string; Types: string[] };
const cache = new Map<number, { expires: number; data: Promise<Species | null> }>();

async function species(id: number): Promise<Species | null> {
  const hit = cache.get(id);
  if (hit && hit.expires > Date.now()) return hit.data;
  const data = (async () => {
    try {
      const response = await fetch(`${POKEMON_API_ORIGIN}/api/pokemon/${id}/all`, {
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error(`Eula API error ${response.status}`);
      const raw: unknown = await response.json();
      if (!raw || typeof raw !== "object") throw new Error("Invalid Eula response");
      const record = raw as Record<string, unknown>;
      if (typeof record.Name !== "string" || !Array.isArray(record.Types) ||
        !record.Types.every((type) => typeof type === "string")) throw new Error("Invalid Eula species");
      return { Name: record.Name, Types: record.Types as string[] };
    } catch {
      try {
        const response = await fetch(`https://pokeapi.co/api/v2/pokemon/${id}/`, {
          signal: AbortSignal.timeout(4000),
          headers: { Accept: "application/json", "User-Agent": "AIDORU-Pokemon/1.0" },
        });
        if (!response.ok) return null;
        const raw: unknown = await response.json();
        if (!raw || typeof raw !== "object") return null;
        const record = raw as Record<string, unknown>;
        const types = Array.isArray(record.types)
          ? record.types.map((entry) =>
              entry && typeof entry === "object" &&
              "type" in entry &&
              entry.type && typeof entry.type === "object" &&
              "name" in entry.type && typeof entry.type.name === "string"
                ? entry.type.name : "",
            ).filter(Boolean)
          : [];
        return typeof record.name === "string" && types.length
          ? { Name: record.name, Types: types } : null;
      } catch { return null; }
    }
  })();
  if (cache.size >= 1025) cache.delete(cache.keys().next().value!);
  // Cache failures briefly so an API outage does not stall each battle read.
  cache.set(id, { expires: Date.now() + 30_000, data });
  void data.then((result) => {
    if (result) cache.set(id, { expires: Date.now() + 3_600_000, data });
  });
  return data;
}

/** Read-only enrichment: never replace owned HP, level, stats, moves or nickname. */
export async function withPokemonMetadata(doc: Record<string, unknown>) {
  const id = Number(doc.pokedexId);
  if (!Number.isInteger(id) || id < 1 || id > 1025) return doc;
  const raw = await species(id);
  const form = Math.max(0, Math.floor(Number(doc.form) || 0));
  const front = pokemonSpriteUrl(id, false, Boolean(doc.shiny), form);
  return {
    ...doc,
    name: doc.name || raw?.Name || "Unknown",
    types: Array.isArray(doc.types) && doc.types.length ? doc.types : raw?.Types.map(t => t.toLowerCase()),
    imageUrl: front, frontSpriteUrl: front,
    backSpriteUrl: pokemonSpriteUrl(id, true, Boolean(doc.shiny), form),
  };
}
