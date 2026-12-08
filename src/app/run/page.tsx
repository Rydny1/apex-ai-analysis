import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { RunBar } from '@/components/RunBar';
import { DemoRunBar } from '@/components/DemoRunBar';
import { StatTile } from '@/components/StatTile';
import { PicksTable, type PickRow } from '@/components/PicksTable';
import { NoPickLog, type NoPickRow } from '@/components/NoPickLog';
import { PickSections } from '@/components/PickSections';
import { KindTiles } from '@/components/KindTiles';
import { createClient } from '@/lib/supabase/server';
import { getCurrentRole } from '@/lib/auth-user';
import { loadRunState } from '@/lib/run-state';
import { getRunView } from '@/lib/run-data';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPublicStats } from '@/lib/public-stats';
import { summarizeTrackRecord, type TrackRecordRow } from '@/lib/track-record';
import { rigaDateTime } from '@/lib/format';
import { BankrollSetting } from '@/components/BankrollSetting';
import { getBankroll } from '@/lib/settings';

export const dynamic = 'force-dynamic';

// The dashboard. Admin: the run controls, the latest run's BET list and the live record.
// Everyone else: the same shape filled with the shared demo run (guest mode, not guest runs).
export default async function RunPage() {
  return (await getCurrentRole()) === 'admin' ? <AdminRunView /> : <GuestRunView />;
}

async function AdminRunView() {
  const db = createAdminClient();
  const [bankroll, state, { data: recentRuns }, { summary: record }] = await Promise.all([
    getBankroll(),
    loadRunState(),
    db.from('runs').select('id, started_at, trigger').eq('status', 'completed').eq('is_test', false).order('started_at', { ascending: false }).limit(8),
    getPublicStats(),
  ]);
  // Show the newest run that actually has picks. A quick manual run for today's games can finish with none, and
  // it must not hide the last real run. If a newer run found nothing, say so.
  const recentIds = (recentRuns ?? []).map((r) => r.id as string);
  const { data: pickRows } = recentIds.length ? await db.from('lines').select('run_id').eq('is_pick', true).in('run_id', recentIds) : { data: [] as { run_id: string }[] };
  const withPicks = new Set((pickRows ?? []).map((r) => r.run_id as string));
  const shown = (recentRuns ?? []).find((r) => withPicks.has(r.id as string)) ?? (recentRuns ?? [])[0] ?? null;
  const newerEmpty = (recentRuns ?? []).filter((r) => shown && (r.started_at as string) > (shown.started_at as string) && !withPicks.has(r.id as string));
  const run = shown ? await getRunView(shown.id as string) : null;

  return (
    <AppShell>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[11px] uppercase tracking-wide text-ink-muted">{run ? 'Latest run - ' + rigaDateTime(run.startedAt) + ' Riga' : 'No run yet'}</h2>
        <div className="flex gap-4">
          {run ? (
            <Link href={'/results/' + run.id} className="inline-flex min-h-[44px] items-center text-[13px] text-accent hover:underline">
              Full run
            </Link>
          ) : null}
          <a href="#controls" className="inline-flex min-h-[44px] items-center text-[13px] text-accent hover:underline">
            Run controls
          </a>
        </div>
      </div>
      {newerEmpty.length > 0 ? (
        <p className="mb-3 rounded-lg border border-hair bg-elevated px-4 py-3 text-[13px] text-ink-secondary">
          A newer run ({rigaDateTime(newerEmpty[0].started_at as string)} Riga, {newerEmpty[0].trigger === 'manual' ? 'run by hand' : 'scheduled'}) found no picks, so the last run with picks is shown below.
        </p>
      ) : null}
      {run ? <PickSections run={run} bankroll={bankroll} limit={6} /> : <p className="rounded-lg border border-hair bg-elevated px-5 py-4 text-[13px] text-ink-muted">Press Run now, or wait for the next scheduled run.</p>}

      <div className="mt-8">
        <KindTiles s={record} />
        {record.insights.length > 0 ? <p className="mt-3 text-[12px] text-ink-muted">{record.insights.join(' ')}</p> : null}
        <Link href="/tracking" className="mt-1 inline-flex min-h-[44px] items-center text-[13px] text-accent hover:underline">
          Full track record
        </Link>
      </div>

      <div id="controls" className="mt-6 scroll-mt-4">
        <RunBar initial={state} />
        <BankrollSetting initial={bankroll} />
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
