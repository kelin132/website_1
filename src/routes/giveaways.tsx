import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import {
  Clock3,
  Crown,
  Gift,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/aidoru/AppShell";
import { UserAvatar } from "@/components/aidoru/UserAvatar";
import { useSession } from "@/components/aidoru/session";
import {
  createGiveaway as createGiveawayRequest,
  deleteEndedGiveaway as deleteGiveawayRequest,
  fetchGiveawayBoard,
  joinGiveaway as joinGiveawayRequest,
} from "@/lib/giveaways.functions";
import type { GiveawayBoard } from "@/lib/giveaways";

const PAGE_URL = "https://aidoru.zone.id/giveaways";
const PREVIEW_IMAGE = "https://aidoru.zone.id/page-previews/giveaways.jpg";
const GIVEAWAY_QUERY_KEY = ["aidoru", "giveaways"] as const;
const WINTER_MELODY = [
  659.25, 783.99, 880, 783.99, 659.25, 523.25, 587.33, 659.25, 783.99, 880,
  987.77, 880, 783.99, 659.25, 587.33, 523.25, 659.25, 783.99, 659.25, 587.33,
  523.25, 493.88, 523.25, 587.33, 659.25, 587.33, 523.25, 440, 493.88, 523.25,
  587.33, 659.25,
];

export const Route = createFileRoute("/giveaways")({
  head: () => ({
    meta: [
      { title: "Winter Giveaways — AIDORU" },
      {
        name: "description",
        content:
          "Join the AIDORU winter giveaway and follow the live countdown to the winner.",
      },
      { property: "og:title", content: "AIDORU Winter Giveaways" },
      {
        property: "og:description",
        content:
          "A festive AIDORU giveaway with a live countdown, instant entry, and a winner revealed at the end.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: PAGE_URL },
      { property: "og:image", content: PREVIEW_IMAGE },
      {
        property: "og:image:alt",
        content:
          "The AIDORU winter giveaway page with its festive anime character artwork.",
      },
      { property: "og:image:type", content: "image/jpeg" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "AIDORU Winter Giveaways" },
      {
        name: "twitter:description",
        content: "Join the giveaway and watch the live draw countdown.",
      },
      { name: "twitter:image", content: PREVIEW_IMAGE },
    ],
    links: [
      {
        rel: "preload",
        href: "/page-previews/giveaways.jpg",
        as: "image",
        type: "image/jpeg",
      },
    ],
  }),
  component: GiveawaysPage,
});

function GiveawaysPage() {
  return (
    <AppShell
      title="Winter Giveaways"
      subtitle="A little holiday magic for the trainer community."
      hidePageHeading
    >
      <GiveawaysBoard />
    </AppShell>
  );
}

function GiveawaysBoard() {
  const queryClient = useQueryClient();
  const session = useSession();
  const getBoard = useServerFn(fetchGiveawayBoard);
  const createOnServer = useServerFn(createGiveawayRequest);
  const joinOnServer = useServerFn(joinGiveawayRequest);
  const deleteOnServer = useServerFn(deleteGiveawayRequest);
  const [reward, setReward] = useState("");
  const [endsAt, setEndsAt] = useState(() =>
    localDateTimeValue(new Date(Date.now() + 24 * 60 * 60 * 1000)),
  );
  const [clock, setClock] = useState(0);

  const boardQuery = useQuery<GiveawayBoard>({
    queryKey: GIVEAWAY_QUERY_KEY,
    queryFn: () => getBoard(),
    refetchInterval: (query) =>
      query.state.data?.giveaway?.status === "active" ? 4_000 : 15_000,
    refetchIntervalInBackground: false,
    staleTime: 2_000,
    retry: false,
  });

  useEffect(() => {
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const create = useMutation({
    mutationFn: (input: { reward: string; endsAt: string }) =>
      createOnServer({ data: input }),
    onSuccess: (nextBoard) => {
      queryClient.setQueryData(GIVEAWAY_QUERY_KEY, nextBoard);
      setReward("");
      setEndsAt(localDateTimeValue(new Date(Date.now() + 24 * 60 * 60 * 1000)));
      toast.success("The giveaway is live.");
    },
    onError: (error: Error) =>
      toast.error(error.message || "The giveaway could not be created."),
  });

  const join = useMutation({
    mutationFn: (giveawayId: string) => joinOnServer({ data: { giveawayId } }),
    onMutate: async (giveawayId) => {
      await queryClient.cancelQueries({ queryKey: GIVEAWAY_QUERY_KEY });
      const previousBoard =
        queryClient.getQueryData<GiveawayBoard>(GIVEAWAY_QUERY_KEY);
      queryClient.setQueryData<GiveawayBoard>(GIVEAWAY_QUERY_KEY, (current) => {
        if (
          !current?.giveaway ||
          current.giveaway.id !== giveawayId ||
          current.giveaway.status !== "active" ||
          current.giveaway.joined
        ) {
          return current;
        }
        return {
          ...current,
          giveaway: {
            ...current.giveaway,
            joined: true,
            participantCount: current.giveaway.participantCount + 1,
          },
        };
      });
      return { previousBoard };
    },
    onSuccess: (nextBoard) => {
      queryClient.setQueryData(GIVEAWAY_QUERY_KEY, nextBoard);
      toast.success("You’re in. Good luck!");
    },
    onError: (error: Error, _giveawayId, context) => {
      if (context?.previousBoard) {
        queryClient.setQueryData(GIVEAWAY_QUERY_KEY, context.previousBoard);
      }
      toast.error(error.message || "Your entry could not be saved. Try again.");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: GIVEAWAY_QUERY_KEY });
    },
  });

  const remove = useMutation({
    mutationFn: (giveawayId: string) =>
      deleteOnServer({ data: { giveawayId } }),
    onSuccess: (nextBoard) => {
      queryClient.setQueryData(GIVEAWAY_QUERY_KEY, nextBoard);
      toast.success("The previous giveaway and winner display were cleared.");
    },
    onError: (error: Error) =>
      toast.error(error.message || "The giveaway could not be cleared."),
  });

  const board = boardQuery.data;
  const giveaway = board?.giveaway ?? null;
  const remaining =
    giveaway?.status === "active" && clock
      ? Math.max(0, new Date(giveaway.endsAt).getTime() - clock)
      : null;
  const countdown = remaining === null ? null : formatCountdown(remaining);

  function submitGiveaway(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!endsAt) {
      toast.error("Choose when the giveaway should end.");
      return;
    }
    create.mutate({ reward, endsAt: new Date(endsAt).toISOString() });
  }

  function joinCurrentGiveaway() {
    if (
      !giveaway ||
      giveaway.status !== "active" ||
      giveaway.joined ||
      join.isPending
    )
      return;
    if (!session.data) {
      window.location.assign("/login?returnTo=%2Fgiveaways");
      return;
    }
    join.mutate(giveaway.id);
  }

  function clearPreviousGiveaway() {
    if (!giveaway || giveaway.status !== "ended" || remove.isPending) return;
    const confirmed = window.confirm(
      "Clear this finished giveaway? Its winner display and entry history will be removed.",
    );
    if (confirmed) remove.mutate(giveaway.id);
  }

  return (
    <div className="giveaway-page">
      <WinterMusic />
      <div className="giveaway-snow-layer" aria-hidden="true">
        {Array.from({ length: 38 }, (_, index) => {
          const size = 2 + (index % 4);
          const style: CSSProperties = {
            left: `${(index * 37) % 100}%`,
            width: `${size}px`,
            height: `${size}px`,
            opacity: 0.3 + ((index * 3) % 6) * 0.1,
            animationDelay: `-${(index * 7) % 18}s`,
            animationDuration: `${12 + ((index * 5) % 12)}s`,
          };
          return (
            <span key={index} className="giveaway-snowflake" style={style} />
          );
        })}
      </div>

      <div className="giveaway-content">
        <header className="giveaway-intro">
          <p className="giveaway-kicker">
            <span className="giveaway-snow-symbol" aria-hidden="true">
              ❄
            </span>
            AIDORU HOLIDAY EVENT
          </p>
          <h1 className="giveaway-title">
            Winter <span>Giveaways</span>
          </h1>
          <p className="giveaway-subtitle">
            One quick entry, one festive surprise. Stay for the draw.
          </p>
        </header>

        {boardQuery.isLoading && (
          <section className="giveaway-empty" aria-live="polite">
            <span className="giveaway-loading-mark">
              <span
                className="giveaway-snow-symbol animate-spin"
                aria-hidden="true"
              >
                ❄
              </span>
            </span>
            <p>Checking the giveaway board…</p>
          </section>
        )}

        {boardQuery.isError && (
          <section className="giveaway-empty" role="alert">
            <p>The giveaway board is having a quiet moment.</p>
            <button
              type="button"
              className="giveaway-soft-button"
              onClick={() => void boardQuery.refetch()}
            >
              Try again
            </button>
          </section>
        )}

        {!boardQuery.isLoading && !boardQuery.isError && !giveaway && (
          <section className="giveaway-empty">
            <span className="giveaway-empty-icon">
              <Gift aria-hidden="true" className="size-8" />
            </span>
            <h2>No giveaways at the moment — try again soon.</h2>
            <p>When the next prize is ready, it will appear here.</p>
          </section>
        )}

        {giveaway && (
          <section
            className="giveaway-prize"
            data-state={giveaway.status}
            aria-labelledby="giveaway-reward-title"
          >
            <div className="giveaway-prize-glow" aria-hidden="true" />
            <div className="giveaway-prize-topline">
              <span className="giveaway-status">
                <span className="giveaway-status-dot" />
                {giveaway.status === "active"
                  ? "LIVE GIVEAWAY"
                  : "DRAW COMPLETE"}
              </span>
              <span className="giveaway-date">
                <Clock3 aria-hidden="true" className="size-4" />
                {giveaway.status === "active"
                  ? (countdown ?? "Starting…")
                  : `Ended ${formatDate(giveaway.endedAt ?? giveaway.endsAt)}`}
              </span>
            </div>

            <div className="giveaway-reward-block">
              <p className="giveaway-reward-label" id="giveaway-reward-title">
                {giveaway.status === "active" ? "THE PRIZE" : "PRIZE WON"}
              </p>
              <h2 className="giveaway-reward">{giveaway.reward}</h2>
            </div>

            <div className="giveaway-stats">
              <div className="giveaway-stat">
                <Users aria-hidden="true" className="size-5" />
                <span>
                  <strong>{giveaway.participantCount}</strong> trainers joined
                </span>
              </div>
              <div className="giveaway-stat">
                <ClockLabel />
                <span>
                  {giveaway.status === "active" ? (
                    <>
                      Time left <strong>{countdown ?? "Starting…"}</strong>
                    </>
                  ) : (
                    <>
                      Draw <strong>finished</strong>
                    </>
                  )}
                </span>
              </div>
            </div>

            {giveaway.status === "active" ? (
              <div className="giveaway-action">
                <button
                  type="button"
                  className="giveaway-join-button"
                  onClick={joinCurrentGiveaway}
                  disabled={
                    giveaway.joined || join.isPending || remaining === 0
                  }
                  aria-live="polite"
                >
                  {giveaway.joined
                    ? "Joined ✓"
                    : join.isPending
                      ? "Joining…"
                      : !session.data && !session.isLoading
                        ? "Sign in to join"
                        : "Join giveaway"}
                  {!giveaway.joined && !join.isPending && (
                    <Sparkles aria-hidden="true" className="size-5" />
                  )}
                </button>
                <p className="giveaway-action-note">
                  {giveaway.joined
                    ? "Your entry is saved. You can only enter once."
                    : !session.data && !session.isLoading
                      ? "Sign in with your AIDORU account; one entry per trainer."
                      : "One entry per trainer. Your entry saves as soon as you tap."}
                </p>
              </div>
            ) : (
              <div className="giveaway-winner">
                <div className="giveaway-winner-heading">
                  <Trophy aria-hidden="true" className="size-5" />
                  <span>{giveaway.winner ? "OUR WINNER" : "THE DRAW"}</span>
                </div>
                {giveaway.winner ? (
                  <div className="giveaway-winner-person">
                    <UserAvatar
                      name={giveaway.winner.name}
                      src={giveaway.winner.avatarUrl}
                      className="giveaway-winner-avatar"
                    />
                    <div className="min-w-0">
                      <p className="giveaway-winner-name">
                        {giveaway.winner.name}
                      </p>
                      <p className="giveaway-winner-caption">
                        Congratulations — you won!
                      </p>
                    </div>
                    <Crown
                      aria-hidden="true"
                      className="giveaway-winner-crown size-6"
                    />
                  </div>
                ) : (
                  <p className="giveaway-no-winner">
                    No entries this time. The next giveaway is waiting.
                  </p>
                )}
              </div>
            )}

            {board?.canManage && giveaway.status === "ended" && (
              <button
                type="button"
                className="giveaway-clear-button"
                onClick={clearPreviousGiveaway}
                disabled={remove.isPending}
              >
                <Trash2 aria-hidden="true" className="size-4" />
                {remove.isPending ? "Clearing…" : "Clear previous giveaway"}
              </button>
            )}
          </section>
        )}

        {board?.canManage && !giveaway && (
          <form className="giveaway-owner-form" onSubmit={submitGiveaway}>
            <div className="giveaway-owner-heading">
              <span className="giveaway-owner-icon">
                <Crown aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2>Create a giveaway</h2>
                <p>
                  Only the site owner and authorized admins can publish one.
                </p>
              </div>
            </div>
            <label className="giveaway-field">
              <span>Reward</span>
              <input
                value={reward}
                onChange={(event) => setReward(event.target.value)}
                placeholder="What can trainers win?"
                maxLength={120}
                required
              />
            </label>
            <label className="giveaway-field">
              <span>Giveaway ends</span>
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(event) => setEndsAt(event.target.value)}
                required
              />
            </label>
            <button
              type="submit"
              className="giveaway-owner-button"
              disabled={create.isPending}
            >
              <Gift aria-hidden="true" className="size-4" />
              {create.isPending ? "Creating…" : "Start giveaway"}
            </button>
          </form>
        )}

        <footer className="giveaway-footer">
          <span className="giveaway-snow-symbol" aria-hidden="true">
            ❄
          </span>
          <span>May your winter be full of good luck.</span>
        </footer>
      </div>
    </div>
  );
}

function ClockLabel() {
  return <Clock3 aria-hidden="true" className="size-5" />;
}

function localDateTimeValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function formatCountdown(milliseconds: number): string {
  if (milliseconds <= 0) return "Drawing…";
  const totalSeconds = Math.floor(milliseconds / 1_000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const time = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return days > 0 ? `${days}d ${time}` : time;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function playBell(
  context: AudioContext,
  frequency: number,
  duration: number,
  volume: number,
) {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const now = context.currentTime + 0.02;
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, now);
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(volume, now + 0.025);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(envelope);
  envelope.connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.03);
}

function WinterMusic() {
  useEffect(() => {
    let context: AudioContext | null = null;
    let timer: number | undefined;
    let step = 0;

    const start = () => {
      if (!context) context = new AudioContext();
      if (context.state === "suspended")
        void context.resume().catch(() => undefined);
      if (timer !== undefined) return;
      timer = window.setInterval(() => {
        if (!context || context.state !== "running") return;
        const note = WINTER_MELODY[step % WINTER_MELODY.length];
        if (note) playBell(context, note, 0.62, 0.018);
        if (step % 4 === 0) {
          const bass = [196, 174.61, 130.81, 164.81][Math.floor(step / 4) % 4];
          if (bass) playBell(context, bass, 0.95, 0.009);
        }
        step += 1;
      }, 540);
    };

    const resumeOnGesture = () => start();
    try {
      start();
    } catch {
      // Some browsers require a user gesture before creating audio.
    }
    document.addEventListener("pointerdown", resumeOnGesture, { once: true });
    document.addEventListener("keydown", resumeOnGesture, { once: true });

    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener("pointerdown", resumeOnGesture);
      document.removeEventListener("keydown", resumeOnGesture);
      if (context) void context.close().catch(() => undefined);
    };
  }, []);

  return null;
}
