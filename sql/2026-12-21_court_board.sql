-- 코트 예약 판: 계정의 클럽 비용 여부(club_expense)와 월별 메모 테이블(운영진 전용).
-- 2026-12-21 운영 DB에 실행한 원문. 여러 번 실행해도 안전하다.
begin;
set local lock_timeout = '5s';

-- 1. 계정이 클럽 비용으로 처리되는지(false = 다른 클럽이 잡은 코트, 표시만 함)
alter table public.ladder_court_accounts
  add column if not exists club_expense boolean not null default true;

-- 2. 월별 메모(이용월 1일 기준, 달마다 하나)
create table if not exists public.ladder_court_month_notes (
  month date primary key,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ladder_court_month_notes_month_check check (extract(day from month) = 1),
  constraint ladder_court_month_notes_note_check check (char_length(note) <= 200)
);

drop trigger if exists ladder_court_month_notes_touch on public.ladder_court_month_notes;
create trigger ladder_court_month_notes_touch before update on public.ladder_court_month_notes
  for each row execute function public.ladder_ball_purchases_touch();

alter table public.ladder_court_month_notes enable row level security;
revoke all on public.ladder_court_month_notes from public, anon, authenticated;
grant select, insert, update, delete on public.ladder_court_month_notes to authenticated;
drop policy if exists ladder_admin on public.ladder_court_month_notes;
create policy ladder_admin on public.ladder_court_month_notes for all to authenticated
  using ((select ladder_private.is_admin())) with check ((select ladder_private.is_admin()));

commit;
