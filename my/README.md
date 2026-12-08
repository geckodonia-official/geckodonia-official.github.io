# 내 채집통 (`/my/`)

손님이 자기 개체의 사육·번식 기록을 직접 남기는 포털입니다.
게코도니아 통합 QR(`/g/`)과 같은 Apps Script·같은 구글 시트 계정을 쓰되, **손님 계정별로 데이터가 분리**됩니다.

- 주소: <https://geckodonia-official.github.io/my/>
- 미리보기(로그인 없이 화면만): <https://geckodonia-official.github.io/my/?demo=1>
- 승인 화면 미리보기: `?preview=pending` · `?preview=blocked`
- 크루 승인 관리: <https://geckodonia-official.github.io/crew/my/> (크루 포털 09번 메뉴)
- 백엔드: `work/geckodonia-staff-gas/My.gs` (Apps Script 프로젝트 `게코도니아 직원포털 API`의 별도 파일)
- 데이터: 스프레드시트 **`게코도니아 내 개체함 (/my/)`** — 탭 `고객개체함` / `고객등록개체` / `고객사육기록`
  (기존 `/g/`의 `고객사육수첩`·`고객등록개체` 탭은 **건드리지 않습니다**)

## 1. 로그인 (Google Identity Services)

`config.js`의 `GOOGLE_CLIENT_ID` 한 줄이 비어 있으면 로그인 버튼이 나오지 않고, 화면에는 안내 배너와 **미리보기**가 뜹니다.

> **2026-12-07 설정 완료.** 클라이언트 ID `186688307664-mgcvtshj3tmoa5cff0ri3fgu85d39rmc.apps.googleusercontent.com` (프로젝트 `Geckodonia My Portal`)을 `config.js`와 Apps Script `My.gs`(배포 v9, 이후 v10) 양쪽에 넣었습니다. 아래는 나중에 클라이언트를 다시 발급할 때를 위한 순서입니다.

발급 순서 (센터장 계정 `eunseok.ji@petkodonia.com`):

1. <https://console.cloud.google.com/> → 프로젝트 선택(없으면 새로 만들기)
2. **API 및 서비스 → OAuth 동의 화면**
   - 사용자 유형: 외부 → 앱 이름 `게코도니아 내 개체함`, 지원 이메일·개발자 연락처 입력
   - 범위: `email`, `profile`, `openid` (기본)
   - 테스트 중이면 **테스트 사용자**에 손님 구글 계정을 추가(또는 게시)
3. **API 및 서비스 → 사용자 인증 정보 → 사용자 인증 정보 만들기 → OAuth 클라이언트 ID**
   - 애플리케이션 유형: **웹 애플리케이션**
   - 승인된 JavaScript 출처: `https://geckodonia-official.github.io`
     (로컬 테스트를 하려면 `http://localhost:8000` 도 함께)
   - 승인된 리디렉션 URI: 필요 없음
4. 발급된 `…apps.googleusercontent.com` 값을 `my/config.js`의 `GOOGLE_CLIENT_ID`에 넣고 커밋
5. Apps Script `My.gs` 상단 `MY.CLIENT_ID`에도 **같은 값**을 넣고 새 버전 배포
   (서버는 `https://oauth2.googleapis.com/tokeninfo?id_token=…`로 토큰을 검증하고 `aud`가 이 값과 같은지 확인합니다)

## 2. 보안 규칙

- 손님 API는 모두 `id_token`을 서버에서 검증해 `sub`를 꺼내 씁니다. 본문으로 보낸 `owner_sub`는 신뢰하지 않습니다.
- `aud` 불일치·이메일 미인증·만료 토큰은 거부합니다.
- **크루 비노출**: `my_crew_geckos`(직원 토큰 필요)는 `linked_geckodonia_id`가 있거나 `share_with_crew=TRUE`인 개체만, 그 개체의 기록만 돌려줍니다. 비공개 개인 개체는 시트에만 남고 크루 화면에는 나오지 않습니다. 승인 전·차단된 손님의 개체도 내보내지 않습니다.

## 2-1. 멤버십 승인제 (2026-12-07 추가, 배포 v10 / MY 1.1.0)

손님은 처음 구글 로그인하면 **승인 대기(pending)** 로 만들어지고, 크루가 승인해야 내 채집통이 열립니다.

- **시트 `고객개체함` 열**: `owner_sub · email · display_name · phone · created_at · updated_at · status · approved_at · approved_by · memo`
  - `status` = `pending` | `approved` | `blocked` (빈값은 승인제 이전 계정으로 보고 `approved`)
  - 기존 6열 시트는 첫 호출 때 자동으로 10열로 늘어나고, 이미 있던 행은 `approved`(approved_by `기존 계정 승계`)로 남습니다.
- **자동 승인**: `eunseok.ji@petkodonia.com` · `conellion@gmail.com` 은 최초 로그인 시 바로 `approved`.
- **API**
  | action | 동작 |
  |---|---|
  | `my_me` | `owner`(+`status`·`approved_at`·`approved_by`·`memo`)를 돌려주고, 승인 전이면 `geckos`/`records`를 빈 배열로 내려줍니다(`gate: pending|blocked`) |
  | `my_update_owner` | 승인 대기 중에도 본인 **이름·연락처·메모** 저장 가능(차단 계정은 거부) |
  | `my_save_gecko`·`my_link_gecko`·`my_update_gecko`·`my_save_record`·`my_records` | 승인 전이면 `{"ok":false,"code":"approval_pending","error":"크루 승인 후 이용할 수 있습니다."}` / 차단이면 `code: owner_blocked` |
  | `my_crew_owners` | (크루 토큰) 전체 손님 목록 — `pid`(owner_sub 대신 쓰는 안전 ID)·email·이름·연락처·메모·status·승인일·승인자·보유 개체 수, 대기 우선 정렬 |
  | `my_crew_set_owner_status` | (크루 토큰) `pid` 또는 `email` + `status`로 한 명씩 승인/보류/차단, `수정로그`에 기록 |
- **손님 화면**: 로그인 후 `pending`이면 「이용 승인 대기 중」 화면(이름·연락처·메모 저장 + 승인 확인 새로고침), `blocked`면 이용 제한 안내, `approved`면 기존 화면.
- **크루 화면** `/crew/my/`: 「회원 승인」 탭(승인 대기 N명 배지) + 「손님 개체 조회」 탭. 카드에서 **승인 / 보류 / 차단** 원클릭.

## 3. 화면

| 탭 | 내용 |
|---|---|
| 내 개체 | 카드(사진·이름·모프·성별·체중·해칭일), `게코도니아 연동` / `개인` 배지, 크루 공유 토글 |
| 개체 상세 | 기본정보, 크루 공유, 라벨 바로가기, 기록 입력(급여·체중·탈피·메이팅·산란·해칭·메모), 타임라인 |
| 허스번드리 | 메이팅 후 **산란 예정창 +21~45일**, 산란 후 **해칭 D-day(60일, 55~75일 창, 70일 초과 확인 권장)** |
| QR 라벨 | 3인치 `76×76mm` · 1인치 `76×25mm` · 사용자 지정(mm), 인쇄·PNG |
| 설정 | 이름·연락처, 계정, 로그아웃 |

라벨 QR: 게코도니아 개체는 `/g/?id=<코드>`, 개인 개체는 `/my/?g=<gecko_id>`(로그인한 본인만 열림).
라벨 렌더링은 `/g/label.js`와 `/crew/qr.js`를 그대로 재사용합니다.

## 4. 빌드 (소스 → 배포 번들)

```bash
python3 my/build.py          # src/app.js → dist/app.min.js (esbuild, 없으면 rjsmin)
```

`index.html`은 `dist/app.min.js`만 부릅니다. 원본은 `src/app.js`.
esbuild는 `ESBUILD=/path/to/esbuild`로 지정하거나 `toolchain/bin/esbuild`에 두면 자동으로 씁니다.

## 5. 검증 (2026-12-07)

- 단위(가짜 시트·Playwright): `python3 work/my-gas-test/run_test_gate.py` — 6열→10열 승계, 신규=pending, 관리자 자동 승인, 대기 중 5개 API 차단(`approval_pending`), 대기 중 이름·연락처·메모 저장, 크루 목록/승인/보류/차단, 차단 시 `owner_blocked`, 차단 손님 개체 비노출, 센터장 카운트 — **전부 통과(오류 0)**.
- 화면: `python3 work/my-gas-test/qa_gate_local.py`(승인·차단 화면), `python3 work/my-gas-test/qa_crew_local.py`(승인 탭 클릭 흐름).
- 라이브: 배포 v10 `?action=my_ping` → `version 1.1.0`, `my_crew_owners`/`my_admin_status` 정상 응답.

## 5. API (Apps Script `?action=`)

| action | 인증 | 설명 |
|---|---|---|
| `my_ping` | 없음 | 살아있는지·클라이언트 설정 여부 |
| `my_me` | id_token | 보호자 upsert + 내 개체·기록 |
| `my_update_owner` | id_token | 이름·연락처 |
| `my_save_gecko` | id_token | 개인 개체 등록(기본 비공개) |
| `my_link_gecko` | id_token | 게코도니아 코드 연동(기본 공유) |
| `my_update_gecko` | id_token | 정보·공유 토글 |
| `my_save_record` / `my_records` | id_token | 사육 기록 저장·조회 |
| `my_crew_geckos` | 직원 토큰 | 크루용 조회(공유 규칙 적용) |
| `my_crew_send_apk_mail` | 직원 토큰 | 손님에게 앱 설치 메일 발송(`email`·`name`). 45초 내 같은 주소는 건너뜀 |
| `my_admin_status` | 센터장 토큰 | 시트 URL·건수·클라이언트 설정 여부 |

시트는 첫 호출 때 자동 생성되고, 스크립트 속성 `MY_SPREADSHEET_ID`에 기록됩니다.

## 6. 앱 설치 페이지 (/my/download/)

- <https://geckodonia-official.github.io/my/download/> — 손님용 APK 설치 안내(모바일 기준).
- 버튼: 「📥 Android 앱(.apk) 다운로드」(`geckodonia-my.apk` 직접) · 「🌐 아이폰 / 웹으로 바로 열기」(→ `/my/`)
- 안내: 출처를 알 수 없는 앱 허용, Play 프로텍트 「무시하고 설치」, 아이폰 사파리 공유 → 홈 화면에 추가, 설치가 안 될 때 체크리스트.
- APK 교체: `sites/geckodonia-official.github.io/my/download/geckodonia-my.apk` 파일만 새 빌드로 바꿔 커밋하면 된다(페이지 문구의 용량은 그에 맞춰 수정).
- 크루는 `/crew/my/` 상단 바나 회원 카드의 「📱 앱 설치 메일」로 이 페이지 링크를 버튼형 메일로 보낸다. 백엔드 `my_crew_send_apk_mail`(배포 v11).

## 12. 6등급 가챠 채집통 (2026-12-08 · `dist/app.min.js` v20261208a)

`/my/`의 '내 개체' 탭이 **「채집통」** 진열장이 되었습니다. (앱 이름: 내 개체함 → **내 채집통**)

- **6등급**: 퍼플 `#8B5CF6/#6D28D9` · 블랙/화이트 `#18181B/#F8FAFC` · 골드 `#D4AF37/#F59E0B` · 실버 `#94A3B8/#CBD5E1` · 카퍼 `#B87333/#9A3412` · 흙색 `#78553A/#5C4033`
- **자동 배정**: 모프 문자열 키워드로 판정 (`superdalmatian`·`슈퍼달마시안`·`cappuccinolilly` → 퍼플 / `lillywhite`·`axanthic`·`아잔틱`·`dalmatian` → 블랙·화이트 / `harlequin`·`cream` → 골드 / `ghost`·`silver`·`hypo`·`pastel` → 실버 / `cappuccino`·`sable`·`brindle`·`tiger` → 카퍼 / 나머지 흙색)
- **직접 변경**: 카드 `등급` 버튼·상세 `바꾸기` → 6등급 선택 시트. 값은 `localStorage['gd_my_tier_v1']`(=`{gecko_id: tier}`)에 저장되고, 모프 기본값과 같아지면 키를 지웁니다. **서버에는 저장하지 않습니다** — `my_update_gecko`/`myGeckoOut_`에 등급 컬럼이 없어서, 기기를 바꾸면 모프 기준으로 다시 잡힙니다.
  - 서버 동기화를 하려면 `My.gs`에 `MY_HEAD_GECKOS` 'tier' 열 + `myApiUpdateGecko_`·`myGeckoOut_` 반영 후 새 버전 배포가 필요합니다(프론트는 `g.tier`가 오면 그 값을 우선 사용).
- **오픈 연출**: 개체 담기/등록 성공 시, 카드 `✦ 오픈`·상세 `채집통 오픈` 시 `#gacha` 오버레이 — 등급 컬러 글로우 · 흔들림 → 뚜껑 열림 → 결과 카드. `건너뛰기`·`Escape`·배경 탭으로 닫힘.
- **사진 자동 크롭·보정**: 개체 사진 업로드 시 캔버스로 **4:5(기본) 또는 1:1** 중앙 크롭(세로는 위쪽 42% 기준), 채널 공통 LUT로 **자동 레벨 + 감마**(어두운 사진 자동 보정). 시트 안에서 원본/보정 전후 미리보기 + 보정 on/off. 결과 JPEG(최대 1080px, q0.86)가 `photoData`로 전송됩니다.
- **해칭 D-day = 인큐베이팅 온도 기준**: 산란 기록에 온도(℃) 입력(프리셋 22/24/25/26) → 26℃↑ 55일(50~62) · 25℃ 60일(55~70) · 23~24℃ 70일(65~80) · 21~22℃ 85일(75~95) · 20℃↓ 95일(85~110), 미입력 시 25℃.
  - 서버 `myCleanPayload_`(laying)는 `incubator`만 보존하므로, 온도를 `"A-3 · 24℃"` 형태로 `incubator`에 함께 저장해 **기기를 바꿔도 유지**됩니다. `payload.temp`도 같이 보내므로 백엔드에 `temp` 필드가 생기면 그쪽을 먼저 읽습니다.
