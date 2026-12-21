-- 코트 예약 계정에 예약자 이름 칸 추가(운영진 전용 테이블). 여러 번 실행해도 안전하다.
-- 운영 DB에는 이미 적용·값 입력 완료(기록용). 실명은 이 파일에 쓰지 않는다.
begin;
set local lock_timeout = '5s';
alter table public.ladder_court_accounts
  add column if not exists holder_name text not null default '';
alter table public.ladder_court_accounts drop constraint if exists ladder_court_accounts_holder_check;
alter table public.ladder_court_accounts
  add constraint ladder_court_accounts_holder_check check (char_length(holder_name) <= 30);
commit;
