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

create index if not exists messages_created_idx on public.messages (created_at desc);
create index if not exists notes_updated_idx on public.notes (updated_at desc);

-- ── 行级安全：只有白名单里的账号能读写 ────────────────
-- 白名单只有你能加人（Studio / SQL 里），客户端永远加不进来
create table if not exists public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note    text
);

alter table public.members enable row level security;
revoke all on public.members from anon;
revoke insert, update, delete on public.members from authenticated;

drop policy if exists members_read_self on public.members;
create policy members_read_self on public.members
  for select to authenticated using (user_id = auth.uid());

-- 现有数据里出现过的账号自动进白名单（正常只会是你们两台手机）
insert into public.members (user_id, note)
select distinct user_id, 'auto' from (
  select user_id from public.messages
  union select user_id from public.todos
  union select user_id from public.notes
) t
where user_id is not null
on conflict (user_id) do nothing;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.user_id = auth.uid());
$$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

alter table public.messages  enable row level security;
alter table public.todos     enable row level security;
alter table public.notes     enable row level security;

drop policy if exists "auth_all_messages"  on public.messages;
drop policy if exists "auth_all_todos"     on public.todos;
drop policy if exists "auth_all_notes"     on public.notes;
drop policy if exists messages_read        on public.messages;
drop policy if exists messages_insert      on public.messages;
drop policy if exists messages_update      on public.messages;
drop policy if exists messages_delete      on public.messages;
drop policy if exists todos_rw             on public.todos;
drop policy if exists notes_rw             on public.notes;

create policy messages_read on public.messages for select to authenticated
  using (public.is_member());
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_member() and user_id = auth.uid());
create policy messages_update on public.messages for update to authenticated
  using (public.is_member() and user_id = auth.uid())
  with check (public.is_member() and user_id = auth.uid());
-- 删除只放开给自己发的消息；「一键清空」按这个口径只清自己发的
create policy messages_delete on public.messages for delete to authenticated
  using (public.is_member() and user_id = auth.uid());

create policy todos_rw on public.todos for all to authenticated
  using (public.is_member()) with check (public.is_member());
create policy notes_rw on public.notes for all to authenticated
  using (public.is_member()) with check (public.is_member());

-- ── 实时推送 ─────────────────────────────────────────
alter table public.messages  replica identity full;
alter table public.todos     replica identity full;
alter table public.notes     replica identity full;

do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.todos;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.notes;
exception when duplicate_object then null; end $$;

-- ── 文件存储桶：files（私有）──────────────────────────
insert into storage.buckets (id, name, public)
values ('files', 'files', false)
on conflict (id) do nothing;

drop policy if exists "files_auth_all" on storage.objects;
drop policy if exists files_read   on storage.objects;
drop policy if exists files_write  on storage.objects;
drop policy if exists files_delete on storage.objects;

-- 路径约定：files/<自己的 uid>/<文件名>
create policy files_read on storage.objects for select to authenticated
  using (bucket_id = 'files' and public.is_member());
create policy files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and public.is_member()
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'files' and public.is_member()
         and (storage.foldername(name))[1] = auth.uid()::text);

-- 完成 ✓
select '互通 数据库已就绪' as result;
