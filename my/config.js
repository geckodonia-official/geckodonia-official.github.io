/* ==========================================================================
   /my/ 설정 — 여기 한 곳만 고치면 됩니다.
   --------------------------------------------------------------------------
   1) GOOGLE_CLIENT_ID : Google Cloud Console > API 및 서비스 > 사용자 인증 정보
      > OAuth 클라이언트 ID(웹 애플리케이션) 발급 후 아래에 붙여넣기.
      승인된 JavaScript 출처: https://geckodonia-official.github.io
      (로컬 테스트용 http://localhost:8000 를 함께 넣어도 됩니다.)
   2) API : 게코도니아 Apps Script 웹앱 /exec 주소 (기존 크루 포털과 같은 주소)
   ========================================================================== */
window.GD_MY_CONFIG = {
  API: 'https://script.google.com/macros/s/AKfycbzb0_fnjz4Fcpl5BJ1Y1wG7Ye_rc3t-gDMgvoDoG4-oMtSLp6z_xmljcHOgcdAto6ZHNQ/exec',
  GOOGLE_CLIENT_ID: '186688307664-mgcvtshj3tmoa5cff0ri3fgu85d39rmc.apps.googleusercontent.com',
  SITE: 'https://geckodonia-official.github.io'
};
