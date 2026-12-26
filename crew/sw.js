/* sw v2 · 2026-12-26 · 파충류 호텔링 모듈 추가 (캐시 없음 — 항상 네트워크)
   GECKODONIA CREW — 설치형 웹앱(PWA) 최소 서비스 워커
   캐시하지 않고 네트워크 응답을 그대로 넘긴다. (항상 최신 화면) */
self.addEventListener("install", function (e) { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  /* 기본 네트워크 요청 그대로 — 별도 캐시 없음 */
});
