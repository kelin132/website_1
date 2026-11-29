/** Public, browser-safe sprite URL builder. Images are selected by Eula. */
export const POKEMON_API_ORIGIN = "https://pokeapi.eulaorg.app";

export function pokemonSpriteUrl(id: number, back = false, shiny = false, form = 0) {
  return `${POKEMON_API_ORIGIN}/api/sprites/${Math.max(1, Math.floor(id))}?variant=${back ? "back" : "front"}${shiny ? "-shiny" : ""}${form ? `&form=${form}` : ""}`;
}

export function pokemonAnimatedSpriteUrl(id: number, back = false) {
  const safeId = Math.max(1, Math.floor(id));
  return back
    ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/back/${safeId}.gif`
    : `https://raw.githubusercontent.com/kelin132/animated-pokemon-gifs/master/${safeId}.gif`;
}

export function pokemonOfficialSpriteUrl(id: number, back = false, shiny = false) {
  const safeId = Math.max(1, Math.floor(id));
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${back ? "back/" : ""}${shiny ? "shiny/" : ""}${safeId}.png`;
}

export function pokemonOfficialArtworkUrl(id: number) {
  const safeId = Math.max(1, Math.floor(id));
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${safeId}.png`;
}

// A visible last-resort image instead of silently hiding a Pokémon on failure.
export const POKEMON_PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><circle cx="64" cy="64" r="54" fill="#f8fafc" stroke="#64748b" stroke-width="6"/><path d="M10 64a54 54 0 0 1 108 0Z" fill="#ec4899"/><path d="M10 64h108" stroke="#64748b" stroke-width="6"/><circle cx="64" cy="64" r="17" fill="#fff" stroke="#64748b" stroke-width="6"/></svg>',
)}`;
