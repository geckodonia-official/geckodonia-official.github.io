/* =====================================================================
 * HOTEL_CONFIG — 게코도니아 호텔링 공통 상수 + PAYMENT_CONFIG (토스페이먼츠 연동 포인트)
 * ---------------------------------------------------------------------
 * 쓰는 곳: /hoteling/ · /hoteling/view/ · /hoteling/terms/ · /hoteling/pay/*
 *          (각 페이지에서 <script src="...config.js"></script> 로 먼저 로드)
 *
 * ▶ 지금 상태: 토스페이먼츠 '테스트' 모드 — 결제창형(구 결제위젯) 연동
 *   - 공식 문서용 테스트 클라이언트 키(test_gck_docs_…)로 결제창 UI·흐름만 확인합니다.
 *   - 실제 승인·청구(카드 대금)는 일어나지 않으며, 시트에도 아무것도 쓰지 않습니다.
 *
 *   ※ 브리프의 예시 키 test_ck_D5GePWvyJnrK0W0k6q8gLzN97Eoq(구 '결제창(구버전)' API 개별 연동 키)는
 *     2026-12-26 확인 당시 이미 만료되어 UNAUTHORIZED_KEY(401)로 거절됩니다.
 *     토스페이먼츠가 문서에서 공개하는 현재 테스트 키 쌍은 결제창형(구 결제위젯) 문서용 키
 *     test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm / test_gsk_docs_OaPz8L5KdmQXkzRz3y47BMw6 입니다.
 *     (시크릿은 서버 전용이며 프론트엔드에 넣지 않습니다.)
 *
 * ▶ 라이브(실결제) 전환 시 바꿀 곳 — 아래 PAYMENT 안의 값만 교체
 *   1) mode: 'live'
 *   2) clientKey: 토스페이먼츠 개발자센터 > API 키 > 주문서형·결제창형 연동 키 (live_gck_…)
 *   3) confirmUrl: Apps Script 웹앱(/exec) URL — 서버가 시크릿 키(live_gsk_…, 스크립트 속성)로
 *      POST https://api.tosspayments.com/v1/payments/confirm { paymentKey, orderId, amount }
 *      승인 후 시트 '결제 완료' 반영 (action 예: 'hoteling_payment_confirm')
 *   4) orderPrefix: 'HT'  (테스트 주문번호는 HT-TEST-…, 라이브는 HT-…)
 *   ※ 시크릿 키는 절대 이 파일(프론트엔드)에 넣지 않습니다. Apps Script 스크립트 속성에만 보관.
 *
 * ▶ 통신판매업 신고번호
 *   - 값이 확보되면 MAIL_ORDER_NO 에 번호만 넣으면 전 페이지 푸터에 자동으로 표시됩니다.
 *   - 비어 있으면 푸터에서 해당 항목을 표시하지 않습니다(문구 자리표시 없음).
 * ===================================================================== */
(function () {
  'use strict';

  /* 홍보 영상 드롭인 슬롯 (Google Flow MP4)
     - hoteling/assets/hoteling-promo.mp4 파일을 올린 뒤 아래 경로를 'assets/hoteling-promo.mp4' 로 적으면
       /hoteling/ 상단 쇼케이스가 캐러셀 대신 <video autoplay muted loop playsinline> 로 자동 전환됩니다.
     - 비워 두면(index.html 기준 상대경로 'assets/hoteling-promo.mp4') 영상 파일을 전혀 요청하지 않아 404·콘솔 에러가 없습니다. */
  var PROMO_VIDEO = '';                         /* 예: 'assets/hoteling-promo.mp4' */

  /* 통신판매업 신고번호 — 예: '제 2026-서울강남-00000 호' (확보 즉시 이 한 줄만 채우면 됨) */
  var MAIL_ORDER_NO = '';

  /* ---------------------------------------------------------------------
   * 호텔링 요금표 (2026-12-26 사용자 확정 · 1일 기준)
   *   · 케어호텔링(주력) = 입원치료·장기 관리가 필요한 아이   → stay.service 'special' 로 저장 (기존 hoteling_inquiry API 호환)
   *   · 일반호텔링(건강한 아이 할인) = 아프지 않은 건강한 아이 → stay.service 'general' 로 저장
   *   · 대형 = 비어디드래곤 · 유로메스틱스 / 소형 = 게코류(레오파드게코 · 크레스티드게코)
   *   ※ 서버 hoteling_inquiry(Code.gs)·크루 화면(/crew/hoteling/)의 단가는 아직 25,000/45,000 고정값입니다.
   *     서버·크루 반영 전까지 이 표는 고객 페이지(/hoteling/)의 요금 안내와 문의 자동계산에만 사용됩니다.
   * --------------------------------------------------------------------- */
  var RATES = {
    large: { special: 45000, general: 25000 },
    small: { special: 25000, general: 15000 }
  };
  var RATE_LABEL = {
    special: { name: '케어호텔링', sub: '주력 · 입원치료·장기관리' },
    general: { name: '일반호텔링', sub: '건강한 아이 할인' }
  };
  var SIZE_OF_SPECIES = { bearded: 'large', euro: 'large', leopard: 'small', crested: 'small' };
  var SIZE_LABEL = { large: '대형', small: '소형' };
  var SIZE_SPECIES = { large: '비어디드래곤 · 유로메스틱스', small: '레오파드게코 · 크레스티드게코' };

  /* 사업자 정보 (2025-09-10 사업자등록증 정본) */
  var BIZ = {
    corp: '(주)게코도니아',
    ceo: '이석진',
    bizNo: '894-81-02891',
    address: '서울특별시 강남구 언주로 627, 6층(논현동)',
    phone: '010-8103-6240',
    email: 'eunseok.ji@petkodonia.com'
  };

  /* 토스페이먼츠 연동 포인트 */
  var PAYMENT = {
    provider: 'tosspayments',
    integration: 'payment-window',                       /* 결제창형(구 결제위젯): widgets → setAmount → renderPaymentWindow → requestPayment */
    mode: 'test',                                        /* 'test' | 'live' */
    clientKey: 'test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm', /* 토스페이먼츠 공개 문서용 테스트 키(결제창형) — 라이브 시 live_gck_… */
    sdkUrl: 'https://js.tosspayments.com/v2/standard',   /* 토스페이먼츠 v2 표준 SDK */
    orderPrefix: 'HT-TEST',                              /* 라이브 전환 시 'HT' */
    confirmUrl: '',                                      /* 라이브 전환 시: Apps Script 승인 엔드포인트 */
    testNotice: '테스트 모드라 실제 승인·청구는 되지 않으며, 라이브 계약 완료 후 서버 승인(POST /v1/payments/confirm)과 시트 자동 반영이 연결됩니다.'
  };

  /* 호텔링 기준 경로(호스팅 위치와 무관하게 /hoteling/ 이후 상대경로 계산) */
  function hotelBase() {
    var p = location.pathname || '';
    var i = p.indexOf('/hoteling/');
    if (i >= 0) return location.origin + p.slice(0, i) + '/hoteling/';
    return location.origin + '/hoteling/';
  }

  window.HOTEL_CONFIG = {
    PROMO_VIDEO: PROMO_VIDEO,
    MAIL_ORDER_NO: MAIL_ORDER_NO,
    BIZ: BIZ,
    PAYMENT: PAYMENT,
    RATES: RATES,
    RATE_LABEL: RATE_LABEL,
    SIZE_OF_SPECIES: SIZE_OF_SPECIES,
    SIZE_LABEL: SIZE_LABEL,
    SIZE_SPECIES: SIZE_SPECIES,
    /** 체급별 1일 요금 — rateOf('leopard', 'general') → 15000 */
    rateOf: function (species, service) {
      var size = SIZE_OF_SPECIES[species] || 'large';
      return RATES[size][service === 'general' ? 'general' : 'special'];
    },
    hotelBase: hotelBase,
    /** 테스트 모드 여부 — 화면의 'TEST · 실결제 안 됨' 배지 표시 기준 */
    isTestPayment: function () { return this.PAYMENT.mode !== 'live'; }
  };

  /* 푸터의 통신판매업 신고번호 자리([data-mail-order-no]) 채우기 — 값이 있을 때만 노출 */
  function fillBiz() {
    if (!MAIL_ORDER_NO) return;
    var els = document.querySelectorAll('[data-mail-order-no]');
    for (var i = 0; i < els.length; i++) {
      els[i].textContent = '통신판매업 신고번호 ' + MAIL_ORDER_NO;
      els[i].hidden = false;
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fillBiz);
  else fillBiz();
})();
