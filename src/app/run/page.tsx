import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { RunBar } from '@/components/RunBar';
import { DemoRunBar } from '@/components/DemoRunBar';
import { StatTile } from '@/components/StatTile';
import { PicksTable, type PickRow } from '@/components/PicksTable';
import { NoPickLog, type NoPickRow } from '@/components/NoPickLog';
import { BetCard } from '@/components/BetCard';
import { Reveal } from '@/components/Reveal';
import { createClient } from '@/lib/supabase/server';
import { getRole } from '@/lib/auth-role';
import { loadRunState } from '@/lib/run-state';
import { getRunView, getSettledLines, sortBets } from '@/lib/run-data';
import { createAdminClient } from '@/lib/supabase/admin';
import { summarise } from '@/lib/line-stats';
import { summarizeTrackRecord, type TrackRecordRow } from '@/lib/track-record';
import { rigaDateTime } from '@/lib/format';
import { BankrollSetting } from '@/components/BankrollSetting';
import { getBankroll } from '@/lib/settings';
import { plLabel } from '@/lib/bankroll';

export const dynamic = 'force-dynamic';

// The dashboard. Admin: the run controls, the latest run's BET list and the live record.
// Everyone else: the same shape filled with the shared demo run (guest mode, not guest runs).
export default async function RunPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const role = await getRole(supabase, user);

  if (role === 'admin') return <AdminRunView />;
  return <GuestRunView />;
}

async function AdminRunView() {
  const db = createAdminClient();
  const [bankroll, state, { data: latestDone }, settled] = await Promise.all([
    getBankroll(),
    loadRunState(),
    db.from('runs').select('id').eq('status', 'completed').order('started_at', { ascending: false }).limit(1).maybeSingle(),
    getSettledLines(),
  ]);
  const run = latestDone ? await getRunView(latestDone.id as string) : null;
  const record = summarise(settled);
  const bets = sortBets((run?.matches ?? []).filter((m) => m.chosen?.verdict === 'BET'));

  return (
    <AppShell>
      <RunBar initial={state} />
      <BankrollSetting initial={bankroll} />

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          label="Hit rate"
          value={record.picks.hitRatePct === null ? '-' : record.picks.hitRatePct.toFixed(1) + '%'}
          subtitle={record.picks.decided > 0 ? record.picks.wins + ' of ' + record.picks.decided + ' settled' : 'nothing settled yet'}
          progressPct={record.picks.hitRatePct ?? undefined}
        />
        <StatTile label="Profit" value={record.picks.staked > 0 ? plLabel(record.picks.units, bankroll) : '-'} tone={record.picks.units >= 0 ? 'accent' : 'loss'} subtitle={record.picks.roiPct === null ? 'priced picks only' : 'ROI ' + record.picks.roiPct.toFixed(1) + '%'} />
        <StatTile label="Open picks" value={String(record.picks.open)} />
        <StatTile label="Lines settled" value={String(record.settledLines)} subtitle="goals markets" />
      </div>

      <div className="mt-8">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[11px] uppercase tracking-wide text-ink-muted">{run ? 'Latest run - ' + rigaDateTime(run.startedAt) + ' Riga' : 'No run yet'}</h2>
          {run ? (
            <Link href={'/results/' + run.id} className="inline-flex min-h-[44px] items-center text-[13px] text-accent hover:underline">
              Open the full run
            </Link>
          ) : null}
        </div>
        {bets.length === 0 ? (
          <p className="rounded-lg border border-hair bg-elevated px-5 py-4 text-[13px] text-ink-muted">{run ? 'No BET in the latest run.' : 'Press Run now, or wait for the next scheduled run.'}</p>
        ) : (
          <div className="space-y-4">
            {bets.slice(0, 5).map((m, i) => (
              <Reveal key={m.id} delay={i * 0.05}>
                <BetCard match={m} line={m.chosen!} href={'/results/' + run!.id + '/match/' + m.id} bankroll={bankroll} />
              </Reveal>
            ))}
            {bets.length > 5 ? (
              <Link href={'/results/' + run!.id} className="inline-flex min-h-[44px] items-center text-[13px] text-accent hover:underline">
                {bets.length - 5} more BET in the full run
              </Link>
            ) : null}
          </div>
        )}
      </div>
    </AppShell>
  );
}

async function GuestRunView() {
  const supabase = await createClient();

  const [{ data: demoRun }, { data: demoMatches }, { data: demoPicks }, { data: trackRecordRows }] = await Promise.all([
    supabase.from('demo_run').select('*').limit(1).maybeSingle(),
    supabase.from('demo_match').select('*'),
    supabase.from('demo_pick').select('*'),
    supabase.from('global_track_record').select('*'),
  ]);

  const summary = summarizeTrackRecord(
    (trackRecordRows ?? []).map(
      (r): TrackRecordRow => ({
        id: r.id,
        settledAt: r.settled_at,
        competition: r.competition,
        matchLabel: r.match_label,
        market: r.market,
        tier: r.tier,
        result: r.result as TrackRecordRow['result'],
        roiPct: r.roi_pct !== null ? Number(r.roi_pct) : null,
        clvPct: r.clv_pct !== null ? Number(r.clv_pct) : null,
        stakePct: Number(r.stake_pct),
      }),
    ),
  );

  const matchById = new Map((demoMatches ?? []).map((m) => [m.id, m]));
  const placedPicks = (demoPicks ?? []).filter((p) => p.is_pick);
  const rejectedPicks = (demoPicks ?? []).filter((p) => !p.is_pick);
  const droppedMatches = (demoMatches ?? []).filter((m) => m.stage === 'dropped');

  const picks: PickRow[] = placedPicks.map((pick) => {
    const match = matchById.get(pick.match_id);
    return {
      id: pick.id,
      matchLabel: match ? `${match.home_team} vs ${match.away_team}` : '—',
      competition: match?.competition ?? '',
      market: pick.market,
      line: pick.line,
      tier: pick.tier,
      entryOdds: pick.entry_odds !== null ? Number(pick.entry_odds) : null,
      probability: Number(pick.probability),
      edge: pick.edge !== null ? Number(pick.edge) : null,
      stakePct: Number(pick.stake_pct),
      modelConfidence: Number(pick.model_confidence),
      dataConfidence: Number(pick.data_confidence),
      lineupConfidence: Number(pick.lineup_confidence),
    };
  });

  const noPickRows: NoPickRow[] = [
    ...rejectedPicks.map((pick) => {
      const match = matchById.get(pick.match_id);
      return { id: pick.id, label: match ? `${match.home_team} vs ${match.away_team}` : '—', reason: pick.no_pick_reason ?? '' };
    }),
    ...droppedMatches.map((match) => ({ id: match.id, label: `${match.home_team} vs ${match.away_team}`, reason: match.drop_reason ?? '' })),
  ];

  const sampleRunLabel = demoRun
    ? `Sample run · ${new Date(demoRun.started_at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${demoRun.scanned_count} scanned · ${demoRun.entered_count} analyzed · ${picks.length} picks`
    : 'Sample run';

  return (
    <AppShell>
      <DemoRunBar sampleRunLabel={sampleRunLabel} />

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Hit rate" value={`${summary.hitRatePct.toFixed(1)}%`} subtitle={`${summary.wins} of ${summary.wins + summary.losses} · live`} progressPct={summary.hitRatePct} />
        <StatTile label="ROI" value={`${summary.roiPct >= 0 ? '+' : ''}${summary.roiPct.toFixed(1)}%`} tone={summary.roiPct >= 0 ? 'accent' : 'loss'} subtitle="live" />
        <StatTile label="Avg CLV" value={`${summary.avgClvPct >= 0 ? '+' : ''}${summary.avgClvPct.toFixed(1)}%`} tone={summary.avgClvPct >= 0 ? 'accent' : 'loss'} subtitle="live" />
        <StatTile label="Sample picks" value={String(picks.length)} subtitle="this run" />
      </div>

      <div className="mt-8">
        <h2 className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">Sample run picks</h2>
        <PicksTable picks={picks} />
      </div>

      {noPickRows.length > 0 ? (
        <div className="mt-8">
          <h2 className="mb-3 text-[11px] uppercase tracking-wide text-ink-muted">No-pick log</h2>
          <NoPickLog rows={noPickRows} />
        </div>
      ) : null}
    </AppShell>
  );
}
