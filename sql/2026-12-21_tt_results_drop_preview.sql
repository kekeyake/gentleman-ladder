-- 옛 테이블 ladder_tt_results 삭제 전 확인용. 읽기만 한다(저장 없음). 쿼리마다 따로 실행한다.
-- 비교 기준: 출전 내용 칸(제목·종류·티어·구력·합산 여부·성적·드로수·본선 드로수·종목·메모)과 첫 출전 표시.
-- 결승일(final_date)은 새 화면에서 고친 값이 있을 수 있어 비교에서 빼고 "수정됨"으로 따로 보여 준다.
-- 파트너 연결(ladder_tt_entry_players 행이 늘어난 것)은 차이로 보지 않는다.

-- [확인 1] 삭제될 옛 기록 전체(영향받는 행). 14행이어야 한다.
select r.id, pl.nickname as 선수, r.final_date as 결승일, r.title as 제목, r.source as 종류, r.tier as 티어,
       r.career_limit_months as 구력, r.is_pair_sum as 합산, r.result as 성적, r.draw_size as 드로, r.event_type as 종목,
       r.first_tt_entry as 첫출전
from public.ladder_tt_results r
left join public.ladder_players pl on pl.id = r.player_id
order by r.final_date, pl.nickname;

-- [확인 2] 옛 14행과 새 테이블 비교. "상태"가 모두 '같음' 또는 '수정됨(결승일)'이어야 한다. '다름'·'없음'이 있으면 삭제하지 않는다.
select r.id, pl.nickname as 선수, r.title as 제목,
  case
    when e.id is null then '없음(새 출전 없음)'
    when p.entry_id is null then '없음(새 선수 연결 없음)'
    when (r.title, r.source, r.tier, r.career_limit_months, r.is_pair_sum, r.result, r.draw_size, r.main_draw_size, r.event_type, r.note, r.first_tt_entry)
         is distinct from
         (e.title, e.source, e.tier, e.career_limit_months, e.is_pair_sum, e.result, e.draw_size, e.main_draw_size, e.event_type, e.note, p.first_tt_entry)
      then '다름'
    when r.final_date is distinct from e.final_date then '수정됨(결승일)'
    else '같음'
  end as 상태,
  r.final_date as 옛_결승일, e.final_date as 새_결승일
from public.ladder_tt_results r
left join public.ladder_players pl on pl.id = r.player_id
left join public.ladder_tt_entries e on e.id = r.id
left join public.ladder_tt_entry_players p on p.entry_id = r.id and p.player_id = r.player_id
order by 상태 desc, r.final_date, pl.nickname;

-- [확인 3] 요약 한 줄. 옛 행 수, 새 출전 수(옛보다 많아도 새 화면에서 추가한 것이라 정상), 같음/수정됨/다름·없음 개수.
with cmp as (
  select case
    when e.id is null or p.entry_id is null then 'missing'
    when (r.title, r.source, r.tier, r.career_limit_months, r.is_pair_sum, r.result, r.draw_size, r.main_draw_size, r.event_type, r.note, r.first_tt_entry)
         is distinct from
         (e.title, e.source, e.tier, e.career_limit_months, e.is_pair_sum, e.result, e.draw_size, e.main_draw_size, e.event_type, e.note, p.first_tt_entry) then 'diff'
    when r.final_date is distinct from e.final_date then 'edited'
    else 'same' end as s
  from public.ladder_tt_results r
  left join public.ladder_tt_entries e on e.id = r.id
  left join public.ladder_tt_entry_players p on p.entry_id = r.id and p.player_id = r.player_id)
select (select count(*) from public.ladder_tt_results) as 옛_행,
       (select count(*) from public.ladder_tt_entries) as 새_출전,
       (select count(*) from public.ladder_tt_entry_players) as 새_선수연결,
       count(*) filter (where s = 'same') as 같음,
       count(*) filter (where s = 'edited') as 결승일_수정됨,
       count(*) filter (where s = 'diff') as 다름,
       count(*) filter (where s = 'missing') as 없음
from cmp;

-- [확인 4] 이 테이블에 기대는 것이 남았는지. 모두 0줄이어야 한다(옛 테이블 자체의 인덱스·제약·정책은 제외).
-- (a) 다른 객체의 의존(뷰·외래키 등)
select d.classid::regclass as 종류, d.objid, d.deptype
from pg_depend d
where d.refobjid = 'public.ladder_tt_results'::regclass and d.deptype = 'n'
  and d.objid <> 'public.ladder_tt_results'::regclass;
-- (b) 함수 본문에 이름이 남은 것(공개 함수가 옛 테이블을 읽고 있으면 삭제 뒤 오류가 난다)
select p.proname as 함수
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosrc ilike '%ladder_tt_results%';
-- (c) 임시 반영 트리거가 이미 없는지
select tgname from pg_trigger where tgrelid = 'public.ladder_tt_results'::regclass and not tgisinternal;
