# 내 개체함 (`/my/`)

손님이 자기 개체의 사육·번식 기록을 직접 남기는 포털입니다.
게코도니아 통합 QR(`/g/`)과 같은 Apps Script·같은 구글 시트 계정을 쓰되, **손님 계정별로 데이터가 분리**됩니다.

- 주소: <https://geckodonia-official.github.io/my/>
- 미리보기(로그인 없이 화면만): <https://geckodonia-official.github.io/my/?demo=1>
- 백엔드: `work/geckodonia-staff-gas/My.gs` (Apps Script 프로젝트 `게코도니아 직원포털 API`의 별도 파일)
- 데이터: 스프레드시트 **`게코도니아 내 개체함 (/my/)`** — 탭 `고객개체함` / `고객등록개체` / `고객사육기록`
  (기존 `/g/`의 `고객사육수첩`·`고객등록개체` 탭은 **건드리지 않습니다**)

## 1. 로그인 (Google Identity Services)

`config.js`의 `GOOGLE_CLIENT_ID` 한 줄이 비어 있으면 로그인 버튼이 나오지 않고, 화면에는 안내 배너와 **미리보기**가 뜹니다.

> **2026-12-07 설정 완료.** 클라이언트 ID `186688307664-mgcvtshj3tmoa5cff0ri3fgu85d39rmc.apps.googleusercontent.com` (프로젝트 `Geckodonia My Portal`)을 `config.js`와 Apps Script `My.gs`(배포 v9) 양쪽에 넣었습니다. 아래는 나중에 클라이언트를 다시 발급할 때를 위한 순서입니다.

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
- **크루 비노출**: `my_crew_geckos`(직원 토큰 필요)는 `linked_geckodonia_id`가 있거나 `share_with_crew=TRUE`인 개체만, 그 개체의 기록만 돌려줍니다. 비공개 개인 개체는 시트에만 남고 크루 화면에는 나오지 않습니다.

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
| `my_admin_status` | 센터장 토큰 | 시트 URL·건수·클라이언트 설정 여부 |

시트는 첫 호출 때 자동 생성되고, 스크립트 속성 `MY_SPREADSHEET_ID`에 기록됩니다.
