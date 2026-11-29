import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldAlert, LogOut, ShieldCheck } from "lucide-react";
import { getModerationStatus, setModerationConsent } from "@/lib/moderation.functions";
import { useLogout } from "./session";

const statusKey = ["aidoru", "moderation"] as const;

export function ModerationGate({ children }: { children: ReactNode }) {
  const getStatus = useServerFn(getModerationStatus);
  const setConsent = useServerFn(setModerationConsent);
  const client = useQueryClient();
  const logout = useLogout();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const status = useQuery({ queryKey: statusKey, queryFn: () => getStatus(),
    staleTime: 5_000, refetchInterval: 15_000, retry: 1 });
  const consent = useMutation({
    mutationFn: (allowed: boolean) => setConsent({ data: { allowed } }),
    onSuccess: async () => { setPrivacyOpen(false); await client.invalidateQueries({ queryKey: statusKey }); },
  });
  const deadline = status.data?.suspension?.endsAt;
  const offset = status.data ? Date.parse(status.data.serverNow) - status.dataUpdatedAt : 0;
  const seconds = deadline ? Math.max(0, Math.ceil((Date.parse(deadline) - now - offset) / 1000)) : 0;
  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);
  useEffect(() => {
    if (deadline && seconds === 0) {
      void client.invalidateQueries({ queryKey: statusKey });
      void client.invalidateQueries({ queryKey: ["aidoru", "session"] });
    }
  }, [deadline, seconds, client]);
  const signOut = async () => { await logout.mutateAsync(); window.location.assign("/"); };

  if (status.isPending) return <div className="grid min-h-screen place-items-center bg-[#0e1016] text-slate-300" role="status">Checking account access…</div>;
  if (status.isError) return <div className="grid min-h-screen place-items-center bg-[#0e1016] p-8 text-center text-slate-300">
    <div><p>Account access could not be verified. No changes were made.</p>
      <button className="mt-5 rounded-xl border border-slate-600 px-6 py-3" onClick={() => void status.refetch()}>Try again</button></div>
  </div>;

  const privacy = status.data?.signedIn && (privacyOpen || status.data.consent === null) ? (
    <section role="dialog" aria-label="Optional account safety signals" className="fixed bottom-5 left-4 right-4 z-[100] mx-auto max-w-xl rounded-2xl border border-slate-600 bg-[#171c27] p-5 text-sm text-slate-200 shadow-2xl">
      <h2 className="mb-2 flex items-center gap-2 font-semibold text-white"><ShieldCheck size={18} /> Optional account-safety signals</h2>
      <p className="mb-2">Completed rewards, gifts, trades and battles are recorded for up to seven days to detect abuse. Flags require owner review; they never cause automatic bans.</p>
      <p>With your permission, a first-party browser identifier and protected network signals, where configured, can support abuse investigations. We do not collect IPs from WhatsApp or Discord, fingerprint your device, or save raw IP addresses.</p>
      <p className="mt-2 text-slate-400">Signals rotate daily and expire after seven days. Shared devices and networks never prove alt-account abuse. Declining does not restrict play. You can withdraw permission here and delete your stored signals.</p>
      {consent.isError && <p className="mt-2 text-rose-300">Your choice could not be saved. Please try again.</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        <button disabled={consent.isPending} onClick={() => consent.mutate(false)} className="rounded-lg border border-slate-500 px-4 py-2">No thanks / withdraw</button>
        <button disabled={consent.isPending} onClick={() => consent.mutate(true)} className="rounded-lg bg-teal-300 px-4 py-2 font-semibold text-slate-950">Allow optional signals</button>
      </div>
    </section>
  ) : null;
  if (status.data?.suspension) return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#0e1016] px-6 py-16 font-sans text-slate-100">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-7 flex h-16 w-16 items-center justify-center rounded-3xl border border-amber-300/25 bg-amber-300/5 text-amber-200"><ShieldAlert size={30} /></div>
        <h1 className="text-3xl font-bold tracking-tight">Your account is temporarily suspended</h1>
        <p className="mt-5 leading-7 text-slate-400">A moderation action has temporarily restricted this account. This restriction expires automatically; any separate permanent bans remain in force.</p>
        <section className="mt-8 rounded-2xl border border-slate-700 border-l-4 border-l-amber-300/70 bg-[#161a23] p-5 text-left">
          <h2 className="text-sm font-semibold text-amber-200">Suspension reason</h2>
          <p className="mt-3 whitespace-pre-wrap break-words leading-7 text-slate-300">{status.data.suspension.reason}</p>
        </section>
        <p className="mt-8 text-sm text-slate-500">Suspension ends {new Date(status.data.suspension.endsAt).toLocaleString()} (your local time)</p>
        <p className="mt-3 text-xl font-semibold text-amber-200" aria-live="off">
          {seconds > 0 ? `${Math.floor(seconds / 86400)}d ${Math.floor(seconds / 3600) % 24}h ${Math.floor(seconds / 60) % 60}m ${seconds % 60}s remaining` : "Checking whether access can be restored…"}
        </p>
        <button disabled={logout.isPending} onClick={() => void signOut()} className="mt-10 inline-flex items-center gap-2 rounded-xl border border-teal-300/30 px-8 py-3 text-teal-200"><LogOut size={17} /> Log out</button>
        <button onClick={() => setPrivacyOpen(true)} className="mt-6 block w-full text-xs text-slate-500 underline">Optional signal privacy settings</button>
      </div>
      {privacy}
    </main>
  );
  return <>{children}{status.data?.signedIn && <button onClick={() => setPrivacyOpen(true)} className="fixed bottom-2 right-3 z-40 rounded-md bg-background/90 px-2 py-1 text-[11px] text-muted-foreground">Safety privacy settings</button>}{privacy}</>;
}
