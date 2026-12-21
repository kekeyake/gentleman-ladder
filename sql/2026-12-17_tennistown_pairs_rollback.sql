-- !!! 2026-12-21 옛 테이블 ladder_tt_results 삭제로 사용 불가. 실행하지 말 것. !!!
-- (옛 테이블이 있다는 전제로 쓰인 SQL이다. 지금 실행하면 새 테이블 ladder_tt_entries·ladder_tt_entry_players의 데이터가 모두 지워지고,
--  공개 함수가 이미 없는 옛 테이블을 읽도록 바뀌어 회원 화면의 대회 정보가 깨진다. 기록용으로만 보관한다.)

-- 테니스타운 페어 연결 되돌리기. 필요할 때만 실행한다(실행하지 않은 상태로 보관).
-- 새 테이블(ladder_tt_entries, ladder_tt_entry_players)과 관련 함수·트리거를 지우고,
-- 공개 함수를 2026-12-16_tennistown.sql 버전으로 되돌린다. 옛 테이블 ladder_tt_results는 건드리지 않고
-- 쓰기 권한만 다시 준다(전환 SQL을 실행했다면 거둬졌던 권한).
--
-- 주의: 새 화면에서 입력·수정한 내용과 파트너 연결은 새 테이블에만 있으므로 이 SQL로 사라진다.
--       새 화면을 쓰기 시작한 뒤에 되돌리면 옛 테이블은 그 이후의 변경을 모른다.
--       되돌린 뒤에는 옛 화면(이전 배포)으로 돌아가야 한다. 여러 번 실행해도 안전하다.
begin;
set local lock_timeout = '5s';

-- 1. 공개 함수를 2026-12-16 버전으로(옛 테이블에서 읽는다). 새 테이블을 지우기 전에 먼저 바꾼다.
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

-- 2. 임시 반영 트리거와 저장 함수
drop trigger if exists ladder_tt_results_mirror on public.ladder_tt_results;
drop function if exists public.ladder_tt_results_mirror();
drop function if exists public.ladder_tt_save_entry(uuid, timestamptz, jsonb, jsonb);

-- 3. 새 테이블(여기에 붙은 트리거와 정책도 함께 지워진다)과 트리거 함수
drop table if exists public.ladder_tt_entry_players;
drop table if exists public.ladder_tt_entries;
drop function if exists public.ladder_tt_check_entry();
drop function if exists public.ladder_tt_cleanup_entry();
drop function if exists public.ladder_tt_touch_entry();

-- 4. 옛 테이블 쓰기 권한 복구(2026-12-16 상태: 운영진 정책이 있는 authenticated에 전부 허용)
grant select, insert, update, delete on public.ladder_tt_results to authenticated;

notify pgrst, 'reload schema';
commit;
