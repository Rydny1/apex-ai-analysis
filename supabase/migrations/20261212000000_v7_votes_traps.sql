-- v7 "CONFLUENCE": the vote (model>=market, no trap tag, EDGE rule) and the trap tags
-- that cost a gated line a vote. Additive only. Set only on the one logged line per
-- gated match (is_pick = true), BET or SKIP alike, for the 60-pick check.
alter table public.lines add column if not exists votes smallint;
alter table public.lines add column if not exists trap_tags jsonb not null default '[]';
create index if not exists lines_votes_idx on public.lines(run_id) where votes is not null;
