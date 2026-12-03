// THE NO-PEEKING LEAK TEST (docs/BACKTEST_SPEC.md section 3.3).
// Insert fake matches that no honest predictor may see (the future, the same minute, a match still
// being played) with absurd scores, and assert that no prediction changes. Then prove the test is not
// vacuous: a fake match that IS in the past does change the prediction.
import { describe, expect, it } from 'vitest';
import { DataStore, loadTuningData, HISTORY_DELAY_MS, type Match } from '../src/data';
import { DEFAULT_MODEL, Predictor, type ModelConfig, type Prediction } from '../src/model';
import { findForbiddenEnv } from '../src/envguard';

const { store: realStore, warmup, tuning } = loadTuningData();
const all = [...warmup, ...tuning];
const HOUR = 3600_000;
const DAY = 24 * HOUR;

const models: Record<string, ModelConfig> = {
  'apex-v5': { ...DEFAULT_MODEL, kind: 'apex-v5' },
  ratings: { ...DEFAULT_MODEL, kind: 'ratings' },
  'ratings+dc(auto)': { ...DEFAULT_MODEL, kind: 'ratings', dc: 'auto' },
  'ratings+all proxies': { ...DEFAULT_MODEL, kind: 'ratings', proxies: { restDays: 0.01, form: 0.05, lateSeason: 0.1, refereeCorners: 1 } },
};

function fake(base: Match, over: Partial<Match> & { kickoffMs: number }): Match {
  const hasTime = over.hasTime ?? true;
  return {
    ...base,
    id: `FAKE_${over.kickoffMs}_${over.home ?? base.home}`,
    hg: 99,
    ag: 0,
    hthg: 50,
    htag: 0,
    hs: 99,
    as: 0,
    hst: 99,
    ast: 0,
    hc: 99,
    ac: 0,
    hasTime,
    availableAtMs: hasTime ? over.kickoffMs + HISTORY_DELAY_MS : over.kickoffMs + DAY,
    ...over,
  };
}

const lines = (p: Prediction) => p.lines.map((l) => [l.market, l.line, l.side, l.pApex, l.pBookie, l.odds]);

// a few target matches: early season, mid season, late season, in different leagues
const targets = ['2324_E0_5', '2324_D1_150', '2425_SP1_300', '2425_E1_400', '2324_N1_40'].map((id) => all.find((m) => m.id === id)).filter((m): m is Match => Boolean(m));

describe('no-peeking leak test', () => {
  it('has targets to test with', () => expect(targets.length).toBeGreaterThanOrEqual(4));

  for (const [name, cfg] of Object.entries(models)) {
    describe(name, () => {
      for (const t of targets) {
        it(`${t.id} (${t.home} v ${t.away}): fake future / same-minute / unfinished matches change nothing`, () => {
          const clean = new Predictor(realStore, cfg).predict(t);
          const polluted = new DataStore([
            ...all,
            fake(t, { kickoffMs: t.kickoffMs + DAY }), // the day after
            fake(t, { kickoffMs: t.kickoffMs + 90 * DAY }), // months later, same teams
            fake(t, { kickoffMs: t.kickoffMs, id: 'FAKE_same_minute' }), // the same minute
            fake(t, { kickoffMs: t.kickoffMs + 2 * HOUR, hasTime: true }), // later the same day
            fake(t, { kickoffMs: t.kickoffMs - HOUR }), // one hour before kickoff: not finished yet (3h delay)
            fake(t, { kickoffMs: t.kickoffMs - 2 * HOUR, home: t.away, away: t.home }), // two hours before kickoff, reversed fixture
            fake(t, { kickoffMs: Math.floor(t.kickoffMs / DAY) * DAY, hasTime: false }), // same day, no kickoff time in the file
          ]);
          const dirty = new Predictor(polluted, cfg).predict(t);
          expect(lines(dirty)).toEqual(lines(clean));
        });
      }

      it('is not vacuous: a fake match 5 days BEFORE kickoff does change the prediction', () => {
        const t = targets[1];
        const clean = new Predictor(realStore, cfg).predict(t);
        const polluted = new DataStore([...all, fake(t, { kickoffMs: t.kickoffMs - 5 * DAY })]);
        const dirty = new Predictor(polluted, cfg).predict(t);
        expect(lines(dirty)).not.toEqual(lines(clean));
      });
    });
  }

  it('closing prices and the result of the match itself are never inputs', () => {
    const t = targets[0];
    const clean = new Predictor(realStore, models.ratings).predict(t);
    const scrambled = all.map((m) => ({
      ...m,
      close: { ps: { h: 9, d: 9, a: 9, o25: 9, u25: 9, ahLine: 9, ahH: 9, ahA: 9 }, avg: { h: 9, d: 9, a: 9 } },
      ...(m.id === t.id ? { hg: 77, ag: 66, hc: 55, ac: 44, hst: 33, ast: 22 } : {}),
    }));
    const dirty = new Predictor(new DataStore(scrambled), models.ratings).predict(scrambled.find((m) => m.id === t.id) as Match);
    expect(lines(dirty)).toEqual(lines(clean));
  });

  it('the store only returns matches whose result was safe to use', () => {
    const t = targets[2];
    const got = realStore.finishedBefore(t.league, t.kickoffMs);
    expect(got.length).toBeGreaterThan(100);
    for (const m of got) {
      expect(m.kickoffMs).toBeLessThan(t.kickoffMs);
      expect(m.availableAtMs).toBeLessThanOrEqual(t.kickoffMs);
    }
  });

  it('the tuning loader never contains a locked season', () => {
    const seasons = new Set(all.map((m) => m.season));
    expect([...seasons].sort()).toEqual(['2223', '2324', '2425']);
    expect(tuning.every((m) => m.season === '2324' || m.season === '2425')).toBe(true);
    expect(warmup.every((m) => m.season === '2223')).toBe(true);
  });
});

describe('sandbox guard', () => {
  it('spots API keys and Supabase variables', () => {
    expect(findForbiddenEnv({ ANTHROPIC_API_KEY: 'x' })).toEqual(['ANTHROPIC_API_KEY']);
    expect(findForbiddenEnv({ NEXT_PUBLIC_SUPABASE_URL: 'x', SUPABASE_SERVICE_KEY: 'y' }).length).toBe(2);
    expect(findForbiddenEnv({ ODDS_API_KEY: '1', TAVILY_API_KEY: '2', GEMINI_API_KEY: '3' }).length).toBe(3);
    expect(findForbiddenEnv({ PATH: '/bin', HOME: '/h' })).toEqual([]);
  });
});

describe('the 3 hour rule in the store itself', () => {
  it('a match that kicked off 1h before is not history; one that kicked off 3h before is', () => {
    const t = targets[0];
    const asOf = t.kickoffMs;
    const store = new DataStore([fake(t, { kickoffMs: asOf - HOUR, id: 'F1' }), fake(t, { kickoffMs: asOf - 3 * HOUR, id: 'F3' }), fake(t, { kickoffMs: asOf - 2 * HOUR - 59 * 60_000, id: 'F2' })]);
    const ids = store.finishedBefore(t.league, asOf).map((m) => m.id);
    expect(ids).toEqual(['F3']);
  });
  it('a match with no kickoff time is history only from the next day', () => {
    const t = targets[0];
    const dayStart = Math.floor(t.kickoffMs / DAY) * DAY;
    const store = new DataStore([fake(t, { kickoffMs: dayStart, hasTime: false, id: 'ND' })]);
    expect(store.finishedBefore(t.league, dayStart + 20 * HOUR)).toHaveLength(0);
    expect(store.finishedBefore(t.league, dayStart + DAY)).toHaveLength(1);
  });
});
