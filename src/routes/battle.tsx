import { createFileRoute } from "@tanstack/react-router";
import { Outlet, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Clipboard, Eye, LoaderCircle } from "lucide-react";
import { useEffect, useState, type CSSProperties, type FormEvent, type SyntheticEvent } from "react";
import { AppShell, PokeballMark } from "@/components/aidoru/AppShell";
import { useSession } from "@/components/aidoru/session";
import { fetchBattleRooms, openBattleRoom, fetchGyms, openGymRoom, fetchPokemonRaids, openPokemonRaid, joinPokemonRaidRoom } from "@/lib/aidoru.functions";
import type { BattleRoomSummary, PokemonRaidSummary } from "@/lib/game";
import { POKEMON_PLACEHOLDER, pokemonOfficialArtworkUrl, pokemonSpriteUrl } from "@/lib/pokemon-api";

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
  const { data: user } = useSession();
  const [view, setView] = useState<"play" | "watch" | "gyms" | "raids">("play");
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
  const listRaids = useServerFn(fetchPokemonRaids);
  const createRaid = useServerFn(openPokemonRaid);
  const joinRaid = useServerFn(joinPokemonRaidRoom);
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
  const gymQuery = useQuery({ queryKey: ["aidoru", "gyms"], queryFn: () => listGyms(), enabled: view === "gyms", retry: false });
  const gymMutation = useMutation({
    mutationFn: (gymId: string) => openGym({ data: { gymId } }),
    onSuccess: (room) => window.location.assign(battleRoomPath(room.code)),
  });
  const raidQuery = useQuery({
    queryKey: ["aidoru", "pokemon-raids"],
    queryFn: () => listRaids(),
    enabled: view === "raids",
    refetchInterval: view === "raids" ? 3500 : false,
    retry: false,
  });
  const raidCreateMutation = useMutation({
    mutationFn: (data: { bossId: "dialga" | "rayquaza" | "zekrom" | "kyurem"; teamSize: 2 | 4 }) => createRaid({ data }),
    onSuccess: (room) => {
      queryClient.invalidateQueries({ queryKey: ["aidoru", "pokemon-raids"] });
      window.location.assign(`/raid/${encodeURIComponent(room.code)}`);
    },
  });
  const raidJoinMutation = useMutation({
    mutationFn: (reference: string) => joinRaid({ data: { reference } }),
    onSuccess: (room) => {
      queryClient.invalidateQueries({ queryKey: ["aidoru", "pokemon-raids"] });
      window.location.assign(`/raid/${encodeURIComponent(room.code)}`);
    },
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

  return (
    <div className="aidoru-page aidoru-page-battle arena-home">
      <nav className="arena-navigation" aria-label="Battle navigation">
        <button type="button" aria-pressed={view === "play"} onClick={() => setView("play")}>Play</button>
        <button type="button" aria-pressed={view === "watch"} onClick={() => setView("watch")}>Spectate</button>
        <button type="button" aria-pressed={view === "gyms"} onClick={() => setView("gyms")}>Gyms</button>
        <button type="button" aria-pressed={view === "raids"} onClick={() => setView("raids")}>Raids</button>
      </nav>

      <div className="arena-body">
        <header className="arena-page-heading">
          <p className="arena-eyebrow"><span /> AIDORU BATTLE CLUB</p>
          <h1>{view === "watch" ? "A seat by the arena." : view === "gyms" ? "Take on the Gym Circuit." : view === "raids" ? "Raid battles" : "Trainer battles"}</h1>
          <p>{view === "watch" ? "Follow live matches. Every turn, from the sidelines." : view === "gyms" ? "Challenge a leader. Collect your next badge." : view === "raids" ? "Raid battles are currently unavailable." : "Your Pokémon. Your people. Your next challenge."}</p>
        </header>

        {(view === "play" || view === "watch") && <section id="battle-room" aria-label={view === "watch" ? "Live spectator feed" : "Start a battle"}>
          {view === "play" ? (
            <>
              <div className="arena-hero">
                <div className="arena-hero-copy">
                  <span className="arena-eyebrow">FRIENDLY PvP</span>
                  <p>Bring your favourites.<br />Send a code. Make it a match.</p>
                </div>
                <div className="arena-hero-art">
                  <span className="arena-art-orbit" aria-hidden="true" />
                  <LobbyPokemonArt id={448} name="Lucario" />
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
            <><p className="arena-spectator-note"><Eye className="size-4" />Read-only viewing. Follow the match from the sidelines.</p>
              <WatchRooms rooms={activeRooms} loading={query.isLoading} error={query.isError} onRetry={() => void query.refetch()} onCopy={copy} copied={copied} />
              {copyError && <p role="alert" className="battle-inline-error">{copyError}</p>}</>
          ) : null}
        </section>}

      {view === "gyms" && <section className="arena-gyms">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div><p className="hof-kicker">Badge circuit</p><h2 className="battle-panel-title">Challenge a gym</h2><p className="mt-2 text-sm leading-6 text-slate-300">Every gym keeps the same reliable battle controls, but has its own leader, team, theme, badge, and reward.</p></div>
          <span className="hidden rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-xs text-cyan-100 sm:inline-flex">{gyms.filter((gym) => gym.earned).length}/{gyms.length} badges</span>
        </div>
        {gymQuery.isLoading ? <div className="battle-empty battle-empty-compact">Loading gyms…</div> : gymQuery.isError ? <div role="alert" className="battle-inline-error">Gyms could not be loaded. <button type="button" onClick={() => void gymQuery.refetch()} className="underline">Try again</button>{!user && <> or <a href="/login" className="underline">sign in</a>.</>}</div> : gyms.length === 0 ? <p className="arena-party-message">No gyms are available right now. Check back soon.</p> : <div className="grid gap-3 sm:grid-cols-2">{gyms.map((gym) => <article key={gym.id} className="battle-gym-card p-4" style={{ "--gym-accent": gym.accent } as CSSProperties}><div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-[0.2em] text-slate-400">{gym.type} gym</p><h3 className="mt-1 font-display text-xl font-bold text-white">{gym.name}</h3><p className="mt-1 text-sm text-slate-300">Leader {gym.leader}</p></div><span className="rounded-full border border-white/10 px-2 py-1 text-xs text-slate-200">{gym.earned ? "Badge earned" : gym.unlocked ? "Unlocked" : "Locked"}</span></div><p className="mt-3 text-sm leading-6 text-slate-400">{gym.description}</p><div className="mt-4 flex items-center justify-between gap-3"><span className="text-xs text-cyan-100">{gym.badge} · {gym.rewardCoins.toLocaleString()} coins</span><button type="button" aria-label={`${gym.earned ? "Rematch" : "Challenge"} ${gym.name}`} disabled={!gym.unlocked || gymMutation.isPending} onClick={() => gymMutation.mutate(gym.id)} className="rounded-full px-4 py-2 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40" style={{ background: gym.accent }}>{gymMutation.isPending ? "Opening…" : gym.earned ? "Rematch" : "Challenge"}</button></div></article>)}</div>}
        {gymMutation.isError && <p className="mt-3 battle-inline-error">{gymMutation.error instanceof Error ? gymMutation.error.message : "Unable to open the gym arena."}</p>}
      </section>}

        {view === "raids" && <RaidLobby
          rooms={(raidQuery.data ?? []) as PokemonRaidSummary[]}
          loading={raidQuery.isLoading}
          error={raidQuery.error instanceof Error ? raidQuery.error.message : null}
          userSignedIn={Boolean(user)}
          onRetry={() => void raidQuery.refetch()}
          onCreate={(data) => raidCreateMutation.mutate(data)}
          creating={raidCreateMutation.isPending}
          createError={raidCreateMutation.error instanceof Error ? raidCreateMutation.error.message : null}
          onJoin={(reference) => raidJoinMutation.mutate(reference)}
          joining={raidJoinMutation.isPending}
          joinError={raidJoinMutation.error instanceof Error ? raidJoinMutation.error.message : null}
        />}
        <footer className="arena-footer"><PokeballMark small /><span>Pokémon battles, the Aidoru way.</span></footer>
      </div>
    </div>
  );
}


const RAID_BOSS_OPTIONS = [
  { id: "dialga" as const, name: "Dialga", type: "Steel · Dragon", image: "/raid-bosses/dialga.gif", color: "#2dd4bf", blurb: "A time-worn titan with a steel heart." },
  { id: "rayquaza" as const, name: "Rayquaza", type: "Dragon · Flying", image: "/raid-bosses/rayquaza.gif", color: "#34d399", blurb: "Descend from the sky and break its guard." },
  { id: "zekrom" as const, name: "Zekrom", type: "Dragon · Electric", image: "/raid-bosses/zekrom.gif", color: "#38bdf8", blurb: "Bring a team ready for thunder." },
  { id: "kyurem" as const, name: "Kyurem", type: "Dragon · Ice", image: "/raid-bosses/kyurem.gif", color: "#a78bfa", blurb: "Face the frozen dragon together." },
];

const RAID_BOSS_POKEDEX_IDS: Record<string, number> = { dialga: 483, rayquaza: 384, zekrom: 644, kyurem: 646 };

function fallbackRaidBossImage(event: SyntheticEvent<HTMLImageElement>, bossId: string) {
  const image = event.currentTarget;
  if (image.dataset["fallback"] === "artwork") {
    image.dataset["fallback"] = "placeholder";
    image.src = POKEMON_PLACEHOLDER;
    return;
  }
  if (image.dataset["fallback"] === "placeholder") {
    return;
  }
  image.dataset["fallback"] = "artwork";
  image.src = pokemonOfficialArtworkUrl(RAID_BOSS_POKEDEX_IDS[bossId] ?? 483);
}

function RaidLobby({
  rooms, loading, error, userSignedIn, onRetry, onCreate, creating, createError, onJoin, joining, joinError,
}: {
  rooms: PokemonRaidSummary[];
  loading: boolean;
  error: string | null;
  userSignedIn: boolean;
  onRetry: () => void;
  onCreate: (data: { bossId: "dialga" | "rayquaza" | "zekrom" | "kyurem"; teamSize: 2 | 4 }) => void;
  creating: boolean;
  createError: string | null;
  onJoin: (reference: string) => void;
  joining: boolean;
  joinError: string | null;
}) {
  const [bossId, setBossId] = useState<"dialga" | "rayquaza" | "zekrom" | "kyurem">("dialga");
  const [teamSize, setTeamSize] = useState<2 | 4>(2);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const joinByCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = decodeRoomReference(code.trim().toUpperCase());
    if (!normalized) { setCodeError("Enter a raid room code."); return; }
    setCodeError(null);
    onJoin(normalized);
  };
  return (
    <section className="space-y-8 pb-10" aria-labelledby="raid-lobby-title">
      <div className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#17212b] via-[#11131d] to-[#211733] p-5 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[.28em] text-cyan-200">AIDORU co-op raids</p>
        <h2 id="raid-lobby-title" className="mt-2 font-display text-3xl font-extrabold text-white sm:text-4xl">Take on a legendary together.</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">Build a team of 2 or 4 trainers. Each player takes one turn, the raid boss strikes back, then the next teammate chooses a move.</p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-200">
          <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1.5">Your full party joins</span>
          <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1.5">12,000 Pokémon XP on victory</span>
          <span className="rounded-full border border-amber-200/20 bg-amber-200/5 px-3 py-1.5 text-amber-100">Healing items disabled</span>
        </div>
      </div>
      <div>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><p className="hof-kicker">Choose your raid boss</p><h3 className="battle-panel-title">Pick a legendary</h3></div>
          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[.03] p-1" aria-label="Raid party size">
            {[2, 4].map((size) => <button key={size} type="button" aria-pressed={teamSize === size} onClick={() => setTeamSize(size as 2 | 4)} className={`rounded-xl px-4 py-2 text-sm font-bold transition ${teamSize === size ? "bg-cyan-200 text-slate-950" : "text-slate-300 hover:bg-white/5"}`}>{size} trainers</button>)}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {RAID_BOSS_OPTIONS.map((boss) => <button key={boss.id} type="button" aria-pressed={bossId === boss.id} onClick={() => setBossId(boss.id)} className={`group relative overflow-hidden rounded-3xl border p-4 text-left transition ${bossId === boss.id ? "border-cyan-200/65 bg-cyan-200/[.08] shadow-[0_0_28px_rgba(34,211,238,.08)]" : "border-white/10 bg-white/[.025] hover:border-white/20"}`}>
            <span className="absolute inset-x-0 top-0 h-1" style={{ background: boss.color }} />
            <div className="flex h-32 items-center justify-center rounded-2xl bg-gradient-to-br from-white/[.08] to-transparent">
              <img src={boss.image} alt={boss.name} onError={(event) => fallbackRaidBossImage(event, boss.id)} className="h-32 w-36 object-contain transition duration-300 group-hover:scale-110" />
            </div>
            <div className="mt-3 flex items-center justify-between gap-2"><span className="font-display text-lg font-bold text-white">{boss.name}</span><span className="text-[10px] uppercase tracking-wider text-slate-400">{boss.type}</span></div>
            <p className="mt-1 text-xs leading-5 text-slate-400">{boss.blurb}</p>
          </button>)}
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button type="button" disabled={!userSignedIn || creating} onClick={() => onCreate({ bossId, teamSize })} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-cyan-200 px-6 font-display font-extrabold text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-50">
            {creating ? <><LoaderCircle className="size-4 animate-spin" />Opening raid…</> : <><span>Open {teamSize}-trainer raid</span><ArrowRight className="size-4" /></>}
          </button>
          {!userSignedIn && <a href="/login?returnTo=%2Fbattle" className="text-sm text-cyan-100 underline underline-offset-4">Sign in to raid</a>}
        </div>
        {createError && <p role="alert" className="mt-3 text-sm text-rose-200">{createError}</p>}
      </div>
      <div className="rounded-3xl border border-white/10 bg-white/[.025] p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="hof-kicker">Join a team</p><h3 className="battle-panel-title">Raid rooms</h3></div>
          <form onSubmit={joinByCode} className="flex w-full gap-2 sm:w-auto">
            <label className="sr-only" htmlFor="raid-room-code">Raid code</label>
            <input id="raid-room-code" value={code} onChange={(event) => { setCode(event.target.value.toUpperCase()); setCodeError(null); }} placeholder="Enter invite code" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-cyan-200/60 sm:w-48" autoComplete="off" autoCapitalize="characters" maxLength={64} />
            <button disabled={!userSignedIn || joining} className="rounded-xl border border-white/10 px-4 text-sm font-bold text-white disabled:opacity-50">{joining ? "Joining…" : "Join"}</button>
          </form>
        </div>
        {(codeError || joinError) && <p role="alert" className="mt-3 text-sm text-rose-200">{codeError || joinError}</p>}
        {!userSignedIn ? <p className="mt-5 text-sm text-slate-400">Sign in to open or join a raid. You can watch live raids after signing in.</p>
          : error ? <div className="mt-5 flex flex-wrap items-center gap-3 text-sm text-slate-300"><span>{/^not signed in\.$/i.test(error) ? "Sign in to see raid rooms." : "Raid rooms could not load."}</span>{/^not signed in\.$/i.test(error) ? <a href="/login?returnTo=%2Fbattle" className="text-cyan-100 underline">Sign in</a> : <button type="button" onClick={onRetry} className="underline">Try again</button>}</div>
            : loading ? <div className="mt-5 flex items-center gap-2 text-sm text-slate-400"><LoaderCircle className="size-4 animate-spin" />Looking for teams…</div>
              : rooms.length === 0 ? <p className="mt-5 text-sm text-slate-400">No raid teams are open yet. Start one and invite your friends with its code.</p>
                : <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {rooms.map((room) => <article key={room.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3">
                    <img src={room.boss.imageUrl} alt="" onError={(event) => fallbackRaidBossImage(event, room.boss.id)} className="h-16 w-16 shrink-0 object-contain" />
                    <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><strong className="text-white">{room.boss.name}</strong><span className="text-xs text-slate-400">{room.members.length}/{room.teamSize} trainers</span></div><p className="mt-1 truncate text-xs text-slate-400">{room.members.map((member) => member.name).join(" · ") || "Team assembling"} · code {room.code}</p></div>
                    {room.status === "waiting" && room.members.length < room.teamSize ? <button type="button" disabled={joining} onClick={() => onJoin(room.code)} className="rounded-xl bg-cyan-200 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">{joining ? "Joining…" : "Join team"}</button>
                      : <a href={`/raid/${encodeURIComponent(room.code)}`} className="rounded-xl border border-white/10 px-3 py-2 text-xs font-bold text-white">{room.status === "active" ? "Spectate" : "View"}</a>}
                  </article>)}
                </div>}
      </div>
      <p className="text-center text-xs text-slate-500">No healing items, revives, or recovery actions are available in raid battles.</p>
    </section>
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
  const codeMatch = input.match(/(?:[?&](?:code|room)=|\/(?:battle|raid)\/)([a-z0-9-]+)/i);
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
