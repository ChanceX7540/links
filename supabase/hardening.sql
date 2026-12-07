-- ══════════════════════════════════════════════════════════
--  互通 · 加固脚本（v1.6）
--  用法：Supabase 控制台 → SQL Editor → New query → 粘贴全部 → Run
--  可以重复运行，不丢数据。
--
--  做四件事：
--   ① 把「登录即可读写」收紧成「只白名单里的账号能读写」
--   ② 撤回的 2 分钟限制从客户端搬到数据库
--   ③ 私有桶按人收口（只能写自己 uid 目录下的文件）
--   ④ 保留你们两人对现有数据的全部访问
--
--  2026-12-07 核对：线上已经是 schema.sql v1 的 using(true) 策略，
--  members 表与 is_member() 都不存在，本脚本尚未执行过。
--  注册开关已是关的（/auth/v1/settings → disable_signup=true），不用再动 Studio。
--
--  注意：messages 的删除按「只删自己发的」收口，所以 App 里的
--  「一键清空」清完之后只会清掉你自己发的那半，对方发的还在。
-- ══════════════════════════════════════════════════════════

begin;

-- ── ① 成员白名单 ─────────────────────────────────────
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

-- ── ② 三张表按白名单判定 ─────────────────────────────
drop policy if exists "auth_all_messages" on public.messages;
drop policy if exists "auth_all_todos"    on public.todos;
drop policy if exists "auth_all_notes"    on public.notes;

drop policy if exists messages_read   on public.messages;
drop policy if exists messages_insert on public.messages;
drop policy if exists messages_update on public.messages;
drop policy if exists messages_delete on public.messages;
drop policy if exists todos_rw        on public.todos;
drop policy if exists notes_rw        on public.notes;

create policy messages_read on public.messages for select to authenticated
  using (public.is_member());
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_member() and user_id = auth.uid());
create policy messages_update on public.messages for update to authenticated
  using (public.is_member() and user_id = auth.uid())
  with check (public.is_member() and user_id = auth.uid());
create policy messages_delete on public.messages for delete to authenticated
  using (public.is_member() and user_id = auth.uid());

create policy todos_rw on public.todos for all to authenticated
  using (public.is_member()) with check (public.is_member());
create policy notes_rw on public.notes for all to authenticated
  using (public.is_member()) with check (public.is_member());

-- ── ③ 私有桶收口：路径第一段必须是自己的 uid ──────────
drop policy if exists "files_auth_all" on storage.objects;
drop policy if exists files_read       on storage.objects;
drop policy if exists files_write      on storage.objects;
drop policy if exists files_delete     on storage.objects;

create policy files_read on storage.objects for select to authenticated
  using (bucket_id = 'files' and public.is_member());
create policy files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and public.is_member()
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'files' and public.is_member()
         and (storage.foldername(name))[1] = auth.uid()::text);

-- ── ④ 撤回的 2 分钟限制写进数据库 ────────────────────
create or replace function public.guard_recall() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.body is distinct from old.body
     and coalesce(new.body, '') like '%recalled%' then
    if old.created_at < now() - interval '2 minutes' then
      raise exception '超过 2 分钟，撤不回了' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_recall on public.messages;
create trigger trg_guard_recall before update on public.messages
  for each row execute function public.guard_recall();

commit;

-- ── 验收（在 Studio 里逐条跑，确认结果）──────────────
-- 1) 白名单里应该正好两个账号：
--    select user_id, note from public.members;
-- 2) 不应再有任何 using (true) 的宽松策略：
--    select tablename, policyname, cmd, qual from pg_policies
--     where schemaname = 'public' order by tablename;
-- 3) 关注册（应返回 422 signup_disabled）：
--    curl -s -X POST "$SUPABASE_URL/auth/v1/signup" \
--      -H "apikey: $PUBLISHABLE" -H "Content-Type: application/json" \
--      -d '{"email":"probe@example.com","password":"Probe12345!"}'
