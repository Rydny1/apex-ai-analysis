-- v6: mark the engine on each run and the pick on each line. Additive only.
alter table public.runs add column if not exists engine text not null default 'v5';
alter table public.lines add column if not exists is_pick boolean not null default false;
alter table public.lines add column if not exists is_edge boolean not null default false;
create index if not exists lines_pick_idx on public.lines(run_id) where is_pick;
create index if not exists runs_engine_idx on public.runs(engine, started_at desc);
