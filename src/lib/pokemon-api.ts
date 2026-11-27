/** Public, browser-safe sprite URL builder. Images are selected by Eula. */
export const POKEMON_API_ORIGIN = "https://pokeapi.eulaorg.app";

export function pokemonSpriteUrl(id: number, back = false, shiny = false, form = 0) {
  return `${POKEMON_API_ORIGIN}/api/sprites/${Math.max(1, Math.floor(id))}?variant=${back ? "back" : "front"}${shiny ? "-shiny" : ""}${form ? `&form=${form}` : ""}`;
}
