import test from "node:test";
import assert from "node:assert/strict";
import { pokemonAnimatedSpriteUrl, pokemonOfficialArtworkUrl, pokemonSpriteUrl } from "../src/lib/pokemon-api.ts";
import { withPokemonMetadata } from "../src/lib/pokemon-api.server.ts";

test("Eula sprite URLs support side, shiny and alternate forms", () => {
  assert.equal(pokemonSpriteUrl(25), "https://pokeapi.eulaorg.app/api/sprites/25?variant=front");
  assert.equal(pokemonSpriteUrl(6, true, true, 1), "https://pokeapi.eulaorg.app/api/sprites/6?variant=back-shiny&form=1");
});

test("battle and gym imagery prefers the site's animated Pokémon GIFs", () => {
  assert.equal(pokemonAnimatedSpriteUrl(25), "https://raw.githubusercontent.com/kelin132/animated-pokemon-gifs/master/25.gif");
  assert.equal(pokemonAnimatedSpriteUrl(25, true), "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/back/25.gif");
  assert.equal(pokemonOfficialArtworkUrl(698), "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/698.png");
});

test("species metadata enriches a snapshot without changing saved gameplay state", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async url => {
    calls++;
    assert.equal(String(url), "https://pokeapi.eulaorg.app/api/pokemon/25/all");
    return Response.json({ Name: "Pikachu", Types: ["ELECTRIC"] });
  };
  try {
    const doc = { pokedexId: 25, level: 57, hp: 3, maxHp: 190, attack: 150, nickname: "Sparky",
      moves: [{ name: "Thunderbolt", pp: 4 }], shiny: true, imageUrl: "old-host" };
    const p = await withPokemonMetadata(doc);
    assert.equal(p.name, "Pikachu");
    assert.deepEqual(p.types, ["electric"]);
    assert.equal(p.hp, 3);
    assert.equal(p.level, 57);
    assert.equal(p.attack, 150);
    assert.deepEqual(p.moves, doc.moves);
    assert.equal(p.nickname, "Sparky");
    assert.equal(p.imageUrl, pokemonSpriteUrl(25, false, true));
    assert.equal(doc.imageUrl, "old-host");
    await withPokemonMetadata(doc);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test("an API outage still allows saved Pokémon into battles", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("offline"); };
  try {
    const doc = { pokedexId: 6, name: "Charizard", types: ["fire", "dragon"], hp: 7, form: 1 };
    const p = await withPokemonMetadata(doc);
    assert.equal(p.name, doc.name);
    assert.deepEqual(p.types, doc.types);
    assert.equal(p.hp, 7);
    assert.equal(p.backSpriteUrl, pokemonSpriteUrl(6, true, false, 1));
  } finally { globalThis.fetch = original; }
});

test("official PokéAPI supplies species metadata when Eula is unavailable", async () => {
  const original = globalThis.fetch;
  let requests: string[] = [];
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    if (requests.length === 1) throw new Error("Eula is offline");
    return Response.json({ name: "amaura", types: [{ type: { name: "rock" } }, { type: { name: "ice" } }] });
  };
  try {
    const pokemon = await withPokemonMetadata({ pokedexId: 698 });
    assert.equal(pokemon.name, "amaura");
    assert.deepEqual(pokemon.types, ["rock", "ice"]);
    assert.equal(requests[1], "https://pokeapi.co/api/v2/pokemon/698/");
  } finally { globalThis.fetch = original; }
});
