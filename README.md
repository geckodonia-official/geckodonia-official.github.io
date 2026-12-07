# 게코도니아 크루 Android APK

게코도니아 크루 포털(https://geckodonia-official.github.io/crew/)을 WebView 로 감싼 사이드로드용 안드로이드 앱입니다.
GitHub Actions 에서 Gradle 로 서명된 release APK 를 빌드합니다.

## 앱 정보

| 항목 | 값 |
| --- | --- |
| 앱 이름 | 게코도니아 크루 |
| 패키지명 | com.geckodonia.crew |
| 버전 | 1.0.0 (versionCode 1) |
| minSdk / targetSdk | 24 / 34 |
| 시작 URL | https://geckodonia-official.github.io/crew/ |

## 지원 기능

- 카메라/마이크 권한 자동 승인 (`onPermissionRequest` + 런타임 CAMERA/RECORD_AUDIO)
- 파일 선택 및 카메라 촬영 업로드 (`onShowFileChooser`, `capture="user"` → ACTION_IMAGE_CAPTURE)
- 다운로드: http(s) → DownloadManager(`Download/Geckodonia`), data:/blob: → `Pictures/Geckodonia`·`Download/Geckodonia` 저장
- 인쇄: 사이트의 `window.print()` 를 Android 인쇄 프레임워크로 연결 (`PrintManager`)
- `tel:`, `mailto:`, `sms:`, `intent:` 등 외부 스킴은 외부 앱으로 전달
- 뒤로가기 → WebView 히스토리
- 연결 실패 시 안내 화면 + 다시 시도 버튼
- DOM Storage, JS, Mixed Content 허용, `mediaPlaybackRequiresUserGesture(false)`

## 빌드

`main` 브랜치에 푸시하면 GitHub Actions(`.github/workflows/android.yml`)가 자동으로 빌드하고
`geckodonia-crew-apk` 아티팩트로 APK 를 남깁니다.

키스토어(`keystore/release.jks`)는 첫 빌드 때 생성되어 저장소에 커밋되므로, 이후 빌드도 같은 키로 서명됩니다.
(.apk 업데이트 설치가 가능하도록 유지)

## 설치

1. 폰에서 APK 파일을 내려받습니다.
2. 설정 → 보안 → "출처를 알 수 없는 앱 설치"에서 파일/브라우저 앱을 허용합니다.
3. APK 를 눌러 설치합니다.
