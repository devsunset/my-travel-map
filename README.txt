구석구석 여행 기록
==================

한국 여행 장소와 개인 추억을 지도와 달력에 기록하고, 방문 지역·여행 동선을
정리하는 웹 앱입니다.

기술 구성
---------
- 프런트엔드: React 18, TypeScript, Vite, React Leaflet, Recharts
- 백엔드: FastAPI, SQLite (WAL 모드, busy_timeout 5초, foreign_keys ON)
- 지도 타일: OpenStreetMap HOT
- 행정구역 경계: public/data/korea-provinces.geojson
- 파비콘: public/favicon.svg (index.html 에 연결)

개발 환경 준비
-------------
필요 항목: Node.js 18 이상, Python 3.10 이상

1. 프로젝트 루트에서 프런트엔드 패키지를 설치합니다.

   npm ci

2. Python 가상 환경과 백엔드 패키지를 준비합니다.

   Windows PowerShell:
     py -m venv .venv
     .\.venv\Scripts\Activate.ps1
     python -m pip install -r requirements.txt

   macOS / Linux:
     python3 -m venv .venv
     source .venv/bin/activate
     python -m pip install -r requirements.txt

3. 백엔드와 프런트엔드를 각각 터미널에서 실행합니다.

   백엔드 (프로젝트 루트에서):
     python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000

   프런트엔드 (프로젝트 루트의 다른 터미널에서):
     npm run dev

   Vite 개발 서버의 /api 요청은 http://127.0.0.1:8000 으로 전달됩니다.
   터미널에 표시된 주소를 브라우저에서 열어 앱을 사용합니다. API 문서는
   http://127.0.0.1:8000/docs 에서 확인할 수 있습니다.

4. 형식 검사와 프로덕션 빌드:

   npx tsc --noEmit
   npm run build

데이터 저장 및 계정
------------------
- 기본 SQLite 데이터베이스는 data/app.db 입니다. 백엔드가 첫 실행 때 폴더와
  테이블을 준비하고 WAL 저널 모드를 적용합니다.
- 데이터베이스 파일 위치는 APP_DB_PATH 환경 변수로 바꿀 수 있습니다. 백엔드
  프로세스에 지정한 경로의 쓰기 권한이 있어야 합니다.
- 계정별 추억, 즐겨찾기, 여행 동선, 꾸미기 설정은 SQLite에 저장됩니다.
- 로그인 세션 토큰은 브라우저 세션 저장소에 보관되고 14일 후 만료됩니다.
  401(세션 만료) 응답을 받으면 토큰을 지우고 로그인 창으로 안내합니다.
- 사진 파일 업로드는 지원하지 않지만, 추억의 대표 이미지 URL(http:// 또는
  https:// 만 허용)을 입력해 지도 팝업과 추억 카드에 표시할 수 있습니다.

보안 및 입력 검증
-----------------
- 추억 생성/수정: 장소명·방문일(YYYY-MM-DD)·감정이 필수이며, 위도(-90~90),
  경도(-180~180), 만족도(0~5) 범위와 대표 이미지 URL(http/https) 형식을
  서버에서 검증합니다.
- 즐겨찾기 생성: 장소명·분류·지역이 비어 있지 않아야 하며 좌표 범위를
  검증합니다.
- 여행 동선: 제목·기간(YYYY-MM-DD, 종료일 >= 시작일)을 검증하고 본인 소유의
  추억만 연결할 수 있습니다.
- 로그인: 같은 이메일의 연속 실패 5회 시 60초 동안 잠깁니다(메모리 내 보호).
  환경 변수 LOGIN_MAX_FAILURES, LOGIN_LOCK_SECONDS, LOGIN_FAILURE_WINDOW 로
  조정할 수 있습니다. 로그아웃 시 해당 토큰과 만료된 세션을 정리합니다.
- 모든 개인 데이터 API는 X-User-Id 세션 토큰으로 본인 데이터만 조회·수정할
  수 있습니다.

기능
----
- 홈 / 여행 지도: 저장한 여행 기록을 지도에 표시하고 지도 위치에서 기록 작성
- 주소 찾기: 주소 검색 결과를 기록하거나 즐겨찾기에 저장(저장 결과 안내)
- 나의 추억: 기록 생성·수정·삭제, 감정 필터, 날짜 정렬, 대표 이미지 표시
- 여행 달력: 방문 날짜별 기록 확인, 오늘 날짜 표시, 모바일 셀 넘침 방지
- 여행 도장 깨기: 기록 주소를 기준으로 방문 행정구역(17개 시·도) 색상 표시
- 즐겨찾기: 저장한 주소 확인·삭제
- 여행 동선: 일정 생성·수정·삭제, 연결된 추억 목록, 지도 위 번호 핀·연결선,
  일정 순서 타임라인 확인
- 여행 통계: 저장한 기록의 방문 지역·감정·연도별 통계 차트
- 설정: 테마, 배경, 메뉴 스타일, 여백, 카드 모양, 글자 크기 저장
- 공통: 로딩 인디케이터, 빈 상태/오류 안내, 모바일 하단 내비게이션과 전체
  메뉴, 키보드 접근성(aria 속성, Escape 로 닫기)

주소 검색
--------
주소 검색과 지도 위치 역주소 조회는 OpenStreetMap Nominatim 서비스를 사용합니다.
API 키 설정은 필요하지 않지만 인터넷 연결이 필요합니다.
- Accept-Language: ko 헤더로 한국어 주소를 우선 요청합니다.
- 같은 검색/좌표 결과는 5분간 캐시해 반복 호출을 줄입니다.
- Nominatim 사용 정책에 맞춰 초당 1회 이하로 요청을 조절합니다.
외부 API 키나 서비스별 조회 주소가 필요한 관광지·축제 검색, 실시간 날씨,
시티투어 맛집, 대중교통 시간표, 배편·물때, 주변 편의시설 기능은 제거되어
있습니다.

프로덕션 빌드와 배포
-------------------
프런트엔드 정적 파일을 dist/ 에 빌드합니다.

   npm run build

배포 서버는 dist/ 파일을 제공하고 /api 경로를 FastAPI 서버로 역방향 프록시해야
합니다. SPA 경로는 index.html 로 연결하고 public/data/korea-provinces.geojson 파일도
/data/korea-provinces.geojson 경로로 제공합니다. SQLite 데이터베이스 파일을 영속
저장하고 백엔드 프로세스에 쓰기 권한을 부여합니다.

주요 API
--------
- 상태: GET /api/health, GET /api/qa/status
- 인증: GET /api/auth/email-available, POST /api/auth/signup, POST /api/auth/login,
  GET /api/auth/me, POST /api/auth/logout
- 추억: GET/POST /api/memories, PUT/DELETE /api/memories/{memory_id}
- 즐겨찾기: GET/POST /api/favorites, DELETE /api/favorites/{favorite_id}
- 여행 동선: GET/POST /api/trips, GET/PUT/DELETE /api/trips/{trip_id}
  (목록/상세 응답에 memory_ids, memories 요약, memory_count 포함)
- 설정: GET/PUT /api/settings
- 주소: GET /api/places/address, GET /api/places/reverse
