-- 테니스타운 페어 연결 SQL 1/2: 구조, 이전, 임시 반영 트리거, 공개 함수 수정
-- 명세: docs/tennistown-spec.md 7장. 여러 번 실행해도 안전하다(전환 SQL을 실행한 뒤에는 다시 실행하지 않는다).
-- 순서: 이 SQL → 새 화면 배포 → 2026-12-17_tennistown_pairs_cutover.sql → 파트너 연결 → (별도) 옛 테이블 삭제.
-- 옛 테이블 ladder_tt_results는 지우지 않는다. 옛 화면이 쓰는 동안 임시 트리거가 새 테이블에 반영한다.
begin;
set local lock_timeout = '5s';

-- 1. 대회 출전 1건. 칸의 의미와 제약은 ladder_tt_results와 같고, 선수 관련 칸은 뺐다.
create table if not exists public.ladder_tt_entries (
  id uuid primary key default gen_random_uuid(),
  final_date date not null,
  title text not null default '',
  source text not null,
  tier text,
  career_limit_months integer,
  is_pair_sum boolean not null default false,
  result text not null,
  draw_size integer not null,
  main_draw_size integer,
  event_type text not null,
  outside_partner text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ladder_tt_entries_title_check check (char_length(title) <= 100),
  constraint ladder_tt_entries_note_check check (char_length(note) <= 200),
  constraint ladder_tt_entries_outside_partner_check
    check (char_length(outside_partner) <= 50 and (outside_partner = '' or event_type in ('md', 'xd', 'wd'))),
  constraint ladder_tt_entries_source_check check (source in ('tennistown', 'national', 'other')),
  constraint ladder_tt_entries_tier_check
    check (tier in ('white', 'iron', 'bronze', 'silver', 'gold', 'platinum_plus')),
  constraint ladder_tt_entries_result_check
    check (result in ('W', 'RU', 'SF', 'QF', 'R16', 'R32', 'R64', 'R128')),
  constraint ladder_tt_entries_event_type_check check (event_type in ('md', 'xd', 'wd', 'singles', 'team')),
  constraint ladder_tt_entries_career_check check (career_limit_months >= 1),
  constraint ladder_tt_entries_draw_check check (draw_size >= 1),
  constraint ladder_tt_entries_main_draw_check
    check (main_draw_size is null or (main_draw_size >= 1 and source = 'national')),
  constraint ladder_tt_entries_tier_only_check
    check (tier is null or (career_limit_months is null and not is_pair_sum)),
  constraint ladder_tt_entries_pair_sum_check check (not is_pair_sum or career_limit_months is not null)
);

create index if not exists ladder_tt_entries_date_idx on public.ladder_tt_entries (final_date desc);

-- 2. 출전 선수. 첫 출전 입상(first_tt_entry)은 사람마다 따로 가지며 선수당 1건이다.
create table if not exists public.ladder_tt_entry_players (
  entry_id uuid not null references public.ladder_tt_entries (id) on delete cascade,
  player_id uuid not null references public.ladder_players (id) on delete cascade,
  first_tt_entry boolean not null default false,
  primary key (entry_id, player_id)
);

create index if not exists ladder_tt_entry_players_player_idx on public.ladder_tt_entry_players (player_id);
create unique index if not exists ladder_tt_entry_players_first_entry_key
  on public.ladder_tt_entry_players (player_id) where first_tt_entry;

-- updated_at 갱신과 created_at 보존은 캔볼 구매의 기존 함수를 함께 쓴다.
drop trigger if exists ladder_tt_entries_touch on public.ladder_tt_entries;
create trigger ladder_tt_entries_touch before update on public.ladder_tt_entries
  for each row execute function public.ladder_ball_purchases_touch();

-- 3. 두 테이블에 걸친 규칙 검사. 한 번에 여러 줄을 바꿔도 되도록 문장이 끝난 뒤(커밋 때) 검사한다.
--    복식(md·xd·wd)은 선수 2명, 단식·단체전은 1명까지. 클럽 밖 파트너가 있으면 1명.
--    첫 출전 입상은 테니스타운 대회에만 켤 수 있다.
create or replace function public.ladder_tt_check_entry()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_entry public.ladder_tt_entries%rowtype;
  v_count integer;
  v_max integer;
begin
  if tg_table_name = 'ladder_tt_entries' then v_id := new.id; else v_id := new.entry_id; end if;
  select * into v_entry from public.ladder_tt_entries where id = v_id;
  if not found then return null; end if;
  select count(*) into v_count from public.ladder_tt_entry_players where entry_id = v_id;
  v_max := case when v_entry.event_type in ('md', 'xd', 'wd') then 2 else 1 end;
  if v_count > v_max then
    raise exception '이 대회 방식은 선수를 %명까지만 연결할 수 있습니다.', v_max using errcode = '23514';
  end if;
  if v_entry.outside_partner <> '' and v_count > 1 then
    raise exception '클럽 밖 파트너가 있으면 연결 선수는 1명이어야 합니다.' using errcode = '23514';
  end if;
  if v_entry.source <> 'tennistown'
     and exists (select 1 from public.ladder_tt_entry_players where entry_id = v_id and first_tt_entry) then
    raise exception '첫 출전 입상은 테니스타운 대회에만 표시할 수 있습니다.' using errcode = '23514';
  end if;
  return null;
end;
$function$;

drop trigger if exists ladder_tt_entry_players_check on public.ladder_tt_entry_players;
create constraint trigger ladder_tt_entry_players_check
  after insert or update on public.ladder_tt_entry_players
  deferrable initially deferred for each row execute function public.ladder_tt_check_entry();

drop trigger if exists ladder_tt_entries_check on public.ladder_tt_entries;
create constraint trigger ladder_tt_entries_check
  after update of event_type, source, outside_partner on public.ladder_tt_entries
  deferrable initially deferred for each row execute function public.ladder_tt_check_entry();

-- 4. 마지막 선수가 빠지면(선수 삭제 포함) 출전도 지운다. 선수 연결이 바뀌면 출전의 updated_at을 갱신한다.
create or replace function public.ladder_tt_cleanup_entry()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  delete from public.ladder_tt_entries e
  where e.id = old.entry_id
    and not exists (select 1 from public.ladder_tt_entry_players p where p.entry_id = e.id);
  return null;
end;
$function$;

drop trigger if exists ladder_tt_entry_players_cleanup on public.ladder_tt_entry_players;
create trigger ladder_tt_entry_players_cleanup after delete on public.ladder_tt_entry_players
  for each row execute function public.ladder_tt_cleanup_entry();

create or replace function public.ladder_tt_touch_entry()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
begin
  if tg_op = 'DELETE' then v_id := old.entry_id; else v_id := new.entry_id; end if;
  update public.ladder_tt_entries set updated_at = now() where id = v_id;
  return null;
end;
$function$;

drop trigger if exists ladder_tt_entry_players_touch on public.ladder_tt_entry_players;
create trigger ladder_tt_entry_players_touch after insert or update or delete on public.ladder_tt_entry_players
  for each row execute function public.ladder_tt_touch_entry();

revoke all on function public.ladder_tt_check_entry() from public, anon, authenticated;
revoke all on function public.ladder_tt_cleanup_entry() from public, anon, authenticated;
revoke all on function public.ladder_tt_touch_entry() from public, anon, authenticated;

-- 5. 권한: 두 테이블 모두 운영진만 읽고 쓴다.
alter table public.ladder_tt_entries enable row level security;
alter table public.ladder_tt_entry_players enable row level security;
revoke all on public.ladder_tt_entries from public, anon, authenticated;
revoke all on public.ladder_tt_entry_players from public, anon, authenticated;
grant select, insert, update, delete on public.ladder_tt_entries to authenticated;
grant select, insert, update, delete on public.ladder_tt_entry_players to authenticated;

drop policy if exists ladder_admin on public.ladder_tt_entries;
create policy ladder_admin on public.ladder_tt_entries for all to authenticated
  using ((select ladder_private.is_admin()))
  with check ((select ladder_private.is_admin()));
drop policy if exists ladder_admin on public.ladder_tt_entry_players;
create policy ladder_admin on public.ladder_tt_entry_players for all to authenticated
  using ((select ladder_private.is_admin()))
  with check ((select ladder_private.is_admin()));

-- 6. 출전과 선수 연결을 한 번에 저장하는 운영진 전용 함수(만들기·수정).
--    p_entry_id가 null이면 새로 만들고, 아니면 p_expected_updated_at(읽었을 때의 updated_at)과 같을 때만 고친다.
--    p_players는 [{"player_id": "...", "first_tt_entry": true|false}] 1~2개. first_tt_entry를 빼면 기존 값을 그대로 둔다.
--    목록에 없는 기존 연결 선수는 빠진다. 삭제는 출전 한 줄을 updated_at 조건으로 지우면 된다(연결 선수는 함께 지워진다).
create or replace function public.ladder_tt_save_entry(
  p_entry_id uuid, p_expected_updated_at timestamptz, p_entry jsonb, p_players jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_rec public.ladder_tt_entries;
  v_id uuid;
  v_ids uuid[];
  v_updated timestamptz;
begin
  if not (select ladder_private.is_admin()) then
    raise exception '운영진만 저장할 수 있습니다.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_players) is distinct from 'array' or jsonb_array_length(p_players) not between 1 and 2 then
    raise exception '연결할 선수는 1~2명이어야 합니다.' using errcode = '22023';
  end if;
  select array_agg((x ->> 'player_id')::uuid) into v_ids from jsonb_array_elements(p_players) x;
  if (select count(distinct i) from unnest(v_ids) i) <> cardinality(v_ids) then
    raise exception '같은 선수를 두 번 연결할 수 없습니다.' using errcode = '22023';
  end if;
  -- 새로 연결하는 선수는 보관되지 않은 클럽원이어야 한다. 이미 이 출전에 연결된 선수는 그대로 둘 수 있다.
  if exists (
    select 1 from unnest(v_ids) as i(id)
    left join public.ladder_players p on p.id = i.id
    where (p.id is null or p.kind <> 'member' or p.archived)
      and not exists (select 1 from public.ladder_tt_entry_players ep where ep.entry_id = p_entry_id and ep.player_id = i.id)
  ) then
    raise exception '클럽원만 연결할 수 있습니다(게스트와 보관된 선수는 제외).' using errcode = '22023';
  end if;

  v_rec := jsonb_populate_record(null::public.ladder_tt_entries, p_entry);
  if p_entry_id is null then
    insert into public.ladder_tt_entries (final_date, title, source, tier, career_limit_months, is_pair_sum,
      result, draw_size, main_draw_size, event_type, outside_partner, note)
    values (v_rec.final_date, coalesce(v_rec.title, ''), v_rec.source, v_rec.tier, v_rec.career_limit_months,
      coalesce(v_rec.is_pair_sum, false), v_rec.result, v_rec.draw_size, v_rec.main_draw_size, v_rec.event_type,
      coalesce(v_rec.outside_partner, ''), coalesce(v_rec.note, ''))
    returning id into v_id;
  else
    if p_expected_updated_at is null then
      raise exception '수정하려면 읽었을 때의 updated_at이 필요합니다.' using errcode = '22023';
    end if;
    update public.ladder_tt_entries set
      final_date = v_rec.final_date, title = coalesce(v_rec.title, ''), source = v_rec.source, tier = v_rec.tier,
      career_limit_months = v_rec.career_limit_months, is_pair_sum = coalesce(v_rec.is_pair_sum, false),
      result = v_rec.result, draw_size = v_rec.draw_size, main_draw_size = v_rec.main_draw_size,
      event_type = v_rec.event_type, outside_partner = coalesce(v_rec.outside_partner, ''), note = coalesce(v_rec.note, '')
    where id = p_entry_id and updated_at = p_expected_updated_at
    returning id into v_id;
    if v_id is null then
      raise exception '기록이 변경되었습니다. 새로고침하고 다시 시도하세요.' using errcode = '40001';
    end if;
  end if;

  -- 선수 연결: 추가 → 첫 출전 표시 갱신 → 빠진 선수 제거 순서라 연결 선수가 0명이 되는 순간이 없다.
  insert into public.ladder_tt_entry_players (entry_id, player_id, first_tt_entry)
  select v_id, (x ->> 'player_id')::uuid, coalesce((x ->> 'first_tt_entry')::boolean, false)
  from jsonb_array_elements(p_players) x
  on conflict (entry_id, player_id) do nothing;

  update public.ladder_tt_entry_players ep set first_tt_entry = (x ->> 'first_tt_entry')::boolean
  from jsonb_array_elements(p_players) x
  where ep.entry_id = v_id and ep.player_id = (x ->> 'player_id')::uuid and x ->> 'first_tt_entry' is not null;

  delete from public.ladder_tt_entry_players where entry_id = v_id and player_id <> all (v_ids);

  set constraints all immediate;
  select updated_at into v_updated from public.ladder_tt_entries where id = v_id;
  return jsonb_build_object('id', v_id, 'updated_at', v_updated);
end;
$function$;

revoke all on function public.ladder_tt_save_entry(uuid, timestamptz, jsonb, jsonb) from public, anon;
grant execute on function public.ladder_tt_save_entry(uuid, timestamptz, jsonb, jsonb) to authenticated;

-- 7. 옛 테이블에서 이전. 출전 id는 옛 기록 id를 그대로 쓴다. 이미 옮긴 것은 건드리지 않는다.
insert into public.ladder_tt_entries (id, final_date, title, source, tier, career_limit_months, is_pair_sum,
  result, draw_size, main_draw_size, event_type, note, created_at, updated_at)
select id, final_date, title, source, tier, career_limit_months, is_pair_sum,
  result, draw_size, main_draw_size, event_type, note, created_at, updated_at
from public.ladder_tt_results
on conflict (id) do nothing;

insert into public.ladder_tt_entry_players (entry_id, player_id, first_tt_entry)
select id, player_id, first_tt_entry from public.ladder_tt_results
on conflict (entry_id, player_id) do nothing;

-- 8. 임시 반영 트리거: 새 화면이 배포되기 전까지 옛 화면이 ladder_tt_results에 하는 입력·수정·삭제를
--    새 테이블에 반영한다. 전환 SQL이 지운다(전환 SQL을 실행한 뒤에는 다시 만들지 않는다).
create or replace function public.ladder_tt_results_mirror()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if tg_op = 'DELETE' then
    delete from public.ladder_tt_entry_players where entry_id = old.id and player_id = old.player_id;
    return old;
  end if;
  insert into public.ladder_tt_entries (id, final_date, title, source, tier, career_limit_months, is_pair_sum,
    result, draw_size, main_draw_size, event_type, note, created_at, updated_at)
  values (new.id, new.final_date, new.title, new.source, new.tier, new.career_limit_months, new.is_pair_sum,
    new.result, new.draw_size, new.main_draw_size, new.event_type, new.note, new.created_at, new.updated_at)
  on conflict (id) do update set final_date = excluded.final_date, title = excluded.title, source = excluded.source,
    tier = excluded.tier, career_limit_months = excluded.career_limit_months, is_pair_sum = excluded.is_pair_sum,
    result = excluded.result, draw_size = excluded.draw_size, main_draw_size = excluded.main_draw_size,
    event_type = excluded.event_type, note = excluded.note;
  insert into public.ladder_tt_entry_players (entry_id, player_id, first_tt_entry)
  values (new.id, new.player_id, new.first_tt_entry)
  on conflict (entry_id, player_id) do update set first_tt_entry = excluded.first_tt_entry;
  return new;
end;
$function$;

revoke all on function public.ladder_tt_results_mirror() from public, anon, authenticated;

do $do$
begin
  if coalesce(obj_description('public.ladder_tt_entries'::regclass, 'pg_class'), '') not like 'cutover%' then
    drop trigger if exists ladder_tt_results_mirror on public.ladder_tt_results;
    create trigger ladder_tt_results_mirror after insert or update or delete on public.ladder_tt_results
      for each row execute function public.ladder_tt_results_mirror();
  else
    raise notice '전환이 끝난 상태라 임시 반영 트리거를 만들지 않았습니다.';
  end if;
end
$do$;

-- 9. 회원 화면용 공개 함수. 지금 모양(players, 선수별 results)을 그대로 두고 각 기록에 entry_id와 partner만 더한다.
--    id는 출전 id다. partner는 클럽원이면 {player_id, nickname}, 클럽 밖이면 {name}, 없으면 null.
--    보관된 선수와 게스트는 파트너로도 보여주지 않는다. 메모(note)는 돌려주지 않는다.
create or replace function public.ladder_public_tennistown()
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  with members as (
    select id, nickname, tt_started_on, tt_not_joined
    from public.ladder_players where kind = 'member' and not archived
  ),
  rows as (
    select e.*, ep.player_id, ep.first_tt_entry
    from public.ladder_tt_entries e
    join public.ladder_tt_entry_players ep on ep.entry_id = e.id
    join members m on m.id = ep.player_id
  )
  select jsonb_build_object(
    'players', coalesce((select jsonb_agg(to_jsonb(m) order by m.nickname, m.id) from members m), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'entry_id', r.id, 'player_id', r.player_id, 'final_date', r.final_date, 'title', r.title,
        'source', r.source, 'tier', r.tier, 'career_limit_months', r.career_limit_months,
        'is_pair_sum', r.is_pair_sum, 'result', r.result, 'draw_size', r.draw_size,
        'main_draw_size', r.main_draw_size, 'event_type', r.event_type, 'first_tt_entry', r.first_tt_entry,
        'partner', case
          when r.outside_partner <> '' then jsonb_build_object('name', r.outside_partner)
          else (select jsonb_build_object('player_id', pm.id, 'nickname', pm.nickname)
                from public.ladder_tt_entry_players ep2
                join members pm on pm.id = ep2.player_id
                where ep2.entry_id = r.id and ep2.player_id <> r.player_id
                limit 1)
        end
      ) order by r.final_date desc, r.id, r.player_id)
      from rows r), '[]'::jsonb)
  );
$function$;

revoke all on function public.ladder_public_tennistown() from public;
grant execute on function public.ladder_public_tennistown() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
