import { createFileRoute } from "@tanstack/react-router";
import { Outlet, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Clipboard, Eye, LoaderCircle, Plus, Swords } from "lucide-react";
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { AppShell, PokeballMark } from "@/components/aidoru/AppShell";
import { useSession } from "@/components/aidoru/session";
import { fetchBattleRooms, openBattleRoom, fetchGyms, openGymRoom } from "@/lib/aidoru.functions";
import type { BattleRoomSummary } from "@/lib/game";
import { pokemonOfficialArtworkUrl, pokemonSpriteUrl } from "@/lib/pokemon-api";

const BATTLE_PREVIEW_IMAGE =
  "https://raw.githubusercontent.com/kelin132/aidoruweb1/main/public/aidoru-battle-preview.jpg";

export const Route = createFileRoute("/battle")({
  head: () => ({
    meta: [
      { title: "Pokémon Battle — AIDORU" },
      { name: "description", content: "Create a Pokémon battle room, join with a code, or watch an active arena." },
      { property: "og:title", content: "Pokémon Battle — AIDORU" },
      {
        property: "og:description",
        content: "Create a Pokémon battle room, join with a code, or watch an active arena.",
      },
      { property: "og:image", content: BATTLE_PREVIEW_IMAGE },
      { property: "og:image:alt", content: "AIDORU Pokémon battle artwork" },
      { property: "og:image:type", content: "image/jpeg" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: BATTLE_PREVIEW_IMAGE },
    ],
  }),
  component: BattleLobbyPage,
});

function BattleLobbyPage() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (pathname.startsWith("/battle/")) return <Outlet />;
  return (
    <AppShell title="Pokémon Battle" hidePageHeading>
      <BattleLobby />
    </AppShell>
  );
}

function BattleLobby() {
  const queryClient = useQueryClient();
  const { data: user, isLoading: partyLoading, isError: partyError, refetch: refreshParty } = useSession();
  const [view, setView] = useState<"play" | "watch">("play");
  const [mode, setMode] = useState<"pvp" | "gyms">("pvp");
  const [partyOpen, setPartyOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomId = params.get("room") || params.get("code");
    if (roomId) window.location.replace(`/battle/${encodeURIComponent(decodeRoomReference(roomId))}`);
  }, []);

  const listRooms = useServerFn(fetchBattleRooms);
  const openRoom = useServerFn(openBattleRoom);
  const listGyms = useServerFn(fetchGyms);
  const openGym = useServerFn(openGymRoom);
  const query = useQuery({
    queryKey: ["aidoru", "battle-rooms"],
    queryFn: () => listRooms(),
    refetchInterval: 4000,
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: () => openRoom(),
    onSuccess: (room) => {
      queryClient.invalidateQueries({ queryKey: ["aidoru", "battle-rooms"] });
      window.location.assign(battleRoomPath(room.code));
    },
  });
  const gymQuery = useQuery({ queryKey: ["aidoru", "gyms"], queryFn: () => listGyms(), retry: false });
  const gymMutation = useMutation({
    mutationFn: (gymId: string) => openGym({ data: { gymId } }),
    onSuccess: (room) => window.location.assign(battleRoomPath(room.code)),
  });

  const rooms = (query.data ?? []) as BattleRoomSummary[];
  const gyms = (gymQuery.data ?? []) as Array<{ id: string; name: string; type: string; leader: string; badge: string; description: string; accent: string; rewardCoins: number; rewardXp: number; unlocked: boolean; earned: boolean }>;
  const activeRooms = rooms.filter((room) => room.status === "active");
  const copy = (value: string, key: string) => {
    setCopyError(null);
    if (!navigator.clipboard) { setCopyError("Copy is unavailable in this browser. Share the room code instead."); return; }
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      window.setTimeout(() => setCopied((current) => current === key ? null : current), 1600);
    }).catch(() => setCopyError("The link could not be copied. You can still share the room code."));
  };
  const party = (user?.partyPokemon ?? []).slice(0, 6);

  return (
    <div className="aidoru-page aidoru-page-battle arena-home">
      <nav className="arena-navigation" aria-label="Battle navigation">
        <button type="button" aria-pressed={view === "play"} onClick={() => setView("play")}>Play</button>
        <button type="button" aria-pressed={view === "watch"} onClick={() => setView("watch")}>Spectate
          {!query.isError && <span className="arena-live-count">{query.isLoading ? "…" : `${activeRooms.length} live`}</span>}
        </button>
        <a href="#arena-party" onClick={() => setPartyOpen(true)}>Your party</a>
        <a href="#arena-guide" onClick={() => setGuideOpen(true)}>How to play</a>
      </nav>

      <div className="arena-body">
        <header className="arena-page-heading">
          <p className="arena-eyebrow"><span /> AIDORU BATTLE CLUB</p>
          <h1>{view === "watch" ? "A seat by the arena." : mode === "gyms" ? "Take on the Gym Circuit." : "Trainer battles"}</h1>
          <p>{view === "watch" ? "Follow live matches. Every turn, from the sidelines." : "Your Pokémon. Your people. Your next challenge."}</p>
        </header>

        {view === "play" && <div className="arena-mode-switch" role="group" aria-label="Battle mode">
          <button type="button" aria-pressed={mode === "pvp"} onClick={() => setMode("pvp")}><Swords className="size-4" />Trainer PvP</button>
          <button type="button" aria-pressed={mode === "gyms"} onClick={() => setMode("gyms")}><PokeballMark small />Gyms</button>
        </div>}

        <section id="battle-room" aria-label={view === "watch" ? "Live spectator feed" : "Start a battle"}>
          {view === "play" && mode === "pvp" ? (
            <>
              <div className="arena-hero">
                <div className="arena-hero-copy">
                  <span className="arena-eyebrow">FRIENDLY PvP</span>
                  <h2>Your next<br />rival awaits.</h2>
                  <p>Bring your favourites.<br />Send a code. Make it a match.</p>
                </div>
                <div className="arena-hero-art">
                  <span className="arena-art-orbit" aria-hidden="true" />
                  <LobbyPokemonArt id={6} name="Charizard" />
                  <span className="arena-hero-badge"><Swords className="size-3" />Made for your team</span>
                </div>
              </div>
              <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className="battle-primary-button arena-create">
                {mutation.isPending ? <LoaderCircle className="size-5 animate-spin" /> : null}
                {mutation.isPending ? "Creating match…" : "Create a match"}<ArrowRight className="size-4" />
              </button>
              <p className="arena-create-note">One room code. Share it with your next rival.</p>
              {mutation.isError && <p role="alert" className="battle-inline-error">{mutation.error instanceof Error ? mutation.error.message : "Unable to create a battle room."}</p>}
              <JoinBattleCard />
            </>
          ) : view === "watch" ? (
            <><p className="arena-spectator-note"><Eye className="size-4" />Read-only viewing. Your party stays out of the match.</p>
              <WatchRooms rooms={activeRooms} loading={query.isLoading} error={query.isError} onRetry={() => void query.refetch()} onCopy={copy} copied={copied} />
              {copyError && <p role="alert" className="battle-inline-error">{copyError}</p>}</>
          ) : null}
        </section>

      {view === "play" && mode === "gyms" && <section className="arena-gyms">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div><p className="hof-kicker">Badge circuit</p><h2 className="battle-panel-title">Challenge a gym</h2><p className="mt-2 text-sm leading-6 text-slate-300">Every gym keeps the same reliable battle controls, but has its own leader, team, theme, badge, and reward.</p></div>
          <span className="hidden rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-xs text-cyan-100 sm:inline-flex">{gyms.filter((gym) => gym.earned).length}/{gyms.length} badges</span>
        </div>
        {gymQuery.isLoading ? <div className="battle-empty battle-empty-compact">Loading gyms…</div> : gymQuery.isError ? <div role="alert" className="battle-inline-error">Gyms could not be loaded. <button type="button" onClick={() => void gymQuery.refetch()} className="underline">Try again</button>{!user && <> or <a href="/login" className="underline">sign in</a>.</>}</div> : gyms.length === 0 ? <p className="arena-party-message">No gyms are available right now. Check back soon.</p> : <div className="grid gap-3 sm:grid-cols-2">{gyms.map((gym) => <article key={gym.id} className="battle-gym-card p-4" style={{ "--gym-accent": gym.accent } as CSSProperties}><div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-[0.2em] text-slate-400">{gym.type} gym</p><h3 className="mt-1 font-display text-xl font-bold text-white">{gym.name}</h3><p className="mt-1 text-sm text-slate-300">Leader {gym.leader}</p></div><span className="rounded-full border border-white/10 px-2 py-1 text-xs text-slate-200">{gym.earned ? "Badge earned" : gym.unlocked ? "Unlocked" : "Locked"}</span></div><p className="mt-3 text-sm leading-6 text-slate-400">{gym.description}</p><div className="mt-4 flex items-center justify-between gap-3"><span className="text-xs text-cyan-100">{gym.badge} · {gym.rewardCoins.toLocaleString()} coins</span><button type="button" aria-label={`${gym.earned ? "Rematch" : "Challenge"} ${gym.name}`} disabled={!gym.unlocked || gymMutation.isPending} onClick={() => gymMutation.mutate(gym.id)} className="rounded-full px-4 py-2 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40" style={{ background: gym.accent }}>{gymMutation.isPending ? "Opening…" : gym.earned ? "Rematch" : "Challenge"}</button></div></article>)}</div>}
        {gymMutation.isError && <p className="mt-3 battle-inline-error">{gymMutation.error instanceof Error ? gymMutation.error.message : "Unable to open the gym arena."}</p>}
      </section>}

        <section id="arena-guide" className="arena-disclosure">
          <button type="button" aria-expanded={guideOpen} aria-controls="arena-guide-content" onClick={() => setGuideOpen(!guideOpen)}>
            <span>How to play</span><Plus className={guideOpen ? "arena-expanded size-4" : "size-4"} />
          </button>
          <div id="arena-guide-content" hidden={!guideOpen}>
            <ol className="arena-guide-steps">
              <li><span>01</span><div><h3>Bring your party</h3><p>Sign in with your Aidoru account. Choose up to six Pokémon in <a href="/journey">Pokémon Journey</a> before you start.</p></div></li>
              <li><span>02</span><div><h3>Meet your rival</h3><p>Create a match and share its code, or enter a friend’s code below the create button. The first other trainer to open a waiting room joins the match.</p></div></li>
              <li><span>03</span><div><h3>Make your move</h3><p>Ready up in the room. On your turn, attack, switch Pokémon, or use an available item. Keep your team standing to win.</p></div></li>
              <li><span>04</span><div><h3>Or take a seat</h3><p>Open Spectate to follow a live battle without joining either team. For a solo challenge, try Gyms.</p></div></li>
            </ol>
          </div>
        </section>
        <section id="arena-party" className="arena-disclosure">
          <button type="button" aria-expanded={partyOpen} aria-controls="arena-party-content" onClick={() => setPartyOpen(!partyOpen)}>
            <span>Your party <small>{partyLoading ? "…" : partyError ? "—" : `${party.length}/6`}</small></span><Plus className={partyOpen ? "arena-expanded size-4" : "size-4"} />
          </button>
          <div id="arena-party-content" hidden={!partyOpen}>
            {partyLoading ? <p className="arena-party-message" role="status">Loading your party…</p> : partyError ?
              <div className="arena-party-message" role="alert"><p>Your party could not be loaded.</p><button type="button" onClick={() => void refreshParty()}>Try again</button></div> : !user ?
              <p className="arena-party-message"><a href="/login">Sign in</a> to see your bot-synced Pokémon party.</p> : party.length === 0 ?
              <p className="arena-party-message">Your team starts here. <a href="/journey">Choose your Pokémon in Journey →</a></p> :
              <><div className="arena-party-grid">{party.map((pokemon, index) =>
                <article key={pokemon.id} className="arena-party-card">
                  <span className="arena-party-slot">{String(index + 1).padStart(2, "0")}{pokemon.id === user.leadPokemonId ? " · LEAD" : ""}</span>
                  <LobbyPokemonArt id={pokemon.pokedexId} name={pokemon.displayName} fallback={pokemon.imageUrl} shiny={pokemon.shiny} />
                  <h3>{pokemon.nickname || pokemon.displayName}</h3>
                  <p>Lv. {pokemon.level} · {pokemon.primaryType}</p>
                  <div className="arena-party-hp" role="progressbar" aria-label={`${pokemon.nickname || pokemon.displayName} HP`} aria-valuemin={0} aria-valuemax={Math.max(1, pokemon.maxHp)} aria-valuenow={Math.max(0, Math.min(pokemon.hp, Math.max(1, pokemon.maxHp)))}>
                    <span style={{ width: `${Math.max(0, Math.min(100, pokemon.hp / Math.max(1, pokemon.maxHp) * 100))}%` }} />
                  </div><small>{pokemon.hp}/{pokemon.maxHp} HP</small>
                </article>)}</div><a href="/journey" className="arena-manage-party">Manage your party in Journey<ArrowRight className="size-4" /></a></>}
          </div>
        </section>
        <footer className="arena-footer"><PokeballMark small /><span>Pokémon battles, the Aidoru way.</span></footer>
      </div>
    </div>
  );
}


function JoinBattleCard() {
  const [roomCode, setRoomCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const join = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizeRoomInput(roomCode);
    if (!normalized) {
      setError("Enter a six-character room code or paste a battle-room link.");
      return;
    }
    setError(null);
    window.location.assign(battleRoomPath(normalized));
  };

  return (
    <div className="battle-join-section">
      <div className="battle-divider"><span>or join with a code</span></div>
      <form onSubmit={join} className="battle-join-form">
        <label className="sr-only" htmlFor="battle-room-code">Room code</label>
        <input id="battle-room-code" value={roomCode} onChange={(event) => { setRoomCode(event.target.value); setError(null); }} placeholder="Enter room code or paste a link" className="battle-room-input" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={2048} aria-invalid={!!error} aria-describedby={error ? "battle-join-error" : undefined} />
        <button type="submit" className="battle-secondary-button"><span>Join room</span><ArrowRight className="size-4" /></button>
      </form>
      {error && <p id="battle-join-error" role="alert" className="battle-inline-error">{error}</p>}
    </div>
  );
}

function WatchRooms({ rooms, loading, error, onRetry, onCopy, copied }: { rooms: BattleRoomSummary[]; loading: boolean; error: boolean; onRetry: () => void; onCopy: (value: string, key: string) => void; copied: string | null }) {
  const active = rooms.filter((room) => room.status === "active");
  const waiting = rooms.filter((room) => room.status === "waiting");
  if (loading) return <div className="battle-empty battle-empty-compact"><LoaderCircle className="size-6 animate-spin text-cyan-200" />Scanning live rooms…</div>;
  if (error) return <div className="battle-empty battle-empty-compact text-rose-100"><span>The spectator feed is offline. Try again in a moment.</span><button type="button" onClick={onRetry} className="battle-secondary-button">Retry feed</button></div>;
  if (rooms.length === 0) return <div className="battle-empty battle-empty-compact"><Eye className="size-6 text-cyan-200" /><span>No battles are live right now. Check back after trainers start a match.</span></div>;
  return (
    <div className="battle-watch-list">
      {active.length > 0 && <p className="battle-list-label"><span className="battle-live-dot" />Live now</p>}
      {active.map((room) => <BattleRoomCard key={room.id} room={room} onCopy={onCopy} copied={copied} />)}
      {waiting.length > 0 && <p className="battle-list-label battle-list-label-waiting">Waiting for a trainer</p>}
      {waiting.map((room) => <BattleRoomCard key={room.id} room={room} onCopy={onCopy} copied={copied} />)}
    </div>
  );
}

function BattleRoomCard({ room, onCopy, copied }: { room: BattleRoomSummary; onCopy: (value: string, key: string) => void; copied: string | null }) {
  const roomUrl = `${typeof window === "undefined" ? "" : window.location.origin}${battleRoomPath(room.code)}`;
  const isLive = room.status === "active";
  return (
    <article className="battle-room-card battle-room-card-reference">
      <div className="battle-room-card-top">
        <div><span className={`battle-status battle-status-${room.status}`}>{isLive ? "Live" : "Open"}</span><span className="battle-room-code-label">Code {room.code}</span></div>
        <span className="battle-room-spectators"><Eye className="size-3.5" />{room.spectators} watching</span>
      </div>
      <div className="battle-room-matchup"><TrainerMini name={room.challenger.name} avatar={room.challenger.avatarUrl} /><span className="battle-vs">VS</span><TrainerMini name={room.opponent?.name ?? "Waiting"} avatar={room.opponent?.avatarUrl ?? null} align="right" /></div>
      <div className="battle-room-card-actions">
        <a href={battleRoomPath(room.code)} className="battle-primary-button battle-card-action"><Eye className="size-4" />{isLive ? "Spectate" : "Join room"}</a>
        <button type="button" onClick={() => onCopy(roomUrl, room.id)} className="battle-secondary-button battle-card-action">{copied === room.id ? <><Check className="size-4" />Copied</> : <><Clipboard className="size-4" />Copy link</>}</button>
      </div>
    </article>
  );
}

function normalizeRoomInput(value: string) {
  const input = value.trim();
  if (!input) return "";
  const codeMatch = input.match(/(?:[?&](?:code|room)=|\/battle\/)([a-z0-9-]+)/i);
  return decodeRoomReference(codeMatch?.[1] ?? input);
}

function decodeRoomReference(value: string) {
  try {
    return decodeURIComponent(value).replace(/^\/+|\/+$/g, "").trim();
  } catch {
    return value.replace(/^\/+|\/+$/g, "").trim();
  }
}

function battleRoomPath(roomReference: string) {
  return `/battle?room=${encodeURIComponent(decodeRoomReference(roomReference))}`;
}

function LobbyPokemonArt({ id, name, fallback, shiny = false }: { id: number; name: string; fallback?: string; shiny?: boolean }) {
  const artwork = pokemonOfficialArtworkUrl(id);
  return <img key={`${id}-${shiny}`} src={shiny ? artwork.replace(/\/(\d+)\.png$/, "/shiny/$1.png") : artwork}
    alt={name} loading="lazy" decoding="async" onError={(event) => {
      const image = event.currentTarget;
      if (!image.dataset["fallback"]) { image.dataset["fallback"] = "true"; image.src = fallback || pokemonSpriteUrl(id); }
      else { image.style.visibility = "hidden"; }
    }} />;
}

function TrainerMini({ name, avatar, align = "left" }: { name: string; avatar: string | null; align?: "left" | "right" }) {
  return <div className={`flex min-w-0 items-center gap-2 ${align === "right" ? "justify-end text-right" : ""}`}><div className="battle-avatar">{avatar ? <img src={avatar} alt="" loading="lazy" /> : <PokeballMark small />}</div><span className="truncate font-display text-lg font-bold">{name}</span></div>;
}
