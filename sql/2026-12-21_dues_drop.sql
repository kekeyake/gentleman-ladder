-- 회비 기능 제거: 회비 테이블 2개를 지운다(회비 내역은 카카오 모임통장에서 확인).
-- 코트 예약 테이블(ladder_court_accounts, ladder_court_bookings)은 건드리지 않는다.
-- 2026-12-21 운영 DB에서 실행 완료(기록용). 실행 전에는 지울 데이터를 확인한다:
--   select count(*) from public.ladder_dues_members;
--   select count(*) from public.ladder_dues_payments;
-- ladder_dues_payments가 ladder_players를 참조하므로 입금 테이블을 먼저 지운다. 여러 번 실행해도 안전하다.
begin;
set local lock_timeout = '5s';

drop table if exists public.ladder_dues_payments;
drop table if exists public.ladder_dues_members;

commit;

-- 확인(실행 뒤): 0이어야 한다.
-- select count(*) from information_schema.tables
--   where table_schema = 'public' and table_name in ('ladder_dues_members', 'ladder_dues_payments');
