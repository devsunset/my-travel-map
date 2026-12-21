# 구석구석 여행 기록

한국 여행 장소와 개인 추억을 지도와 달력에 기록하고, 방문 지역·여행 동선을 정리하는 웹 앱입니다.

## 기술 구성

- **프런트엔드**: React 18, TypeScript, Vite, React Leaflet, Recharts
- **백엔드**: FastAPI, SQLite (WAL 모드, `busy_timeout=5000`, `foreign_keys=ON`)
- **지도 타일**: OpenStreetMap HOT
- **행정구역 경계**: `public/data/korea-provinces.geojson`
- **파비콘**: `public/favicon.svg` (`index.html`에 연결)

## 개발 환경 준비

필요 항목: Node.js 18 이상, Python 3.10 이상

```bash
# 1. 프런트엔드 패키지
npm ci

# 2. 백엔드 가상 환경 (macOS / Linux)
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
# Windows PowerShell: py -m venv .venv; .\.venv\Scripts\Activate.ps1; python -m pip install -r requirements.txt

# 3. 백엔드 실행 (프로젝트 루트)
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000

# 4. 프런트엔드 실행 (다른 터미널)
npm run dev
```

Vite 개발 서버의 `/api` 요청은 `http://127.0.0.1:8000`으로 전달됩니다. API 문서는 `http://127.0.0.1:8000/docs`에서 확인할 수 있습니다.

검증 명령:

```bash
npx tsc --noEmit
npm run build
```

## 데이터 저장 및 계정

- 기본 SQLite 데이터베이스는 `data/app.db`이며, 백엔드 첫 실행 때 폴더·테이블·WAL 저널을 준비합니다.
- 데이터베이스 위치는 `APP_DB_PATH` 환경 변수로 바꿀 수 있습니다.
- 계정별 추억, 즐겨찾기, 여행 동선, 꾸미기 설정은 SQLite에 저장됩니다.
- 로그인 세션 토큰은 브라우저 세션 저장소에 보관되고 14일 후 만료됩니다. 401(세션 만료) 응답을 받으면 토큰을 지우고 재로그인 창으로 안내합니다.
- 사진 파일 업로드는 지원하지 않지만, 추억의 대표 이미지 URL(`http://` 또는 `https://`만 허용)을 입력해 지도 팝업과 추억 카드에 표시할 수 있습니다.

## 보안 및 입력 검증

- **추억 생성/수정**: 장소명·방문일(`YYYY-MM-DD`)·감정 필수, 위도(-90~90)·경도(-180~180)·만족도(0~5) 범위, 대표 이미지 URL(http/https) 형식을 서버에서 검증합니다.
- **즐겨찾기 생성**: 장소명·분류·지역 필수, 좌표 범위 검증.
- **여행 동선**: 제목·기간(`YYYY-MM-DD`, 종료일 ≥ 시작일) 검증, 본인 소유 추억만 연결 가능.
- **로그인 보호**: 같은 이메일 연속 실패 5회 시 60초 잠금(메모리 내 보호). `LOGIN_MAX_FAILURES`, `LOGIN_LOCK_SECONDS`, `LOGIN_FAILURE_WINDOW` 환경 변수로 조정합니다. 로그아웃 시 해당 토큰과 만료된 세션을 정리합니다.
- 모든 개인 데이터 API는 `X-User-Id` 세션 토큰으로 본인 데이터만 조회·수정할 수 있습니다.

## 기능

| 메뉴 | 기능 |
| --- | --- |
| 홈 / 여행 지도 | 저장한 여행 기록을 지도에 표시하고 지도 위치에서 기록 작성 |
| 주소 찾기 | 주소 검색 결과를 기록하거나 즐겨찾기에 저장(저장 결과 안내) |
| 나의 추억 | 기록 생성·수정·삭제, 감정 필터, 날짜 정렬, 대표 이미지 표시 |
| 여행 달력 | 방문 날짜별 기록 확인, 오늘 날짜 표시, 모바일 셀 넘침 방지 |
| 여행 도장 깨기 | 기록 주소 기준 방문 시·도(17개) 색상 표시 |
| 즐겨찾기 | 저장한 주소 확인·삭제 |
| 여행 동선 | 일정 생성·수정·삭제, 연결된 추억 목록, 지도 위 번호 핀·연결선, 타임라인 |
| 여행 통계 | 방문 지역·감정·연도별 통계 차트 |
| 설정 | 테마, 배경, 메뉴 스타일, 여백, 카드 모양, 글자 크기 저장 |

공통 UI에는 로딩 인디케이터, 빈 상태/오류 안내, 모바일 하단 내비게이션과 전체 메뉴, 키보드 접근성(aria 속성, Escape로 닫기)이 포함됩니다.

## 주소 검색 (Nominatim)

주소 검색과 지도 위치 역주소 조회는 OpenStreetMap Nominatim을 사용합니다. API 키는 필요 없고 인터넷 연결이 필요합니다.

- `Accept-Language: ko` 헤더로 한국어 주소를 우선 요청합니다.
- 같은 검색/좌표 결과는 5분간 캐시합니다.
- Nominatim 사용 정책에 맞춰 초당 1회 이하로 요청을 조절합니다.

## 프로덕션 빌드와 배포

```bash
npm run build
```

배포 서버는 `dist/` 정적 파일을 제공하고 `/api` 경로를 FastAPI 서버로 역방향 프록시해야 합니다. SPA 경로는 `index.html`로 연결하고 `public/data/korea-provinces.geojson`도 `/data/korea-provinces.geojson` 경로로 제공합니다. SQLite 데이터베이스 파일은 영속 저장하고 백엔드 프로세스에 쓰기 권한을 부여합니다.

## 주요 API

- **상태**: `GET /api/health`, `GET /api/qa/status`
- **인증**: `GET /api/auth/email-available`, `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- **추억**: `GET/POST /api/memories`, `PUT/DELETE /api/memories/{memory_id}`
- **즐겨찾기**: `GET/POST /api/favorites`, `DELETE /api/favorites/{favorite_id}`
- **여행 동선**: `GET/POST /api/trips`, `GET/PUT/DELETE /api/trips/{trip_id}` (목록/상세 응답에 `memory_ids`, `memories` 요약, `memory_count` 포함)
- **설정**: `GET/PUT /api/settings`
- **주소**: `GET /api/places/address`, `GET /api/places/reverse`
