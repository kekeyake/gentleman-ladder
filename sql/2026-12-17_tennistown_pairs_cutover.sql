-- 테니스타운 페어 연결 SQL 2/2: 전환. 새 화면을 배포한 뒤에 실행한다.
-- 옛 테이블 ladder_tt_results에 쓰기 권한을 거두고 임시 반영 트리거를 지운다. 읽기는 남긴다.
-- 캐시에 남은 옛 화면이 옛 테이블에 쓰려 하면 조용히 어긋나지 않고 오류가 난다.
-- 옛 테이블은 지우지 않는다(확인 후 별도 SQL). 여러 번 실행해도 안전하다.
begin;
set local lock_timeout = '5s';

drop trigger if exists ladder_tt_results_mirror on public.ladder_tt_results;
drop function if exists public.ladder_tt_results_mirror();

revoke insert, update, delete on public.ladder_tt_results from authenticated;
revoke insert, update, delete on public.ladder_tt_results from anon;

-- 전환이 끝났다는 표시. 2026-12-17_tennistown_pairs.sql을 다시 실행해도 임시 트리거를 만들지 않게 한다.
comment on table public.ladder_tt_entries is 'cutover 2026-12-17: 옛 테이블 ladder_tt_results는 읽기 전용';

notify pgrst, 'reload schema';
commit;
