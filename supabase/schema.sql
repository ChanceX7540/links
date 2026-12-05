-- ══════════════════════════════════════════════════════════
--  互通 · 数据库初始化
--  用法：Supabase 控制台 → SQL Editor → New query → 粘贴全部 → Run
--  可以重复运行，不会报错也不会丢数据
-- ══════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ── 表 ──────────────────────────────────────────────
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  author      text,
  body        text,
  file_path   text,
  file_name   text,
  file_size   bigint,
  file_type   text,
  created_at  timestamptz not null default now()
);

create table if not exists public.todos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  author      text,
  content     text not null,
  done        boolean not null default false,
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists public.notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  author      text,
  title       text default '',
  body        text default '',
  updated_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.locations (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  name        text,
  lat         double precision not null,
  lng         double precision not null,
  accuracy    double precision,
  updated_at  timestamptz not null default now()
);

create index if not exists messages_created_idx on public.messages (created_at desc);
create index if not exists notes_updated_idx on public.notes (updated_at desc);

-- ── 行级安全：只有已登录用户能读写 ────────────────────
alter table public.messages  enable row level security;
alter table public.todos     enable row level security;
alter table public.notes     enable row level security;
alter table public.locations enable row level security;

drop policy if exists "auth_all_messages"  on public.messages;
drop policy if exists "auth_all_todos"     on public.todos;
drop policy if exists "auth_all_notes"     on public.notes;
drop policy if exists "auth_all_locations" on public.locations;

create policy "auth_all_messages"  on public.messages  for all to authenticated using (true) with check (true);
create policy "auth_all_todos"     on public.todos     for all to authenticated using (true) with check (true);
create policy "auth_all_notes"     on public.notes     for all to authenticated using (true) with check (true);
create policy "auth_all_locations" on public.locations for all to authenticated using (true) with check (true);

-- ── 实时推送 ─────────────────────────────────────────
alter table public.messages  replica identity full;
alter table public.todos     replica identity full;
alter table public.notes     replica identity full;
alter table public.locations replica identity full;

do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.todos;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.notes;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.locations;
exception when duplicate_object then null; end $$;

-- ── 文件存储桶：files（私有）──────────────────────────
insert into storage.buckets (id, name, public)
values ('files', 'files', false)
on conflict (id) do nothing;

drop policy if exists "files_auth_all" on storage.objects;
create policy "files_auth_all" on storage.objects
  for all to authenticated
  using (bucket_id = 'files')
  with check (bucket_id = 'files');

-- 完成 ✓
select '互通 数据库已就绪' as result;
