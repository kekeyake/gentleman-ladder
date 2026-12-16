-- 테니스타운 출전 자격: 선수 칸 2개, 입상 기록 테이블, 공개 함수
-- 명세: docs/tennistown-spec.md 3장. 여러 번 실행해도 안전하다.
begin;
set local lock_timeout = '5s';

-- 1. 선수 칸
alter table public.ladder_players
  add column if not exists tt_started_on date,
  add column if not exists tt_not_joined boolean not null default false;

-- 2. 입상 기록
create table if not exists public.ladder_tt_results (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.ladder_players (id) on delete cascade,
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
  first_tt_entry boolean not null default false,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ladder_tt_results_title_check check (char_length(title) <= 100),
  constraint ladder_tt_results_note_check check (char_length(note) <= 200),
  constraint ladder_tt_results_source_check check (source in ('tennistown', 'national', 'other')),
  constraint ladder_tt_results_tier_check
    check (tier in ('white', 'iron', 'bronze', 'silver', 'gold', 'platinum_plus')),
  constraint ladder_tt_results_result_check
    check (result in ('W', 'RU', 'SF', 'QF', 'R16', 'R32', 'R64', 'R128')),
  constraint ladder_tt_results_event_type_check check (event_type in ('md', 'xd', 'wd', 'singles', 'team')),
  constraint ladder_tt_results_career_check check (career_limit_months >= 1),
  constraint ladder_tt_results_draw_check check (draw_size >= 1),
  constraint ladder_tt_results_main_draw_check
    check (main_draw_size is null or (main_draw_size >= 1 and source = 'national')),
  -- 티어 대회는 tier만, 합산 대회는 합산 개월을 반드시 적는다.
  constraint ladder_tt_results_tier_only_check
    check (tier is null or (career_limit_months is null and not is_pair_sum)),
  constraint ladder_tt_results_pair_sum_check check (not is_pair_sum or career_limit_months is not null),
  constraint ladder_tt_results_first_entry_check check (not first_tt_entry or source = 'tennistown')
);

create index if not exists ladder_tt_results_player_idx on public.ladder_tt_results (player_id);
-- 첫 출전 입상은 선수당 1건
create unique index if not exists ladder_tt_results_first_entry_key
  on public.ladder_tt_results (player_id) where first_tt_entry;

-- updated_at 갱신과 created_at 보존은 캔볼 구매의 기존 함수를 함께 쓴다.
drop trigger if exists ladder_tt_results_touch on public.ladder_tt_results;
create trigger ladder_tt_results_touch before update on public.ladder_tt_results
  for each row execute function public.ladder_ball_purchases_touch();

-- 3. 권한: 운영진만 읽고 쓴다.
alter table public.ladder_tt_results enable row level security;
revoke all on public.ladder_tt_results from public, anon, authenticated;
grant select, insert, update, delete on public.ladder_tt_results to authenticated;

drop policy if exists ladder_admin on public.ladder_tt_results;
create policy ladder_admin on public.ladder_tt_results for all to authenticated
  using ((select ladder_private.is_admin()))
  with check ((select ladder_private.is_admin()));

-- 4. 회원 화면용 공개 함수. 메모(note)는 돌려주지 않는다.
create or replace function public.ladder_public_tennistown()
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  with members as (
    select id, nickname, tt_started_on, tt_not_joined
    from public.ladder_players where kind = 'member' and not archived
  )
  select jsonb_build_object(
    'players', coalesce((select jsonb_agg(to_jsonb(m) order by m.nickname, m.id) from members m), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'player_id', r.player_id, 'final_date', r.final_date, 'title', r.title,
        'source', r.source, 'tier', r.tier, 'career_limit_months', r.career_limit_months,
        'is_pair_sum', r.is_pair_sum, 'result', r.result, 'draw_size', r.draw_size,
        'main_draw_size', r.main_draw_size, 'event_type', r.event_type, 'first_tt_entry', r.first_tt_entry
      ) order by r.final_date desc, r.id)
      from public.ladder_tt_results r join members m on m.id = r.player_id), '[]'::jsonb)
  );
$function$;

revoke all on function public.ladder_public_tennistown() from public;
grant execute on function public.ladder_public_tennistown() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
