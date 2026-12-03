-- Migrations applied to the live project during the v5 build (via the Supabase MCP, so they had
-- no files). Kept here as the record of what the database needs. All are additive or restrictive;
-- no data was deleted. Order matters.

-- 1. The runner uses the service role: it had lost table privileges.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;

-- 2. Link settled BET lines to the public track record, once each; indexes for the new access paths.
alter table public.global_track_record add column if not exists line_id uuid references public.lines(id) on delete set null;
alter table public.global_track_record add constraint global_track_record_line_id_key unique (line_id);
create index if not exists lines_run_rank_idx on public.lines(run_id, rank_in_match);
create index if not exists lines_match_idx on public.lines(match_id);
create index if not exists lines_unsettled_idx on public.lines(match_id) where result is null;
create index if not exists matches_kickoff_idx on public.matches(kickoff);
create index if not exists matches_fixture_idx on public.matches(external_fixture_id);
create index if not exists odds_snapshots_fixture_idx on public.odds_snapshots(fixture_id, taken_at desc);

-- 3. SECURITY: a signed-in user could set role='admin' on their own profile row. Only the server
-- (service role) writes profiles now.
drop policy if exists "users can update own profile" on public.profiles;
drop policy if exists "users can upsert own profile" on public.profiles;
revoke insert, update, delete, truncate, references, trigger on public.profiles from authenticated, anon;

-- 4. Runs made while building are test runs: never settled, never published, never in calibration.
-- New rows are marked by the runner itself (real = GitHub Actions).
alter table public.runs add column if not exists is_test boolean not null default false;
update public.runs set is_test = true;

-- 5. Browser-facing roles (anon, authenticated) have no write privilege on any public table.
-- All writes go through the server (service role). Reads stay governed by the existing RLS policies.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon, authenticated;

-- 6. The Run button queues a request; a GitHub workflow (manual-queue.yml) claims it, so no
-- personal access token has to live on Vercel.
alter table public.manual_runs add column if not exists status text not null default 'queued' check (status in ('queued','started','done'));
alter table public.manual_runs add column if not exists claimed_at timestamptz;
update public.manual_runs set status = 'done';
create index if not exists manual_runs_status_idx on public.manual_runs(status, created_at);

-- 7. APPLIED 2026-12-03 via the Supabase MCP (additive only). Admin settings (the bankroll). Read and written by the server only.
-- The app falls back to a bankroll of 100 until the admin saves one.
create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select, insert, update, delete on public.app_settings to service_role;
