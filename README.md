# Gentleman Ladder

젠틀맨 테니스 클럽의 모바일 복식 대진과 경기 기록을 관리하는 베타 앱입니다.

## Supabase

1. SQL Editor의 새 쿼리에 `setup.sql`을 붙여 넣고 실행합니다.
2. Authentication의 Users에서 관리자 이메일과 비밀번호로 사용자를 직접 생성합니다. 이메일 확인 상태로 생성합니다.
3. `setup.sql` 마지막에 주석 처리된 관리자 등록 쿼리를 새 쿼리에 복사합니다. 앞의 `--`를 제거하고 예시 이메일을 실제 관리자 이메일로 바꿔 실행합니다. 두 번째 관리자가 필요하면 다른 계정으로 같은 작업을 반복합니다.
4. Authentication의 가입 설정에서 새 사용자 가입을 끕니다. 앱에서는 관리자 로그인과 참가자 공개 조회를 제공합니다.

DB 비밀번호와 비밀 API 키는 공개 저장소 밖에서 보관합니다.

기존 모임 수정 버전을 사용 중이라면 Supabase SQL Editor에서 `upgrade_match_edit_fixed_pairs.sql`을 먼저 실행한 뒤 사이트 파일을 올립니다. 모임 수정 버전보다 이전이라면 앞선 마이그레이션도 순서대로 적용합니다(`upgrade_club_roles.sql`, `upgrade_meeting_edit.sql`, `upgrade_match_edit_fixed_pairs.sql`).

## GitHub Pages

저장소 루트에 `index.html`, `style.css`, `app.js`, `.nojekyll`을 올립니다. GitHub의 Settings → Pages에서 **Deploy from a branch**, **main**, **/ (root)**를 선택하고 저장합니다. 로컬 확인은 이 폴더에서 `python3 -m http.server 8000`을 실행해 진행할 수 있습니다.

- 참가자: `https://kekeyake.github.io/gentleman-ladder/`
- 관리자: `https://kekeyake.github.io/gentleman-ladder/?admin=1`

## 모임 운영

관리자 로그인 → 선수 등록 → 모임 생성 → 참가 명단 저장 → 코트별 대진 등록 → 대진 공개와 링크 공유 → 스코어 저장 → 모임 마감.

재방문 게스트는 기존 명단에서 선택합니다. 모임을 마감하기 전이고 스코어가 없는 경기라면 카드의 **대진 수정**에서 선수, 코트, 순서, 모드를 바꿀 수 있습니다. 스코어는 마감 후에도 정정할 수 있습니다.

참가 명단을 저장한 뒤 **고정 페어**에서 선수 두 명을 묶을 수 있습니다. 대진 입력 중 A팀 또는 B팀의 고정 페어를 선택하면 두 선수 칸이 함께 채워집니다. 해당 모임에서 둘 중 한 명이 출전하면 두 선수 모두 같은 팀으로 배정해야 합니다. 두 사람 모두 쉬는 순서는 가능합니다. 예정 경기와 충돌하면 해당 대진을 먼저 수정한 뒤 페어를 등록합니다.

공개를 켠 모임의 대진과 결과는 링크를 받은 누구나 볼 수 있습니다. 관리자 메모와 참가 명단은 운영 화면에서 조회합니다. 이번 빌드는 레이팅 계산에 필요한 원본 기록을 저장합니다.
