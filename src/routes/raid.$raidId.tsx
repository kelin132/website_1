import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, Eye, Heart, LoaderCircle, Shield, Swords, Users, Zap } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppShell } from "@/components/aidoru/AppShell";
import { fetchPokemonRaidRoom, joinPokemonRaidRoom, takePokemonRaidAction } from "@/lib/aidoru.functions";
import type { PokemonRaidAction, PokemonRaidRoom, PokemonRaidMember } from "@/lib/game";

export const Route = createFileRoute("/raid/$raidId")({
  head: () => ({
    meta: [
      { title: "Pokémon Raid — AIDORU" },
      { name: "description", content: "Team up with other trainers to take down a legendary raid boss." },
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
  const visiblePokemon = me?.party?.[me.activeIndex];
  const healthPercent = Math.max(0, Math.min(100, room.boss.hp / room.boss.maxHp * 100));

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-12 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a href="/battle" className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-sm text-slate-200 hover:bg-white/5"><ArrowLeft className="size-4" />Battle lobby</a>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded-full border px-3 py-1.5 font-bold ${room.status === "active" ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-100" : room.status === "waiting" ? "border-amber-200/20 bg-amber-100/5 text-amber-100" : "border-white/10 bg-white/5 text-slate-200"}`}>{room.status === "active" ? "LIVE RAID" : room.status === "waiting" ? "ASSEMBLING TEAM" : room.status === "won" ? "RAID CLEARED" : "TEAM WITHDREW"}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-slate-300"><Users className="size-3.5" />{room.members.length}/{room.teamSize}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-slate-300"><Eye className="size-3.5" />{room.spectators} watching</span>
        </div>
      </div>

      <section className="relative isolate overflow-hidden rounded-[28px] border border-white/10 bg-[#10101a]">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_72%_42%,rgba(169,74,230,.42),transparent_42%),radial-gradient(ellipse_at_28%_100%,rgba(30,200,182,.18),transparent_48%),linear-gradient(130deg,#111525,#201331_65%,#321845)]" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-1/3 bg-gradient-to-t from-black/55 to-transparent" />
        <div className="grid min-h-[380px] gap-0 p-4 sm:min-h-[470px] sm:p-7 lg:grid-cols-[1fr_1.1fr]">
          <div className="flex flex-col justify-between gap-5">
            <div className="max-w-md rounded-2xl border border-white/10 bg-black/35 p-4 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-3">
                <div><p className="text-[10px] font-bold uppercase tracking-[.26em] text-cyan-100/75">Legendary raid · Lv. {room.boss.level}</p><h1 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">{room.boss.name}</h1><p className="mt-1 text-xs capitalize text-slate-300">{room.boss.types.join(" · ")}</p></div>
                <span className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-white">×{room.teamSize} team</span>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs font-semibold"><span>Raid HP</span><span>{room.boss.hp.toLocaleString()} / {room.boss.maxHp.toLocaleString()}</span></div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-black/50 ring-1 ring-white/10"><div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${healthPercent}%`, background: `linear-gradient(90deg,${room.boss.color},#f0abfc)` }} /></div>
              <p className="mt-2 text-[11px] text-slate-300">Victory reward · <strong className="text-cyan-100">{room.boss.xpReward.toLocaleString()} XP</strong> for every Pokémon in each raid party</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {room.members.map((member, index) => <div key={`${room.code}-${index}`} className={`flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs ${room.turnIndex === index && room.status === "active" ? "border-cyan-100/70 bg-cyan-100/10" : "border-white/10 bg-black/30"}`}><span className={`size-2 shrink-0 rounded-full ${member.eliminated ? "bg-rose-400" : "bg-emerald-300"}`} /><span className="truncate font-semibold">{member.name}</span>{room.turnIndex === index && room.status === "active" && <Zap className="size-3 shrink-0 text-cyan-100" />}</div>)}
            </div>
          </div>
          <div className="relative flex min-h-[250px] items-center justify-center sm:min-h-[320px]">
            <div className="absolute bottom-8 left-4 right-4 h-10 rounded-[50%] bg-black/30 blur-xl sm:bottom-11" />
            {visiblePokemon && <img src={visiblePokemon.imageUrl} alt={`${visiblePokemon.displayName}, facing ${room.boss.name}`} className="absolute bottom-9 left-[5%] z-10 h-32 w-32 object-contain drop-shadow-[0_12px_14px_rgba(0,0,0,.45)] sm:bottom-12 sm:left-[4%] sm:h-44 sm:w-44" />}
            <img src={room.boss.imageUrl} alt={room.boss.name} className="absolute bottom-8 right-[2%] z-10 h-64 w-64 object-contain drop-shadow-[0_18px_28px_rgba(0,0,0,.55)] sm:bottom-9 sm:right-[3%] sm:h-80 sm:w-80" style={{ transform: "scaleX(-1)" }} />
            <span className="absolute bottom-5 left-[2%] rounded-full border border-white/10 bg-black/30 px-3 py-1 text-[10px] text-slate-200 sm:bottom-6">Your team</span>
            <span className="absolute bottom-5 right-[4%] rounded-full border border-white/10 bg-black/30 px-3 py-1 text-[10px] text-slate-200 sm:bottom-6">{room.boss.name}</span>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
        <section className="rounded-3xl border border-white/10 bg-white/[.025] p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-[.24em] text-cyan-100/70">Raid party</p><h2 className="mt-1 font-display text-xl font-bold">Your Pokémon. Your team.</h2></div>
            <button type="button" onClick={() => void share()} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs font-bold hover:bg-white/5">{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "Copied" : "Share invite"}</button>
          </div>
          {room.status === "waiting" && <div className="mt-4 rounded-2xl border border-amber-200/15 bg-amber-100/[.04] p-3 text-sm text-amber-50/90">
            {me ? <>Your team is assembling. Share code <strong className="font-mono tracking-[.2em]">{room.code}</strong>; the raid begins when {room.teamSize - room.members.length} more trainer{room.teamSize - room.members.length === 1 ? " joins" : "s join"}.</>
              : <>This team has {room.teamSize - room.members.length} open seat{room.teamSize - room.members.length === 1 ? "" : "s"}. Join with your party to take a turn.</>}
            {!me && <button type="button" disabled={joinMutation.isPending} onClick={() => joinMutation.mutate()} className="ml-3 rounded-xl bg-cyan-200 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50">{joinMutation.isPending ? "Joining…" : "Join this raid"}</button>}
          </div>}
          {joinMutation.isError && <p role="alert" className="mt-3 text-sm text-rose-200">{joinMutation.error instanceof Error ? joinMutation.error.message : "Unable to join this raid."}</p>}
          <div className="mt-4 space-y-3">
            {room.members.map((member, index) => <RaidMemberCard key={`${room.code}-party-${index}`} member={member} isMe={room.currentMemberIndex === index} isTurn={room.turnIndex === index && room.status === "active"} turn={room.round} onSwitch={(pokemonIndex) => perform({ type: "switch", pokemonIndex })} canChoose={myTurn && room.currentMemberIndex === index && room.status === "active"} busy={mutation.isPending} />)}
          </div>
          {!me && room.status === "active" && <p className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-slate-300">Spectating only. Join a future raid to battle with your own party.</p>}
        </section>

        <div className="space-y-4">
          <section className="rounded-3xl border border-white/10 bg-white/[.025] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.24em] text-fuchsia-200/70">Your move</p><h2 className="mt-1 font-display text-xl font-bold">{myTurn ? "Choose an attack" : room.status === "active" ? `Waiting for ${currentTrainer?.name ?? "the next trainer"}` : room.status === "waiting" ? "Team up first" : room.status === "won" ? "Victory!" : "Raid over"}</h2></div><Swords className="size-5 text-fuchsia-100" /></div>
            {myTurn && activePokemon ? <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {activePokemon.moves.map((move, index) => <button key={`${move.name}-${index}`} type="button" disabled={mutation.isPending} onClick={() => perform({ type: "move", moveIndex: index })} className="rounded-2xl border border-white/10 bg-black/25 p-3 text-left transition hover:border-cyan-100/40 hover:bg-cyan-100/[.05] disabled:opacity-50">
                <span className="flex items-center justify-between gap-2"><strong className="text-sm">{move.name}</strong><span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] uppercase text-slate-300">{move.type}</span></span>
                <span className="mt-2 block text-xs text-slate-400">Power {move.power} · Accuracy {move.accuracy ?? 100}%</span>
              </button>)}
            </div> : room.status === "active" && me ? <p className="mt-4 text-sm leading-6 text-slate-300">Your teammate chooses a move next. The boss counters after every trainer turn.</p>
              : room.status === "won" ? <p className="mt-4 rounded-2xl border border-emerald-200/20 bg-emerald-200/[.06] p-3 text-sm leading-6 text-emerald-50">The raid is cleared. Every Pokémon in each team party receives {room.boss.xpReward.toLocaleString()} XP.</p>
                : room.status === "lost" ? <p className="mt-4 text-sm leading-6 text-slate-300">The party has run out of healthy Pokémon. Healing items are unavailable in raids.</p>
                  : <p className="mt-4 text-sm leading-6 text-slate-300">Waiting for trainers to fill the room. Your move buttons will appear when the raid goes live.</p>}
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200/10 bg-amber-100/[.03] px-3 py-2 text-xs text-amber-100/80"><Heart className="size-3.5 shrink-0" />Healing items are disabled for every raid turn.</div>
            {(notice || mutation.isError) && <p role="alert" className="mt-3 rounded-xl border border-rose-200/20 bg-rose-200/[.05] p-3 text-sm text-rose-100">{notice || (mutation.error instanceof Error ? mutation.error.message : "That raid action failed.")}</p>}
          </section>
          <section className="rounded-3xl border border-white/10 bg-white/[.025] p-4 sm:p-5" aria-live="polite">
            <div className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-[.24em] text-slate-400">Raid feed</p><h2 className="mt-1 font-display text-lg font-bold">Turn by turn</h2></div><span className="text-xs text-slate-500">Round {room.round}</span></div>
            <ol className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
              {[...room.log].reverse().map((line, index) => <li key={`${line}-${index}`} className={`rounded-xl px-3 py-2 text-xs leading-5 ${index === 0 ? "border border-cyan-200/15 bg-cyan-100/[.05] text-slate-100" : "bg-black/15 text-slate-400"}`}>{line}</li>)}
            </ol>
          </section>
        </div>
      </div>
      {joinMutation.isPending && <div className="sr-only" aria-live="polite">Joining raid team</div>}
    </div>
  );
}

function RaidMemberCard({ member, isMe, isTurn, turn, onSwitch, canChoose, busy }: {
  member: PokemonRaidMember;
  isMe: boolean;
  isTurn: boolean;
  turn: number;
  onSwitch: (index: number) => void;
  canChoose: boolean;
  busy: boolean;
}) {
  return (
    <article className={`rounded-2xl border p-3 ${isTurn ? "border-cyan-100/55 bg-cyan-100/[.045]" : "border-white/10 bg-black/15"}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`size-2.5 shrink-0 rounded-full ${member.eliminated ? "bg-rose-400" : "bg-emerald-300"}`} />
          <strong className="truncate text-sm">{member.name}{isMe ? " · You" : ""}</strong>
          {isTurn && <span className="rounded-full bg-cyan-100/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-cyan-100">Your turn</span>}
          {member.eliminated && <span className="text-[10px] text-rose-200">Out of Pokémon</span>}
        </div>
        <span className="text-[10px] text-slate-500">Team {turn > 0 ? "round" : "ready"}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {member.party.map((pokemon, index) => {
          const hp = Math.max(0, Math.min(100, pokemon.hp / pokemon.maxHp * 100));
          const xp = pokemon.xpNeeded ? Math.max(0, Math.min(100, Number(pokemon.xp ?? 0) / pokemon.xpNeeded * 100)) : 0;
          const isActive = member.activeIndex === index;
          return <div key={pokemon.id} className={`relative min-w-0 rounded-xl border p-2 ${isActive ? "border-cyan-100/40 bg-cyan-100/[.04]" : "border-white/[.07] bg-white/[.015]"}`}>
            <div className="flex items-center gap-2">
              <img src={pokemon.imageUrl} alt="" className={`size-10 shrink-0 object-contain ${pokemon.hp <= 0 ? "grayscale opacity-45" : ""}`} />
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{pokemon.displayName}</p><p className="text-[10px] text-slate-400">Lv. {pokemon.level} · {pokemon.hp}/{pokemon.maxHp} HP</p></div>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-black/40"><div className={`h-full rounded-full ${hp > 50 ? "bg-emerald-300" : hp > 20 ? "bg-amber-300" : "bg-rose-400"}`} style={{ width: `${hp}%` }} /></div>
            <div className="mt-1.5 flex items-center justify-between gap-1 text-[9px] text-cyan-100/80"><span>EXP {Number(pokemon.xp ?? 0).toLocaleString()}</span><span>{xp.toFixed(0)}%</span></div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-black/40"><div className="h-full rounded-full bg-cyan-300" style={{ width: `${xp}%` }} /></div>
            {canChoose && !isActive && pokemon.hp > 0 && <button type="button" disabled={busy} onClick={() => onSwitch(index)} className="mt-2 w-full rounded-lg border border-white/10 px-2 py-1 text-[10px] font-bold text-slate-100 hover:bg-white/5 disabled:opacity-50">Switch to this Pokémon</button>}
          </div>;
        })}
      </div>
    </article>
  );
}

function RaidState({ icon, title }: { icon: ReactNode; title: string }) {
  return <div className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center gap-4 rounded-3xl border border-white/10 bg-white/[.025] p-6 text-center text-slate-200"><span className="text-cyan-100">{icon}</span><p>{title}</p><a href="/battle" className="rounded-xl border border-white/10 px-4 py-2 text-sm hover:bg-white/5">Return to battle lobby</a></div>;
}
