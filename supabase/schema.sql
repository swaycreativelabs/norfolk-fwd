-- Norfolk FWD directory: database schema for Supabase.
-- Run once in the Supabase SQL editor (Project → SQL Editor → New query → paste → Run).
-- Safe to re-run: it drops and recreates the view, policies and helper functions.

-- 1. Key-holder profiles. One row per key-holder, keyed to their sign-in account.
--    Their email lives only in Supabase Auth (auth.users), never in this table.
create table if not exists public.keyholders (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text not null,
  hide_name     boolean not null default false,
  line          text,                          -- "What you do, in a line"
  into_text     text,                          -- "Hello, I'm into…" (the name tag)
  been          text[] not null default '{}',  -- Been there as (optional)
  langs         text[] not null default '{}',  -- Languages you can help in
  skills        text[] not null default '{}',  -- What you know
  industries    text[] not null default '{}',  -- Where you've done it
  mazes         text[] not null default '{}',  -- Mazes you've run (matched on first)
  show_up       text[] not null default '{}',  -- How you'll show up
  care          text[] not null default '{}',  -- What you care about
  care_own      text[] not null default '{}',  -- Up to three of their own
  made_happen   jsonb  not null default '[]',  -- [{"year":"2012","what":"…","role":"…"}]
  doors         int    not null default 1 check (doors between 1 and 4),
  nudge         boolean not null default true,
  away_from     date,
  away_to       date,
  away_yearly   boolean not null default false,
  status        text   not null default 'pending' check (status in ('pending','approved','declined','paused')),
  reviewed_by   uuid references auth.users(id),
  reviewed_at   timestamptz,
  review_note   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint care_own_max3 check (cardinality(care_own) <= 3)
);

-- 2. Knocks. Written only by the send-knock function (service role), never from the browser.
create table if not exists public.knocks (
  id             uuid primary key default gen_random_uuid(),
  keyholder_id   uuid not null references public.keyholders(id) on delete cascade,
  creator_name   text not null,
  creator_email  text not null,
  building       text not null,   -- What are you building?
  stuck          text not null,   -- Where are you stuck?
  ask            text not null,   -- What would help most?
  need_by        text,            -- When do you need it by?
  matched_on     text[] not null default '{}',
  status         text not null default 'sent' check (status in ('sent','replied','passed','declined')),
  action_token   uuid not null default gen_random_uuid(),  -- secret in the email's buttons
  created_at     timestamptz not null default now(),
  acted_at       timestamptz
);
create index if not exists knocks_keyholder_idx on public.knocks (keyholder_id, created_at);
create index if not exists knocks_creator_idx   on public.knocks (lower(creator_email), created_at);

-- 3. Keep updated_at current.
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists keyholders_touch on public.keyholders;
create trigger keyholders_touch before update on public.keyholders
  for each row execute function public.touch_updated_at();

-- 4. The council: four or five people a year who approve new key-holders.
--    Rotate it by adding next year's members and setting last year's to active = false.
create table if not exists public.council (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null,
  term_year  int  not null default extract(year from now())::int,
  active     boolean not null default true,
  added_at   timestamptz not null default now()
);
alter table public.council enable row level security;
drop policy if exists "council: see own membership" on public.council;
create policy "council: see own membership" on public.council for select to authenticated using (user_id = auth.uid());

create or replace function public.is_council() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.council where user_id = auth.uid() and active)
$$;

-- 5a. Site settings. auto_approve = 'on' makes new profiles go live without council review.
--     Turn review back on:  update public.settings set value = 'off' where key = 'auto_approve';
create table if not exists public.settings (key text primary key, value text not null);
alter table public.settings enable row level security;   -- no policies: not readable from the browser
insert into public.settings values ('auto_approve', 'on') on conflict (key) do nothing;
create or replace function public.auto_approve_on() returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce((select value = 'on' from public.settings where key = 'auto_approve'), false) $$;
revoke all on function public.auto_approve_on() from public, anon;
grant execute on function public.auto_approve_on() to authenticated, service_role;

-- 5. A key-holder can't approve themselves: status only changes through review_keyholder() or the dashboard
--    (or automatically, while auto_approve is on).
create or replace function public.guard_status() returns trigger language plpgsql as $$
begin
  if auth.role() = 'authenticated' and coalesce(current_setting('fwd.reviewing', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      new.reviewed_by := null; new.reviewed_at := null;
      if public.auto_approve_on() then new.status := 'approved'; new.review_note := 'auto-approved';
      else new.status := 'pending'; new.review_note := null; end if;
    elsif new.status is distinct from old.status then new.status := old.status;
    end if;
    if tg_op = 'UPDATE' then
      new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at; new.review_note := old.review_note;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists keyholders_guard on public.keyholders;
create trigger keyholders_guard before insert or update on public.keyholders
  for each row execute function public.guard_status();

-- 6. Row-level security: nobody reads the raw tables from the browser except their own row.
alter table public.keyholders enable row level security;
alter table public.knocks     enable row level security;

drop policy if exists "own row: read"   on public.keyholders;
drop policy if exists "own row: insert" on public.keyholders;
drop policy if exists "own row: update" on public.keyholders;
create policy "own row: read"   on public.keyholders for select to authenticated using (id = auth.uid());
create policy "own row: insert" on public.keyholders for insert to authenticated with check (id = auth.uid());
create policy "own row: update" on public.keyholders for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- knocks: no policies at all = no browser access. Functions use the service role.

-- 7. What the public directory can see: approved profiles only, no email, name masked.
drop view if exists public.public_profiles;
create view public.public_profiles with (security_invoker = false) as
select
  k.id,
  case when k.hide_name then 'A key-holder'
       else split_part(trim(k.full_name),' ',1) ||
            case when position(' ' in trim(k.full_name)) > 0
                 then ' ' || left(regexp_replace(trim(k.full_name), '^.* ', ''), 1) || '.'
                 else '' end
  end as display_name,
  k.hide_name, k.line, k.into_text, k.been, k.langs, k.skills, k.industries, k.mazes,
  k.show_up, k.care, k.care_own, k.made_happen, k.doors,
  (select count(*) from public.knocks n
     where n.keyholder_id = k.id and n.status in ('sent','replied')
       and n.created_at >= date_trunc('month', now()))::int as doors_used,
  (k.away_from is not null and k.away_to is not null and current_date between k.away_from and k.away_to) as away
from public.keyholders k
where k.status = 'approved';
grant select on public.public_profiles to anon, authenticated;

-- 8. Council tools. Both refuse anyone who isn't an active council member.
--    The pending list includes the applicant's email so the council can check who they are.
create or replace function public.council_queue()
returns table (id uuid, full_name text, email text, line text, into_text text, skills text[], industries text[],
               mazes text[], made_happen jsonb, status text, created_at timestamptz, reviewed_at timestamptz, reviewer text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_council() then raise exception 'Council members only'; end if;
  return query
    select k.id, k.full_name, u.email::text, k.line, k.into_text, k.skills, k.industries, k.mazes, k.made_happen,
           k.status, k.created_at, k.reviewed_at, c.name
    from public.keyholders k
    join auth.users u on u.id = k.id
    left join public.council c on c.user_id = k.reviewed_by
    order by (k.status = 'pending') desc, k.created_at desc;
end $$;

create or replace function public.review_keyholder(target uuid, decision text, note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_council() then raise exception 'Council members only'; end if;
  if decision not in ('approved','declined','pending') then raise exception 'Unknown decision'; end if;
  perform set_config('fwd.reviewing', 'on', true);
  update public.keyholders
     set status = decision, reviewed_by = auth.uid(), reviewed_at = now(), review_note = note
   where id = target;
end $$;

revoke all on function public.council_queue() from public, anon;
revoke all on function public.review_keyholder(uuid, text, text) from public, anon;
grant execute on function public.council_queue() to authenticated;
grant execute on function public.review_keyholder(uuid, text, text) to authenticated;
grant execute on function public.is_council() to authenticated;

-- To add a council member: they sign in once at norfolkfwd.com/join, then run
--   insert into public.council (user_id, name, term_year)
--   select id, 'Their Name', 2027 from auth.users where email = 'them@example.com';

-- 9. Mailing list: people who said "okay to send me occasional updates". Kept apart from profiles,
--    so it can be exported to a newsletter tool later. No browser access; written by functions only.
create table if not exists public.mailing_list (
  email            text primary key,               -- stored lowercase
  name             text,
  role             text not null default 'other' check (role in ('keyholder','gate-crasher','other')),
  source           text,                            -- 'join', 'knock'
  opted_in_at      timestamptz not null default now(),
  unsubscribed_at  timestamptz
);
alter table public.mailing_list enable row level security;

create or replace function public.set_updates_opt_in(ok boolean, display_name text default null)
returns void language plpgsql security definer set search_path = public as $$
declare e text;
begin
  select lower(email) into e from auth.users where id = auth.uid();
  if e is null then raise exception 'Sign in first'; end if;
  if ok then
    insert into public.mailing_list (email, name, role, source) values (e, display_name, 'keyholder', 'join')
    on conflict (email) do update set unsubscribed_at = null, role = 'keyholder',
      name = coalesce(excluded.name, public.mailing_list.name);
  else
    update public.mailing_list set unsubscribed_at = now() where email = e and unsubscribed_at is null;
  end if;
end $$;

create or replace function public.my_updates_opt_in() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mailing_list m join auth.users u on lower(u.email) = m.email
                 where u.id = auth.uid() and m.unsubscribed_at is null)
$$;
revoke all on function public.set_updates_opt_in(boolean, text) from public, anon;
revoke all on function public.my_updates_opt_in() from public, anon;
grant execute on function public.set_updates_opt_in(boolean, text) to authenticated;
grant execute on function public.my_updates_opt_in() to authenticated;

-- 10. Footer sign-up: anyone can add their email (role 'other'); nobody can read the list from a browser.
drop policy if exists "footer: anyone can join" on public.mailing_list;
create policy "footer: anyone can join" on public.mailing_list for insert to anon, authenticated
  with check (role = 'other' and source = 'footer' and unsubscribed_at is null
              and email = lower(email) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' and length(email) <= 160);
grant insert (email, name, role, source) on public.mailing_list to anon, authenticated;

-- 11. Explicit table access (this project doesn't grant new tables to the API automatically).
--     Row-level security above still decides which rows each role can touch.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update on public.keyholders to authenticated;
grant all on public.keyholders, public.knocks, public.council, public.mailing_list, public.settings to service_role;
grant select on public.public_profiles to service_role;

-- 12. Practice knocks and 5-day nudges.
alter table public.keyholders add column if not exists last_practice_at timestamptz;  -- rate-limits practice knocks
alter table public.knocks     add column if not exists nudged_at timestamptz;         -- one reminder per knock
-- The daily nudge schedule lives in supabase/schedule.sql (needs pg_cron and pg_net).
