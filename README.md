# 게코도니아 크루 Android APK

게코도니아 크루 포털(https://geckodonia-official.github.io/crew/)을 WebView 로 감싼 사이드로드용 안드로이드 앱입니다.

## 앱 정보

| 항목 | 값 |
| --- | --- |
| 앱 이름 | 게코도니아 크루 |
| 패키지명 | com.geckodonia.crew |
| 버전 | 1.1.3 (versionCode 5) |
| minSdk / targetSdk / compileSdk | 24 / 34 / 34 |
| 시작 URL | https://geckodonia-official.github.io/crew/ |
| 실행 Activity | com.geckodonia.crew.MainActivity |

## 지원 기능

- **카메라/마이크**: `INTERNET`, `CAMERA`, `RECORD_AUDIO` 권한 + 런타임 요청.
  `WebChromeClient.onPermissionRequest` 에서 `RESOURCE_VIDEO_CAPTURE` 를 자동 승인 → 성별스캐너(`/crew/pore/`) `getUserMedia` 실시간 카메라 동작.
- **파일 선택 / 카메라 촬영 업로드**: `onShowFileChooser` 구현. `accept` 값으로 MIME 지정, `capture="user"`(=`isCaptureEnabled()`)면 `ACTION_IMAGE_CAPTURE` 로 카메라를 바로 열고, 결과 파일은 `FileShareProvider`(content://)로 WebView 에 전달. 카메라 앱이 없으면 앨범 선택으로 자동 대체.
- **다운로드**
  - http(s): `DownloadManager` → `Download/Geckodonia/<파일명>`, 완료 알림.
  - `data:` (라벨 PNG 저장): base64 디코드 후 `Pictures/Geckodonia`(이미지) 또는 `Download/Geckodonia` 에 저장 (Android 10+ MediaStore, 9 이하 공용 폴더 + 미디어 스캔).
  - `blob:`: 주입한 JS(`fetch` → FileReader)로 base64 변환 후 위 경로에 저장.
- **인쇄**: 사이트의 `window.print()` 를 주입 JS로 가로채 Android 인쇄 프레임워크(`PrintManager` + `createPrintDocumentAdapter`)로 연결. 라벨 인쇄용 `@media print`/`@page` CSS 가 그대로 적용됩니다.
- **네모닉(MIP-001L) 블루투스 직결**: MANGOSLAB 공식 Android SDK `NemonicSdk.aar` V2.0.0(`app/libs/`)을 포함.
  - `NPrinterScanController` 로 BLE 프린터 검색, `NPrinterController` 로 연결·출력.
  - JS 브리지(`GeoCrew`): `nemonicStatus()`, `nemonicScan()`, `nemonicStopScan()`, `nemonicConnect(name, mac, type)`, `nemonicConnectSaved()`, `nemonicDisconnect()`, `nemonicForget()`, `nemonicRequestPermissions()`, `nemonicPrintBase64(dataUrl, quality, copies, dither)`.
  - 결과는 `window.__gcNemonic({type:'printer'|'connect'|'print'|'disconnect'|'permission', …})` 로 페이지에 전달.
  - 웹 쪽 래퍼는 사이트의 `crew/nemonic.js` — 브리지가 있을 때만 “🖨️ 네모닉 바로 출력” 버튼을 만들고, 라벨 SVG 를 576px(203dpi) PNG 로 바꿔 한 장씩 출력합니다. 일반 브라우저에서는 버튼이 나타나지 않습니다.
  - 권한: Android 12+ `BLUETOOTH_SCAN`/`BLUETOOTH_CONNECT`, 11 이하 `ACCESS_FINE_LOCATION`. 앱 실행 중 필요할 때 요청합니다.
  - SDK 가 참조하는 `androidx.core.content.ContextCompat.checkSelfPermission` 하나만 `app/src/main/java/androidx/core/content/ContextCompat.java` 로 최소 구현(AndroidX 전체를 넣지 않는 빌드라서).
- **외부 스킴**: `tel:`, `mailto:`, `sms:`, `intent:` 등은 외부 앱으로 전달. http/https 는 앱 안에서 유지(뒤로가기로 복귀).
- **딥링크 (v1.1.1)**: `https://geckodonia-official.github.io/crew…`, `/g…` 주소를 여는 `ACTION_VIEW`(`BROWSABLE`) 필터를 `.MainActivity` 에 걸었다. 일반 브라우저에서 QR 라벨 화면의 「📱 크루 앱으로 열어 네모닉 출력」 을 누르면 `intent://…#Intent;scheme=https;package=com.geckodonia.crew;S.browser_fallback_url=…;end` 로 앱이 열리고, `onCreate`/`onNewIntent` 에서 그 URL(`https://geckodonia-official.github.io/` 로 시작)을 WebView 에 바로 로드한다. 앱이 없으면 브라우저가 같은 페이지에 그대로 머문다.
- **JS 대화상자 (v1.1.2)**: `alert()`/`confirm()`/`prompt()` 를 안드로이드 다이얼로그로 띄운다. (이전 버전은 WebView 기본 동작이라 확인창이 조용히 무시됐다)
- **시작 실패 방어 (v1.1.2)**: 화면 구성 전체를 try/catch 로 감싸, WebView·네모닉 브리지 초기화가 실패해도 앱이 꺼지지 않고 WebView만 있는 최소 화면으로 뜬다.
- **뒤로가기**: WebView 히스토리 뒤로가기, 첫 페이지에서만 앱 종료.
- **연결 오류**: 메인 프레임 로드 실패 시 안내 화면 + `다시 시도` 버튼.
- **WebSettings**: `javaScriptEnabled`, `domStorageEnabled`, `databaseEnabled`, `mediaPlaybackRequiresUserGesture(false)`, `mixedContentMode = ALWAYS_ALLOW`, 쿠키/3rd-party 쿠키 허용.
- **편의**: `navigator.clipboard.writeText` → 네이티브 클립보드 브리지(링크 복사 버튼), 지오로케이션 자동 허용, 상단 얇은 로딩 바.

## 아이콘

`assets/crew-icon-512.png`(게코도니아 공식 사이트 로고)에서 생성한 런처 아이콘.
`mipmap-*/ic_launcher.png`(48~192px), `ic_launcher_round.png`(원형), `ic_launcher_foreground.png`(adaptive, 108dp) + `mipmap-anydpi-v26/ic_launcher.xml`.

## 빌드

### 1) 수동 빌드 (이번 APK 생성에 사용)

JDK 17 + Android SDK build-tools 34 + platform android-34 만 있으면 Gradle 없이 빌드됩니다.

```bash
JAVA_HOME=/path/to/jdk-17 \
BT=/path/to/build-tools/34.0.0 \
ANDROID_JAR=/path/to/platforms/android-34/android.jar \
./tools/build_apk.sh
```

`tools/build_apk.sh` 는 aapt2 compile/link → javac → d8 → classes.dex 삽입 → zipalign → apksigner(v1+v2+v3) 서명 → 검증 순서로 실행하고
`build-apk/geckodonia-crew.apk` 를 만듭니다. 키스토어는 `keystore/release.jks`(없으면 생성).

`app/libs/NemonicSdk.aar` 가 있으면 스크립트가 `classes.jar` 를 풀어 javac 클래스패스와 d8 입력에 자동으로 넣습니다.
(라이선스: `app/libs/NemonicSdk-LICENSE.txt`, © MANGOSLAB Co.,Ltd.)

### 2) GitHub Actions

`ci/github-actions-android.yml` 에 Gradle 빌드 워크플로우를 준비해 두었습니다.
GitHub App 토큰에 `workflows` 쓰기 권한이 없어 `.github/workflows/` 로 직접 푸시할 수 없었습니다.
권한을 켠 뒤 아래처럼 옮기면 `main` 푸시마다 서명된 APK 가 아티팩트로 생성됩니다.

```bash
mkdir -p .github/workflows && git mv ci/github-actions-android.yml .github/workflows/android.yml
```

## 설치

1. 폰에서 APK 파일을 내려받습니다.
2. 설정 → 보안 → "출처를 알 수 없는 앱 설치"에서 파일/브라우저 앱을 허용합니다.
3. APK 를 눌러 설치합니다. (같은 키로 서명되므로 이후 버전은 덮어쓰기 설치 가능)
