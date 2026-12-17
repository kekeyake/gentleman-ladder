-- 테니스타운 페어 연결: SQL 1 실행 직후 확인용. 읽기만 한다(저장 없음). 쿼리마다 따로 실행한다.
-- 새 화면을 배포하기 전, 파트너 연결 전 기준이다(이후에는 옛·새 건수가 달라질 수 있다).

-- [확인 1] 이전 결과 한눈에 보기. "결과" 열이 모두 OK이면 된다.
with
old_n as (select count(*)::int c from public.ladder_tt_results),
new_e as (select count(*)::int c from public.ladder_tt_entries),
new_p as (select count(*)::int c from public.ladder_tt_entry_players),
missing as (
  select count(*)::int c from public.ladder_tt_results r
  where not exists (select 1 from public.ladder_tt_entry_players p where p.entry_id = r.id and p.player_id = r.player_id)),
diff as (
  select count(*)::int c from public.ladder_tt_results r join public.ladder_tt_entries e on e.id = r.id
  where (r.final_date, r.title, r.source, r.tier, r.career_limit_months, r.is_pair_sum, r.result, r.draw_size, r.main_draw_size, r.event_type, r.note)
    is distinct from (e.final_date, e.title, e.source, e.tier, e.career_limit_months, e.is_pair_sum, e.result, e.draw_size, e.main_draw_size, e.event_type, e.note)),
first_n as (
  select (select count(*) from public.ladder_tt_results where first_tt_entry)::int a,
         (select count(*) from public.ladder_tt_entry_players where first_tt_entry)::int b),
pub as (select public.ladder_public_tennistown() j),
pub_expected as (
  select count(*)::int c from public.ladder_tt_results r
  join public.ladder_players pl on pl.id = r.player_id and pl.kind = 'member' and not pl.archived)
select * from (
  select 1 as no, '옛 기록 수 = 새 출전 수' as 항목, (select c from old_n)::text as 옛, (select c from new_e)::text as 새,
         case when (select c from old_n) = (select c from new_e) then 'OK' else '확인' end as 결과
  union all select 2, '옛 기록 수 = 새 출전 선수 수', (select c from old_n)::text, (select c from new_p)::text,
         case when (select c from old_n) = (select c from new_p) then 'OK' else '확인' end
  union all select 3, '새로 옮겨지지 않은 옛 기록(0이어야 함)', '0', (select c from missing)::text,
         case when (select c from missing) = 0 then 'OK' else '확인' end
  union all select 4, '값이 다른 기록(0이어야 함)', '0', (select c from diff)::text,
         case when (select c from diff) = 0 then 'OK' else '확인' end
  union all select 5, '첫 출전 입상 표시 수', (select a from first_n)::text, (select b from first_n)::text,
         case when (select a from first_n) = (select b from first_n) then 'OK' else '확인' end
  union all select 6, '공개 함수 결과 수(보관·게스트 제외)', (select c from pub_expected)::text,
         jsonb_array_length((select j from pub) -> 'results')::text,
         case when (select c from pub_expected) = jsonb_array_length((select j from pub) -> 'results') then 'OK' else '확인' end
  union all select 7, '공개 함수 최상위 키(players, results)', 'players,results',
         (select string_agg(k, ',' order by k) from jsonb_object_keys((select j from pub)) k),
         case when (select string_agg(k, ',' order by k) from jsonb_object_keys((select j from pub)) k) = 'players,results' then 'OK' else '확인' end
  union all select 8, '공개 함수에 note가 없음', '없음',
         case when (select j from pub) -> 'results' -> 0 ? 'note' then '있음' else '없음' end,
         case when (select j from pub) -> 'results' -> 0 ? 'note' then '확인' else 'OK' end
  union all select 9, '임시 반영 트리거', '1',
         (select count(*) from pg_trigger where tgname = 'ladder_tt_results_mirror' and not tgisinternal)::text,
         case when (select count(*) from pg_trigger where tgname = 'ladder_tt_results_mirror' and not tgisinternal) = 1 then 'OK' else '확인' end
) t order by no;

-- [확인 2] 선수별 기록 수(옛 → 새). 모든 줄의 "일치"가 true이면 된다.
select pl.nickname as 선수, coalesce(o.c, 0) as 옛, coalesce(n.c, 0) as 새, coalesce(o.c, 0) = coalesce(n.c, 0) as 일치
from public.ladder_players pl
left join (select player_id, count(*) c from public.ladder_tt_results group by 1) o on o.player_id = pl.id
left join (select player_id, count(*) c from public.ladder_tt_entry_players group by 1) n on n.player_id = pl.id
where o.c is not null or n.c is not null
order by pl.nickname;

-- [확인 3] 공개 함수 결과 모양. 기록 1건의 키 목록과 값을 본다(기존 키 + entry_id, partner. note 없음).
select jsonb_pretty((public.ladder_public_tennistown() -> 'results') -> 0) as 첫_기록,
       (select string_agg(k, ', ' order by k) from jsonb_object_keys((public.ladder_public_tennistown() -> 'results') -> 0) k) as 키_목록;

-- [선택 4] 임시 반영 트리거 시험. 옛 테이블에 검증용 기록을 넣고 고치고 지우며 새 테이블에 따라오는지 본다.
-- 주의: 이 블록은 임시 기록을 쓰지만 마지막에 일부러 오류를 내어 전부 취소한다(남는 데이터 없음).
-- 화면에 "검증 결과"로 시작하는 오류 메시지가 나오면 정상이다. 원하지 않으면 실행하지 않아도 된다.
do $do$
declare
  v_player uuid;
  v_id uuid;
  v_out text := '';
begin
  select id into v_player from public.ladder_players where kind = 'member' and not archived order by nickname limit 1;
  insert into public.ladder_tt_results (player_id, final_date, title, source, tier, result, draw_size, event_type)
  values (v_player, '2000-01-01', '검증용', 'tennistown', 'white', 'W', 20, 'md') returning id into v_id;
  v_out := v_out || E'\n입력 → 새 출전 ' || (select count(*) from public.ladder_tt_entries where id = v_id)
    || '건, 선수 ' || (select count(*) from public.ladder_tt_entry_players where entry_id = v_id) || '명 (기대 1, 1)';
  update public.ladder_tt_results set title = '검증용2', result = 'RU' where id = v_id;
  v_out := v_out || E'\n수정 → 새 출전에 반영 ' || (select count(*) from public.ladder_tt_entries where id = v_id and title = '검증용2' and result = 'RU') || '건 (기대 1)';
  delete from public.ladder_tt_results where id = v_id;
  v_out := v_out || E'\n삭제 → 새 출전 ' || (select count(*) from public.ladder_tt_entries where id = v_id) || '건 (기대 0)';
  raise exception '검증 결과(저장되지 않고 취소됨):%', v_out;
end
$do$;
