-- 옛 테이블 ladder_tt_results 삭제. 2026-12-21_tt_results_drop_preview.sql의 확인 1~4를 보고 이상이 없을 때만 실행한다.
-- 안전장치: 옛 행 중 새 테이블에 없거나 내용(결승일 제외)이 다른 것이 있으면 아무것도 지우지 않고 오류로 멈춘다.
-- cascade를 쓰지 않으므로 다른 객체가 이 테이블에 기대고 있으면 삭제가 거부된다.
-- 되돌리려면 2026-12-17_tennistown_pairs_rollback.sql이 아니라 백업이 필요하다(삭제 뒤에는 옛 데이터가 사라진다).
-- 새 테이블에 같은 내용이 있으므로 필요하면 ladder_tt_entries와 ladder_tt_entry_players에서 다시 만들 수 있다.
begin;
set local lock_timeout = '5s';

do $do$
declare
  v_old int; v_bad int;
begin
  if to_regclass('public.ladder_tt_results') is null then
    raise notice 'ladder_tt_results가 이미 없습니다. 할 일이 없습니다.';
    return;
  end if;
  select count(*) into v_old from public.ladder_tt_results;
  select count(*) into v_bad
  from public.ladder_tt_results r
  left join public.ladder_tt_entries e on e.id = r.id
  left join public.ladder_tt_entry_players p on p.entry_id = r.id and p.player_id = r.player_id
  where e.id is null or p.entry_id is null
     or (r.title, r.source, r.tier, r.career_limit_months, r.is_pair_sum, r.result, r.draw_size, r.main_draw_size, r.event_type, r.note, r.first_tt_entry)
        is distinct from
        (e.title, e.source, e.tier, e.career_limit_months, e.is_pair_sum, e.result, e.draw_size, e.main_draw_size, e.event_type, e.note, p.first_tt_entry);
  if v_bad > 0 then
    raise exception '삭제 중단: 옛 기록 % 건 중 % 건이 새 테이블에 없거나 내용이 다릅니다. 삭제하지 않았습니다.', v_old, v_bad;
  end if;
end
$do$;

drop table if exists public.ladder_tt_results;

notify pgrst, 'reload schema';
commit;

-- 실행 뒤 확인(별도 실행): 공개 함수가 정상인지. 오류 없이 players, results가 나오면 된다.
-- select jsonb_array_length(public.ladder_public_tennistown() -> 'results') as 성적_줄수;
