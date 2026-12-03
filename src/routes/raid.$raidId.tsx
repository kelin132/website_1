import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, LoaderCircle, Music2, Shield, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppShell } from "@/components/aidoru/AppShell";
import { POKEMON_PLACEHOLDER, pokemonAnimatedSpriteUrl, pokemonOfficialArtworkUrl, pokemonOfficialSpriteUrl, pokemonSpriteUrl } from "@/lib/pokemon-api";
import { fetchPokemonRaidRoom, joinPokemonRaidRoom, takePokemonRaidAction } from "@/lib/aidoru.functions";
import type { BattlePokemon, PokemonRaidAction, PokemonRaidBoss, PokemonRaidRoom } from "@/lib/game";

const RAID_PREVIEW_IMAGE = "https://aidoru.zone.id/raid-preview.png";

export const Route = createFileRoute("/raid/$raidId")({
  head: () => ({
    meta: [
      { title: "Pokémon Raid — AIDORU" },
      { name: "description", content: "Team up with other trainers to take down a legendary raid boss." },
      { property: "og:title", content: "AIDORU Pokémon Raids" },
      { property: "og:description", content: "Join a team of 2 or 4 trainers and battle a legendary Pokémon together." },
      { property: "og:image", content: RAID_PREVIEW_IMAGE },
      { property: "og:image:alt", content: "AIDORU Pokémon raid artwork" },
      { property: "og:image:type", content: "image/png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: RAID_PREVIEW_IMAGE },
    ],
  }),
  component: PokemonRaidPage,
});

function PokemonRaidPage() {
  const { raidId } = Route.useParams();
  return (
    <AppShell title="Pokémon Raid" subtitle="Team up, take turns, and face a legendary together." hidePageHeading>
      <PokemonRaidRoomView reference={raidId} />
    </AppShell>
  );
}

function PokemonRaidRoomView({ reference }: { reference: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["aidoru", "pokemon-raid", reference] as const;
  const load = useServerFn(fetchPokemonRaidRoom);
  const joinFn = useServerFn(joinPokemonRaidRoom);
  const act = useServerFn(takePokemonRaidAction);
  const pending = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [watchTab, setWatchTab] = useState<"latest" | "movesets" | "feed">("movesets");
  const [battleMotion, setBattleMotion] = useState<"idle" | "trainers" | "boss" | "exchange">("idle");
  const [combatEffect, setCombatEffect] = useState<{ id: string; text: string; damage: string | null } | null>(null);
  const query = useQuery({
    queryKey,
    queryFn: () => load({ data: { reference } }),
    refetchInterval: (current) => {
      if (pending.current) return false;
      const status = current.state.data?.status;
      return status === "active" ? 1100 : status === "waiting" ? 2600 : false;
    },
    retry: false,
  });
  const animationRoom = query.data as PokemonRaidRoom | undefined;
  const recentActionLog = animationRoom?.log.slice(-4).join(" ") ?? "";
  const combatEvent = animationRoom?.log.slice(-6).reverse().find((line) => / used .+ for [\d,]+ damage|struck back for [\d,]+ damage/i.test(line)) ?? "";
  const animationStatus = animationRoom?.status;
  const animationRound = animationRoom?.round;
  const mutation = useMutation({
    mutationFn: (action: PokemonRaidAction) => act({ data: { reference, action } }),
    onMutate: async () => { pending.current = true; await queryClient.cancelQueries({ queryKey }); },
    onSuccess: (room) => queryClient.setQueryData(queryKey, room),
    onSettled: () => { pending.current = false; },
  });
  const joinMutation = useMutation({
    mutationFn: () => joinFn({ data: { reference } }),
    onSuccess: (room) => queryClient.setQueryData(queryKey, room),
  });
  const redirected = useRef(false);
  useEffect(() => {
    const message = query.error instanceof Error ? query.error.message : "";
    if (!query.isError || redirected.current || !/^not signed in\.$/i.test(message)) return;
    redirected.current = true;
    const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.location.assign(`/?returnTo=${encodeURIComponent(returnTo)}`);
  }, [query.error, query.isError]);
  useEffect(() => {
    if (animationStatus !== "active") {
      setBattleMotion("idle");
      return;
    }
    const trainersAttacked = / used .+ for [\d,]+ damage/i.test(recentActionLog);
    const bossAttacked = / struck back for [\d,]+ damage/i.test(recentActionLog);
    if (!trainersAttacked && !bossAttacked) {
      setBattleMotion("idle");
      return;
    }
    setBattleMotion(trainersAttacked && bossAttacked ? "exchange" : trainersAttacked ? "trainers" : "boss");
    const timer = window.setTimeout(() => setBattleMotion("idle"), 820);
    return () => window.clearTimeout(timer);
  }, [recentActionLog, animationRound, animationStatus]);
  useEffect(() => {
    if (!combatEvent || animationStatus !== "active") {
      setCombatEffect(null);
      return;
    }
    const damage = combatEvent.match(/for ([\d,]+) damage/i)?.[1] ?? null;
    const id = `${animationRound ?? 0}:${combatEvent}`;
    setCombatEffect({ id, text: combatEvent, damage });
    const timer = window.setTimeout(() => setCombatEffect(null), 1450);
    return () => window.clearTimeout(timer);
  }, [combatEvent, animationRound, animationStatus]);

  if (query.isLoading) return <RaidState icon={<LoaderCircle className="size-7 animate-spin" />} title="Opening the raid…" />;
  if (query.isError || !query.data) return <RaidState icon={<Shield className="size-7" />} title={query.error instanceof Error ? query.error.message : "This raid is not available."} />;
  const room = query.data as PokemonRaidRoom;
  const me = room.currentMemberIndex === null ? null : room.members[room.currentMemberIndex];
  const myTurn = room.status === "active" && room.currentMemberIndex === room.turnIndex;
  const currentTrainer = room.turnIndex === null ? null : room.members[room.turnIndex];
  const share = async () => {
    const link = `${window.location.origin}/raid/${encodeURIComponent(room.code)}`;
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 1500); }
    catch { setNotice(`Invite code: ${room.code}`); }
  };
  const perform = (action: PokemonRaidAction) => {
    if (pending.current) return;
    pending.current = true;
    setNotice(null);
    mutation.mutate(action, { onError: (error) => setNotice(error instanceof Error ? error.message : "That raid action failed.") });
  };
  const activePokemon = me?.party[me.activeIndex] ?? null;
  const visibleMember = me ?? currentTrainer ?? room.members[0];
  const visiblePokemon = visibleMember?.party?.[visibleMember.activeIndex];
  const healthPercent = Math.max(0, Math.min(100, room.boss.hp / room.boss.maxHp * 100));
  const lastAction = room.log.at(-1);

  return (
    <div className="raid-watch-page mx-auto max-w-[900px] pb-12 text-white">
      <a href="/battle?view=raids" className="raid-back-link"><ArrowLeft className="size-4" />Back to raids</a>

      <section className={`raid-scene raid-motion-${battleMotion}`} aria-label={`${room.boss.name} co-op raid battle`}>
        <div className="raid-scene-sky" aria-hidden="true" />
        <div className="raid-scene-status">
          <span className={`raid-status-light ${room.status}`} />
          {room.status === "active" ? "Raid in progress" : room.status === "waiting" ? "Assembling the team" : room.status === "won" ? "Raid cleared" : "Raid ended"}
        </div>
        <div className="raid-audio-control"><RaidSoundscape room={room} /></div>
        <div className="raid-boss-hud">
          <div className="raid-boss-title"><strong>{room.boss.name}</strong><span>Lv. {room.boss.level}</span></div>
          <div className="raid-boss-health">
            <span className="raid-health-orb" />
            <span className="raid-health-track"><span style={{ width: `${healthPercent}%` }} /></span>
            <span className="raid-health-value">{room.boss.hp.toLocaleString()} / {room.boss.maxHp.toLocaleString()} HP</span>
          </div>
        </div>
        <div key={combatEffect?.id ?? lastAction} className={`raid-stage-message ${combatEffect ? "is-impact" : ""}`} aria-live="polite">
          {combatEffect?.text ?? lastAction ?? (room.status === "waiting" ? "Waiting for trainers to join…" : room.status === "won" ? `${room.boss.name} was defeated!` : `${room.boss.name} is ready to battle`)}
        </div>
        {combatEffect?.damage && <span key={combatEffect.id} className="raid-damage-pop" aria-hidden="true">−{combatEffect.damage}</span>}
        <div className="raid-player-platform" aria-hidden="true" />
        <div className="raid-team-on-field" aria-label="Active Pokémon on the field">
          {room.members.map((member, index) => {
            const pokemon = member.party[member.activeIndex];
            if (!pokemon) return null;
            const hp = Math.max(0, Math.min(100, pokemon.hp / pokemon.maxHp * 100));
            const primaryTrainer = room.turnIndex === null ? index === 0 : room.turnIndex === index;
            const currentTurn = primaryTrainer && (room.status === "active" || room.status === "waiting");
            return (
              <figure key={`${room.code}-field-${index}`} className={`raid-field-trainer ${currentTurn ? "is-current-turn" : ""} ${pokemon.hp <= 0 ? "is-fainted" : ""}`}>
                <AnimatedRaidPokemon pokemon={pokemon} side="me" alt={`${pokemon.displayName}, ${member.name}'s active Pokémon`} />
                <figcaption>{member.name}</figcaption>
                <span className="raid-trainer-hp"><span style={{ width: `${hp}%` }} /></span>
              </figure>
            );
          })}
        </div>
        <div className="raid-boss-platform" aria-hidden="true" />
        <div className={`raid-boss-mover ${battleMotion === "boss" || battleMotion === "exchange" ? "is-attacking" : ""}`}>
          <RaidBossSprite boss={room.boss} />
        </div>
      </section>

      <section className="raid-watch-content">
        <div className="raid-watch-title">
          <h1>{me ? "Raid battle" : "Watching this raid"}</h1>
          <span className="raid-turn-caption">{myTurn ? "Your turn to move" : room.status === "active" ? `${currentTrainer?.name ?? "Next trainer"}'s turn` : room.status === "waiting" ? "Gather your team" : room.status === "won" ? "Victory" : "Battle complete"}</span>
        </div>
        <div className="raid-watch-actions">
          <button type="button" onClick={() => void share()} className="raid-share-button">
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "Link copied" : "Share watch link"}
          </button>
          <a href="/battle?view=raids" className="raid-leave-link">
            {room.currentMemberIndex === null ? "Leave spectator view" : "Back to raids"}
          </a>
        </div>

        {room.status === "waiting" && (
          <div className="raid-waiting-line">
            {me
              ? <>Share code <strong>{room.code}</strong> with your teammates. The raid starts when {room.teamSize - room.members.length} more trainer{room.teamSize - room.members.length === 1 ? " joins" : "s join"}.</>
              : <>Join this open raid with your full party.</>}
            {!me && <button type="button" disabled={joinMutation.isPending} onClick={() => joinMutation.mutate()}>{joinMutation.isPending ? "Joining…" : "Join raid"}</button>}
          </div>
        )}
        {joinMutation.isError && <p role="alert" className="raid-error">{joinMutation.error instanceof Error ? joinMutation.error.message : "Unable to join this raid."}</p>}

        <div className="raid-watch-tabs" role="tablist" aria-label="Raid information">
          {(["latest", "movesets", "feed"] as const).map((tab) => (
            <button key={tab} type="button" role="tab" aria-selected={watchTab === tab} onClick={() => setWatchTab(tab)}>
              {tab === "movesets" ? "Active movesets" : tab === "latest" ? "Latest" : "Feed"}
            </button>
          ))}
        </div>

        {watchTab === "latest" && (
          <div className="raid-latest-view">
            <p className="raid-section-kicker">Latest</p>
            <p className="raid-latest-action">{lastAction ?? "The trainers are getting ready for battle."}</p>
            <div className="raid-team-summary">
              {room.members.map((member, index) => <span key={`${room.code}-trainer-${index}`} className={room.turnIndex === index && room.status === "active" ? "is-current-turn" : ""}><i />{member.name}{room.currentMemberIndex === index ? " · You" : ""}</span>)}
            </div>
            {room.status === "won" && <p className="raid-reward-note">Every Pokémon in the raid parties earned {room.boss.xpReward.toLocaleString()} XP.</p>}
          </div>
        )}

        {watchTab === "movesets" && (
          <div className="raid-moveset-view">
            {visiblePokemon && visibleMember && (
              <div className="raid-current-pokemon">
                <AnimatedRaidPokemon pokemon={visiblePokemon} side="me" alt="" />
                <div className="raid-current-pokemon-info">
                  <div className="raid-current-pokemon-title"><strong>{visiblePokemon.displayName}</strong><span>Lv. {visiblePokemon.level}</span></div>
                  <p>{visibleMember.name}{visibleMember === me ? " · Your active Pokémon" : " · Active teammate"}</p>
                  <div className="raid-party-meter"><span style={{ width: `${Math.max(0, Math.min(100, visiblePokemon.hp / visiblePokemon.maxHp * 100))}%` }} /></div>
                  <small>{visiblePokemon.hp} / {visiblePokemon.maxHp} HP</small>
                </div>
              </div>
            )}
            {myTurn && activePokemon ? (
              <>
              <div className="raid-move-prompt"><span>YOUR TURN</span><strong>Choose a move for {activePokemon.displayName}</strong></div>
              <div className="raid-move-grid" aria-label="Choose a damaging move">
                {activePokemon.moves.map((move, index) => (
                  <button key={`${move.name}-${index}`} type="button" aria-label={`Use ${move.name}, ${move.type} type, power ${move.power}`} className={`raid-move-button raid-type-${move.type.toLowerCase().replace(/[^a-z]/g, "")}`} disabled={mutation.isPending} onClick={() => perform({ type: "move", moveIndex: index })}>
                    <span className="raid-move-heading"><strong>{move.name}</strong><span>{move.type}</span></span>
                    <small>Power {move.power} · Accuracy {move.accuracy ?? 100}%</small>
                  </button>
                ))}
              </div>
              </>
            ) : room.status === "active" ? (
              <p className="raid-waiting-turn">{me ? `Waiting for ${currentTrainer?.name ?? "your teammate"} to choose a move.` : `Waiting for ${currentTrainer?.name ?? "the next trainer"} to choose a move.`}</p>
            ) : room.status === "won" ? (
              <p className="raid-reward-note">{room.boss.name} was defeated. Every Pokémon in every party received {room.boss.xpReward.toLocaleString()} XP.</p>
            ) : room.status === "lost" ? (
              <p className="raid-waiting-turn">The raid team ran out of Pokémon. Healing items cannot be used in raids.</p>
            ) : (
              <p className="raid-waiting-turn">The team is assembling. Your moves appear here when the raid begins.</p>
            )}
            {notice && <p role="status" className="raid-error">{notice}</p>}
            {mutation.isError && <p role="alert" className="raid-error">{mutation.error instanceof Error ? mutation.error.message : "That raid action failed."}</p>}
            <div className="raid-party-list">
              {room.members.map((member, memberIndex) => (
                <section key={`${room.code}-moveset-${memberIndex}`} className="raid-party-section">
                  <h2>{member.name}{room.currentMemberIndex === memberIndex ? " · You" : ""}{room.turnIndex === memberIndex && room.status === "active" ? <span> · Choosing now</span> : ""}</h2>
                  <div className="raid-party-grid">
                    {member.party.map((pokemon, pokemonIndex) => {
                      const hp = Math.max(0, Math.min(100, pokemon.hp / pokemon.maxHp * 100));
                      const xp = pokemon.xpNeeded ? Math.max(0, Math.min(100, Number(pokemon.xp ?? 0) / pokemon.xpNeeded * 100)) : 0;
                      const selected = member.activeIndex === pokemonIndex;
                      return (
                        <button key={pokemon.id} type="button" aria-pressed={selected} disabled={!myTurn || memberIndex !== room.currentMemberIndex || selected || pokemon.hp <= 0 || mutation.isPending} onClick={() => perform({ type: "switch", pokemonIndex })} className={`raid-party-pokemon ${selected ? "is-active" : ""} ${pokemon.hp <= 0 ? "is-fainted" : ""}`}>
                          <AnimatedRaidPokemon pokemon={pokemon} side="me" alt="" loading="lazy" />
                          <span className="raid-party-pokemon-name">{pokemon.displayName}</span>
                          <span className="raid-party-pokemon-level">Lv. {pokemon.level}</span>
                          <span className="raid-party-meter"><span style={{ width: `${hp}%` }} /></span>
                          <small>{pokemon.hp}/{pokemon.maxHp} HP</small>
                          <span className="raid-party-xp-meter"><span style={{ width: `${xp}%` }} /></span>
                          <small className="raid-party-xp-label">{Number(pokemon.xp ?? 0).toLocaleString()} XP</small>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}

        {watchTab === "feed" && (
          <ol className="raid-feed-list" aria-live="polite">
            {[...room.log].reverse().map((line, index) => <li key={`${line}-${index}`} className={index === 0 ? "is-latest" : ""}>{line}</li>)}
            {!room.log.length && <li>The raid feed will appear here once the battle starts.</li>}
          </ol>
        )}
      </section>
      {joinMutation.isPending && <div className="sr-only" aria-live="polite">Joining raid team</div>}
    </div>
  );
}

function RaidSoundscape({ room }: { room: PokemonRaidRoom }) {
  const [enabled, setEnabled] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const cryRef = useRef<HTMLAudioElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const previousLogLength = useRef(room.log.length);

  const toggleSound = () => {
    const music = musicRef.current ?? new Audio("/battle-music/mus_vs_wild.mp3");
    musicRef.current = music;
    music.loop = true;
    music.volume = 0.16;
    if (enabled && !autoplayBlocked) {
      music.pause();
      setEnabled(false);
      return;
    }
    setEnabled(true);
    void music.play()
      .then(() => setAutoplayBlocked(false))
      .catch(() => setAutoplayBlocked(true));
  };

  useEffect(() => {
    if (!enabled) {
      previousLogLength.current = room.log.length;
      return;
    }
    const newLines = room.log.slice(previousLogLength.current);
    previousLogLength.current = room.log.length;
    const attack = [...newLines].reverse().find((line) => / used .+ for [\d,]+ damage|struck back for [\d,]+ damage/i.test(line));
    if (!attack) return;

    const allPokemon = room.members.flatMap((member) => member.party);
    const pokemon = allPokemon.find((entry) => {
      const names = [entry.displayName, entry.name].filter(Boolean).map((name) => name.toLowerCase());
      return names.some((name) => name.length > 1 && attack.toLowerCase().includes(name));
    });
    const pokedexId = Number(pokemon?.pokedexId || room.boss.pokedexId);
    if (pokedexId > 0) {
      const cry = cryRef.current ?? new Audio();
      cryRef.current = cry;
      cry.src = `https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${pokedexId}.ogg`;
      cry.volume = 0.3;
      cry.currentTime = 0;
      void cry.play().catch(() => undefined);
    }

    const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    audioContextRef.current ??= new AudioContextCtor();
    const context = audioContextRef.current;
    void context.resume().catch(() => undefined);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = /struck back/i.test(attack) ? "sawtooth" : "triangle";
    oscillator.frequency.setValueAtTime(/struck back/i.test(attack) ? 175 : 440, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(/struck back/i.test(attack) ? 82 : 660, context.currentTime + 0.16);
    gain.gain.setValueAtTime(0.035, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.18);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.19);
  }, [enabled, room.boss.pokedexId, room.log, room.members]);

  useEffect(() => () => {
    musicRef.current?.pause();
    cryRef.current?.pause();
    void audioContextRef.current?.close().catch(() => undefined);
  }, []);

  return (
    <button type="button" className={`raid-audio-toggle ${enabled && !autoplayBlocked ? "is-on" : ""}`} onClick={toggleSound} aria-pressed={enabled && !autoplayBlocked} aria-label={enabled && !autoplayBlocked ? "Turn raid music and Pokémon cries off" : "Turn raid music and Pokémon cries on"}>
      {enabled && !autoplayBlocked ? <Music2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
      <span>{autoplayBlocked ? "Tap for sound" : enabled ? "Sound on" : "Sound off"}</span>
    </button>
  );
}

function AnimatedRaidPokemon({ pokemon, side, alt, loading = "eager" }: {
  pokemon: BattlePokemon;
  side: "me" | "foe";
  alt: string;
  loading?: "eager" | "lazy";
}) {
  const sources = raidPokemonSpriteSources(pokemon, side);
  const [sourceIndex, setSourceIndex] = useState(0);
  const sourceKey = `${pokemon.id}-${pokemon.pokedexId}-${pokemon.form ?? 0}-${pokemon.shiny}-${side}`;
  useEffect(() => setSourceIndex(0), [sourceKey]);
  const source = sources[Math.min(sourceIndex, sources.length - 1)] ?? POKEMON_PLACEHOLDER;
  const isBackSprite = /\/back(?:[_/?-]|$)/i.test(source) || /[?&]variant=back(?:-shiny)?(?:&|$)/i.test(source) || source === pokemon.backSpriteUrl;
  const shouldFlip = side === "me" ? !isBackSprite : isBackSprite;
  return (
    <img
      className="raid-animated-pokemon"
      src={source}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={sourceIndex === 0 ? "high" : "auto"}
      style={{ transform: shouldFlip ? "scaleX(-1)" : "scaleX(1)" }}
      onError={() => setSourceIndex((current) => Math.min(current + 1, sources.length - 1))}
    />
  );
}

function raidPokemonSpriteSources(pokemon: BattlePokemon, side: "me" | "foe") {
  const id = Math.max(1, Math.floor(Number(pokemon.pokedexId) || 1));
  const isBack = side === "me";
  const form = Math.max(0, Math.floor(pokemon.form || 0));
  const localGif = !form && !pokemon.shiny && !isBack && id <= 500 ? `/pokemon-gifs/${id}.gif` : "";
  const animated = form || pokemon.shiny ? "" : pokemonAnimatedSpriteUrl(id, isBack);
  const showdown = form ? "" : `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${isBack ? "back/" : ""}${pokemon.shiny ? "shiny/" : ""}${id}.gif`;
  const front = pokemonSpriteUrl(id, false, pokemon.shiny, form);
  const back = pokemonSpriteUrl(id, true, pokemon.shiny, form);
  const stored = side === "me" ? pokemon.backSpriteUrl : pokemon.frontSpriteUrl;
  const providerSprite = stored?.startsWith("https://pokeapi.eulaorg.app/") ? stored : "";
  return [...new Set([
    localGif, animated, showdown, providerSprite,
    isBack ? back : front, pokemonOfficialSpriteUrl(id, isBack, pokemon.shiny),
    pokemonOfficialSpriteUrl(id, false, pokemon.shiny), front,
    pokemonOfficialArtworkUrl(id), POKEMON_PLACEHOLDER,
  ].filter(Boolean))];
}

function RaidBossSprite({ boss }: { boss: PokemonRaidBoss }) {
  const sources = [
    boss.imageUrl,
    pokemonAnimatedSpriteUrl(boss.pokedexId),
    pokemonOfficialArtworkUrl(boss.pokedexId),
    pokemonOfficialSpriteUrl(boss.pokedexId),
    pokemonSpriteUrl(boss.pokedexId),
    POKEMON_PLACEHOLDER,
  ];
  const [sourceIndex, setSourceIndex] = useState(0);
  useEffect(() => setSourceIndex(0), [boss.id, boss.imageUrl]);
  return (
    <img
      className="raid-boss-art"
      src={sources[Math.min(sourceIndex, sources.length - 1)]}
      alt={`${boss.name}, facing the trainers`}
      loading="eager"
      decoding="async"
      onError={() => setSourceIndex((current) => Math.min(current + 1, sources.length - 1))}
    />
  );
}

function RaidState({ icon, title }: { icon: ReactNode; title: string }) {
  return <div className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center gap-4 rounded-3xl border border-white/10 bg-white/[.025] p-6 text-center text-slate-200"><span className="text-cyan-100">{icon}</span><p>{title}</p><a href="/battle" className="rounded-xl border border-white/10 px-4 py-2 text-sm hover:bg-white/5">Return to battle lobby</a></div>;
}
