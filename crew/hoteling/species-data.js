/* =====================================================================
   GECKODONIA HOTELING — 종별 데이터 (비어디드래곤 · 레오파드게코 · 크레스티드게코)
   ※ 모든 수치·문구는 게코도니아 파충류 호텔링 3종 원본 서식(계약서·3일 계획서·
     일일 케어시트)과 비어디드래곤 환경관리 A5 기준표에서 추출해 게코도니아 BX로
     다시 쓴 것입니다. 요금 단가는 3종 원본 docx 모두 동일합니다.
      · 케어호텔링(주력 · special) — 대형(비어디드래곤·유로메스틱스) 45,000원 / 소형(게코류) 25,000원
        입원치료·장기 관리가 필요한 아이 — 질환·회복기 개체 분리 관리, 추가 관찰 기록
      · 일반호텔링(건강한 아이 할인 · general) — 대형 25,000원 / 소형 15,000원
        아프지 않은 건강한 아이 — 개별 사육장 관리, 급수·급여, 배변 및 활동 관찰
      ※ hoteling/config.js 요금표(RATES)와 100% 동일하게 유지합니다.
   ===================================================================== */
(function () {
  'use strict';

  var SIZE_RATES = {
    large: { special: 45000, general: 25000 },
    small: { special: 25000, general: 15000 }
  };
  var RATE_LABEL = {
    special: { name: '케어호텔링', sub: '주력 · 입원치료·장기관리' },
    general: { name: '일반호텔링', sub: '건강한 아이 할인' }
  };
  var RATE_DESC = {
    general: '아프지 않은 건강한 아이 — 개별 사육장 관리, 급수·급여, 배변 및 활동 관찰',
    special: '입원치료·장기 관리가 필요한 아이 — 질환·회복기 개체 분리 관리, 추가 관찰 기록'
  };
  var SIZE_OF_SPECIES = { bearded: 'large', euro: 'large', leopard: 'small', crested: 'small' };
  var SIZE_LABEL = { large: '대형', small: '소형' };
  var SIZE_SPECIES = { large: '비어디드래곤 · 유로메스틱스', small: '레오파드게코 · 크레스티드게코' };

  /* 공통 돌봄 약정 문구 (원본 계약서 05조) */
  var CARE_COMMON = {
    health: '수탁자는 이상 행동이나 건강 문제가 나타나면 즉시 보호자에게 알리고 필요한 경우 동물병원으로 이송합니다. 진단과 치료는 수의사가 담당하며 진료비는 호텔링 요금과 별도입니다.',
    emergency: '보호자와 연락이 닿지 않고 지체하면 위험한 경우, 수탁자는 즉시 이송하고 아래 한도 내에서 응급진료를 요청할 수 있습니다. 추가 비용은 별도 동의를 받고, 조치 내용과 영수증을 전달합니다.',
    cost: '보호자는 사전에 동의한 진료비와 이송 실비를 부담합니다. 수탁자의 관리 소홀 등으로 손해가 발생한 경우에는 관계 법령에 따라 책임 있는 당사자가 배상합니다.',
    extend: '연장은 미리 합의합니다. 예정 시각에 보호자가 오지 않으면 수탁자는 돌봄을 계속하고 즉시 전화와 문자로 인수를 요청합니다. 연락이 닿지 않으면 인수 기한을 문자로 재통지하고, 기한이 지나면 관할 지자체에 문의해 적법한 절차를 따릅니다. 개체를 임의로 처분하지 않습니다.',
    privacy: '성명, 연락처와 서명은 계약 이행, 긴급 연락 및 정산에만 사용합니다. 목적을 달성하면 지체 없이 파기하며 법령에 따라 보존할 자료는 해당 기간 동안 분리 보관합니다.'
  };

  var DAILY_RULES = '물은 항상 두고 매일 갈아 줍니다. 전용 도구를 쓰고 관리 전후에는 손을 씻습니다. 먹지 않은 곤충은 급여 직후, 늦어도 30분 안에 모두 회수합니다. 특이사항은 보호자에게 즉시 알립니다.';
  var SHEET_FOOT = '건강 이상은 즉시 보호자에게 알리고 필요 시 병원으로 이송합니다. 먹이를 줬지만 전혀 먹지 않은 경우에만 섭취량을 0으로 씁니다.';
  var ENV_NOTE = '위 수치는 사육환경 참고값입니다. 건강 상태에 따라 수의사가 정한 조건이 있으면 우선 적용하고 아래에 적습니다.';
  var CHECKOUT_CHECK = ['마지막 배변과 식사 전달', '외관 비교', '지참품 반환', '정산 확인'];
  var CLOSE_CHECKS = ['배설물 확인 및 청소', '먹이 곤충 잔류 확인', '야간 온도·조명 설정', '문 잠금'];
  var NOTIFY_VIA = ['문자', '전화', '대면', '연락 시도'];

  var SPECIES = {

    /* =================================================================
       01  비어디드래곤
       ================================================================= */
    bearded: {
      id: 'bearded',
      name: '비어디드래곤',
      latin: 'Pogona vitticeps',
      short: '비어디',
      accent: '#F0A03C',
      ageUnits: ['개월', '세'],
      ageDefaultUnit: '세',
      size: 'large',
      rates: SIZE_RATES.large,
      rateDesc: RATE_DESC,

      /* ---- 계약서 01 : 위탁 개체 ---- */
      contract01: {
        lookLabel: '특이사항',
        lookPh: '외관상 특징, 기존 상처 등',
        lookOptions: null,
        lookOptionsKey: null,
        gripOptions: null
      },

      /* ---- 계약서 04 : 입실 시 건강 상태와 관리 요청 ---- */
      contract04: {
        foodLabel: '먹이 / 급여량',
        foodPh: '평소 채소 종류와 양, 곤충 종류·크기·수량·급여일',
        envFields: [
          { key: 'tempBask', label: '일광욕 지점', unit: '℃' },
          { key: 'tempCool', label: '서늘한 쪽', unit: '℃' }
        ],
        lightLabel: '평소 점등 시간',
        lightPh: '예: 08:00 – 20:00',
        bringPh: '지참품 · 요청 사항'
      },

      /* ---- 계약서 05 : 일상 관리 문구 ---- */
      dailyCare: '보호자는 최근 증상과 치료 이력, 평소 사육 조건을 알립니다. 수탁자는 개체를 분리해 관리하며 온도와 조명, 위생 상태를 점검하고 섭식과 배변, 행동 변화를 수시로 확인합니다.',

      /* ---- 계획서 ---- */
      plan: {
        dietLabel: '기본 식단',
        dietPh: '채소와 1회량 · 곤충 종류, 크기, 수량과 급여일',
        supplementLabel: '보충제 / 제한식',
        supplementPh: '제품과 사용 일정 · 피해야 할 식품',
        adapt: '온도조절기와 램프 보호망을 확인합니다. 물과 은신처를 마련하고 입실 전 급여 여부를 확인해 같은 식사를 두 번 주지 않습니다.',
        days: [
          { tag: '1일차 · 채소와 적응', feed: '성체 예시로 치커리와 로메인, 청경채를 섞고 파프리카와 당근은 조금씩 잘게 썰어 줍니다.', check: '일광욕대와 은신처 이용, 식욕, 움직임을 기록합니다.' },
          { tag: '2일차 · 곤충 급여일 확인', feed: '잎채소를 주고, 평소 곤충 급여일이면 먹이용 귀뚜라미를 한 마리씩 주며 관찰합니다.', check: '제공한 수와 섭취한 수를 적고 남은 곤충은 모두 회수합니다.' },
          { tag: '3일차 · 귀가 준비', feed: '첫날 잘 먹은 잎채소를 준비합니다. 보충제는 보호자와 합의한 일정과 양을 따릅니다.', check: '첫날과 식욕, 활동, 배변을 비교하고 귀가 후 첫 급여 시점을 정합니다.' }
        ],
        daysNote: '위 식단은 건강한 성체의 예시입니다. 성장기에는 보호자와 확인한 평소 곤충 급여 일정을 유지합니다.',
        envTemp: 'RSPCA 기준으로 개체가 앉는 높이의 일광욕 지점 38~42℃, 서늘한 쪽 22~26℃, 저온부 습도 30~40%를 참고합니다. 일광욕대 표면과 양쪽 공기 온도를 구분해 기록합니다.',
        envLight: '개체 등 높이의 자외선지수(UVI)는 일광욕 구역 3~5, 그늘 0을 참고합니다. 12시간 점등과 12시간 소등을 기본으로 하며 야간에는 20℃ 아래로 떨어지지 않게 합니다.',
        summaryRows: ['식사와 섭취량', '배변과 요산', '일광욕과 활동', '환경 조정', '보호자 연락'],
        abnormal: '건강이나 행동에 이상이 보이면 발견 시각과 증상을 기록하고 즉시 보호자에게 알립니다. 응급 시 파충류 진료 병원에 연락하고 이송합니다. 보호자와 연락이 닿지 않으면 계약서의 응급진료 약정을 따릅니다.',
        references: ['RSPCA 사육환경 안내', '영국 왕립수의대 사육 및 급여 지침', 'VCA 급여 안내']
      },

      /* ---- 일일 케어시트 ---- */
      care: {
        envCols: [
          { key: 'cool', label: '쿨존 공기', unit: '℃', ph: '24–26' },
          { key: 'solar', label: '솔라핫 표면', unit: '℃', ph: '40–42' },
          { key: 'base', label: '기본핫 공기', unit: '℃', ph: '32–35' },
          { key: 'humid', label: '쿨존 습도', unit: '%', ph: '30–40' }
        ],
        envRows: ['오전', '오후', '마감'],
        envNote: '솔라핫은 일광욕대 표면, 쿨존과 기본핫은 양쪽 공기 온도를 기록합니다.',
        envExtras: ['uvb', 'uvi'],
        feedCols: ['veg', 'insect'],
        feedPlanPh: '평소 식단, 오늘 급여할 먹이와 양, 보충제 일정',
        observe: [
          { key: 'obsA', label: '종별 관찰', type: 'multi', options: ['일광욕', '은신', '이동 관찰'] },
          { key: 'obsB', label: '입·코 분비물이나 호흡 변화', type: 'text', ph: '없음 / 관찰 내용' }
        ],
        dayPlans: {
          checkin: '이동 직후 상태, 마지막 식사와 배변, 지참품 확인. 중복 급여 방지.',
          day1: '성체 예시로 치커리, 로메인, 청경채에 파프리카와 당근을 소량 섞습니다.',
          day2: '평소 잎채소를 주고, 곤충 급여일이면 귀뚜라미를 주며 먹는 모습을 확인합니다.',
          day3: '잘 먹은 잎채소 위주로 준비하고, 첫날과 식욕·배변·활동을 비교합니다.',
          checkout: '마지막 섭취와 배변, 다음 식사, 지참품, 퇴실 시각과 정산 여부를 확인합니다.'
        }
      },

      /* ---- 종별 환경관리 가이드 (A5 가로 카드) ---- */
      env: {
        title: '비어디드래곤 호텔링 환경 관리',
        basedOn: '건강한 성체 기준',
        headline: { label: '주간 점등', value: '12시간', sub: '08:00 – 20:00' },
        tiles: [
          { k: '쿨존', v: '25', unit: '°C', sub: '공기 24–26°C', tone: 'cool' },
          { k: '솔라핫', v: '41', unit: '°C', sub: '표면 40–42°C', tone: 'hot' },
          { k: '기본핫', v: '33', unit: '°C', sub: '공기 32–35°C', tone: 'warm' }
        ],
        rows: [
          { icon: 'drop', label: '쿨존 습도', v: '35%', note: '주간 30–40% 유지' },
          { icon: 'sun', label: '자외선 지수', v: 'UVI 3–5', note: '바스킹 시 등 높이에서 측정 · 그늘 UVI 0' },
          { icon: 'moon', label: '야간 온도', v: '22°C', note: '20–24°C · 소등 후 필요 시 세라믹 히터 사용' }
        ],
        callout: {
          title: '41°C는 바스킹 스톤의 표면 온도',
          body: '적외선 온도계로 돌 표면을 확인한 뒤 램프 출력을 조절하세요. 공기 온도는 개체 높이에서 디지털 온도계로 재세요.'
        },
        footer: ['입실 전 사육장 온도가 안정됐는지 확인하세요.', '오전·오후·마감 시 구역별 온도와 습도를 기록하세요.'],
        sources: ['RSPCA 사육환경 안내', '비어디드래곤 환경관리 기준표']
      }
    },

    /* =================================================================
       02  레오파드게코
       ================================================================= */
    leopard: {
      id: 'leopard',
      name: '레오파드게코',
      latin: 'Eublepharis macularius',
      short: '레오파드',
      accent: '#E9C96A',
      ageUnits: ['개월', '세'],
      ageDefaultUnit: '세',
      size: 'small',
      rates: SIZE_RATES.small,
      rateDesc: RATE_DESC,

      /* A5 가로 카드 (crew/hoteling/cards/ · 크루앱·고객뷰 공용) */
      card: { env: 'leopard-env-a5.webp', feed: 'leopard-feed-a5.webp' },

      contract01: {
        lookLabel: '입실 시 외관',
        lookPh: '눈 주변과 발가락의 탈피 잔여물, 상처 등',
        lookOptions: null,
        lookOptionsKey: null,
        gripOptions: null,
        tailOptions: ['원래 꼬리', '재생 중 또는 재생됨', '탈락', '상처 있음'],
        tailLabel: '꼬리'
      },

      contract04: {
        foodLabel: '생먹이',
        foodKindLabel: '종류와 크기',
        foodKindPh: '예: 귀뚜라미 4령',
        perLabel: '1회',
        perUnit: '마리',
        weekUnit: '회',
        supplementNameLabel: '보충제 — 제품명',
        supplementNoteLabel: '급여량과 주기',
        envFields: [
          { key: 'warmTemp', label: '따뜻한 쪽', unit: '℃' },
          { key: 'coolTemp', label: '서늘한 쪽', unit: '℃' }
        ],
        hideLabel: '습식 은신처',
        hideOptions: ['사용', '미사용'],
        bringPh: '지참품 · 요청 사항'
      },

      dailyCare: '보호자는 최근 증상과 치료 이력, 평소 사육 조건을 알립니다. 수탁자는 개별 사육장의 온도와 습식 은신처, 조명 및 위생 상태를 점검하고 섭식과 배변, 탈피 상태와 행동 변화를 수시로 확인합니다.',

      plan: {
        dietLabel: '생먹이',
        dietPh: '곤충 종류와 크기 · 1회 __마리 · 급여 주기',
        supplementLabel: '보충제 / 제한식',
        supplementPh: '제품과 사용 일정 · 피해야 할 식품',
        adapt: '따뜻한 쪽과 서늘한 쪽에 각각 은신처를 놓고 별도의 습식 은신처를 준비합니다. 낮에는 억지로 꺼내지 말고 해가 질 무렵 활동과 먹이 반응을 확인합니다.',
        days: [
          { tag: '1일차 · 생먹이', feed: '평소 급여일이면 저녁에 익숙한 종류와 크기의 곤충을 줍니다.', check: '제공한 마릿수와 섭취·회수한 마릿수를 적고, 은신처 이동과 걸음걸이, 배변을 기록합니다.' },
          { tag: '2일차 · 배변 확인', feed: '전날 먹었다면 급여는 하루 쉽니다. 습식 은신처가 촉촉한지 확인하고 물만 갈아 줍니다.', check: '배변과 요산을 확인하고 눈과 발가락 주위 잔여 탈피를 살핍니다.' },
          { tag: '3일차 · 다음 급여', feed: '평소 급여일이면 익숙한 곤충을 제공합니다. 두 눈 간격보다 작은 곤충을 한 마리씩 주고 남으면 회수합니다.', check: '입실 때와 꼬리, 탈피, 활동을 비교해 변화가 있으면 보호자에게 알립니다.' }
        ],
        daysNote: '위 3일 예시는 건강한 성체 기준으로 주 2–3회 · 저녁 급여입니다. 유체와 성체는 급여 주기가 다릅니다. 보충제를 임의로 추가하지 않고, 남은 탈피 껍질을 잡아당기지 않습니다.',
        envTemp: '주간 쿨존 25℃(24–26℃), 주간 핫존 29℃(28–30℃), 야간 21℃(소등 후 확인)를 기준으로 합니다. 양쪽 공기 온도는 디지털 온도계로 확인합니다.',
        envLight: 'UVB는 핫존에서 개체의 등 높이로 UVI 0.7, 그늘은 UVI 0을 유지합니다. 열원은 온도조절기를 사용하고, 쿨존 습도 30–40%는 습식 은신처 밖에서 측정합니다.',
        envDayPh: '예: 쿨존 25℃ · 핫존 29℃',
        envNightPh: '예: 21℃ (소등 후 확인)',
        summaryRows: ['식사와 섭취량', '배변과 요산', '눈과 발가락 탈피', '환경 조정', '보호자 연락'],
        abnormal: '건강이나 행동에 이상이 보이면 발견 시각과 증상을 기록하고 즉시 보호자에게 알립니다. 응급 시 파충류 진료 병원에 연락하고 이송합니다. 보호자와 연락이 닿지 않으면 계약서의 응급진료 약정을 따릅니다.',
        references: ['RSPCA 사육환경 안내', '영국 왕립수의대 사육 및 급여 지침']
      },

      care: {
        envCols: [
          { key: 'cool', label: '저온부', unit: '℃', ph: '24–26' },
          { key: 'warm', label: '온열부', unit: '℃', ph: '28–30' },
          { key: 'floor', label: '바닥 표면', unit: '℃', ph: '' },
          { key: 'humid', label: '저온부 습도', unit: '%', ph: '30–40' }
        ],
        envRows: ['오전', '오후', '마감'],
        envNote: '온열부와 저온부는 같은 높이에서 확인합니다.',
        envExtras: ['hide', 'light'],
        hideOptions: ['촉촉함', '건조', '보완'],
        lightOptions: ['점등', '소등'],
        feedCols: ['insect', 'insectKind'],
        feedPlanPh: '곤충 급여일과 수량, 보충제, 습식 은신처 상태',
        observe: [
          { key: 'obsA', label: '눈과 발가락 잔여 탈피', type: 'single', options: ['없음', '있음'] },
          { key: 'obsB', label: '꼬리 상태', type: 'single', options: ['평소와 같음', '변화'] }
        ],
        dayPlans: {
          checkin: '이동 직후 상태, 마지막 식사와 배변, 지참품 확인. 중복 급여 방지.',
          day1: '평소 급여일이면 저녁에 익숙한 크기와 종류의 먹이 곤충을 줍니다. 쉬는 날이면 물만 교체합니다.',
          day2: '곤충 급여일과 보충제 사용일을 대조하고, 습식 은신처의 수분과 청결을 확인합니다.',
          day3: '마지막으로 먹은 곤충과 수량, 다음 급여일을 정리하고 입실 때와 변화를 비교합니다.',
          checkout: '마지막 섭취와 배변, 다음 급여 일정, 지참품, 퇴실 시각과 정산 여부를 확인합니다.'
        }
      },

      env: {
        title: '레오파드게코 호텔링 환경 관리',
        basedOn: '건강한 성체 기준',
        headline: { label: '점등 예시', value: '12시간', sub: '08:00 – 20:00' },
        tiles: [
          { k: '주간 쿨존', v: '25', unit: '°C', sub: '범위 24–26°C', tone: 'cool' },
          { k: '주간 핫존', v: '29', unit: '°C', sub: '범위 28–30°C', tone: 'hot' },
          { k: '야간 온도', v: '21', unit: '°C', sub: '소등 후 확인', tone: 'warm' }
        ],
        rows: [
          { icon: 'drop', label: '쿨존 습도', v: '30–40%', note: '습식 은신처 밖에서 측정' },
          { icon: 'sun', label: 'UVB', v: 'UVI 0.7', note: '핫존에서 개체의 등 높이로 측정 · 그늘은 UVI 0' },
          { icon: 'therm', label: '열원 관리', v: '온도조절기 사용', note: '양쪽 공기 온도를 디지털 온도계로 확인' }
        ],
        callout: {
          title: '은신처 세 곳 준비',
          body: '쿨존과 핫존에 하나씩 배치하세요. 습식 은신처는 따로 마련하세요. 안쪽은 촉촉하게 유지하세요.'
        },
        footer: ['입실 시 평소 온도와 탈피 상태를 확인하세요.', '매일 눈과 발가락에 탈피 껍질이 남았는지 보세요.'],
        sources: ['게코도니아 레오파드게코 환경관리 A5 카드']
      },

      /* ---- 급여계획 A5 카드 정본 (앱 표시·수치 확인용) ---- */
      feed: {
        title: '레오파드게코 호텔링 급여 계획',
        basedOn: '건강한 성체 기준',
        freq: '주 2–3회 · 저녁 급여',
        example: '3일 급여 예시',
        water: '식수는 매일 교체',
        days: [
          { k: '1일차', t: '생먹이', s: '평소 급여일이면 저녁에 곤충 급여' },
          { k: '2일차', t: '배변 확인', s: '전날 먹었다면 급여는 하루 쉬기' },
          { k: '3일차', t: '다음 급여', s: '평소 급여일이면 익숙한 곤충 제공' }
        ],
        rulesTitle: '생먹이 급여 수칙',
        rules: ['두 눈 간격보다 작은 곤충을 주세요.', '한 마리씩 주고 남으면 바로 빼세요.', '급여·섭취·회수한 마릿수를 적으세요.'],
        rows: [
          { label: '생먹이', v: '귀뚜라미·밀웜 등', note: '평소 먹던 종류와 크기로 준비' },
          { label: '사전 준비', v: '급여 24–48시간 전', note: '먹이곤충에 전용 사료 급여' },
          { label: '보충제', v: '칼슘·비타민', note: '기존 제품과 사용 일정 확인' }
        ],
        footer: ['입실 시 마지막 급여일과 평소 급여량을 확인하세요.', '퇴실 시 섭취량과 다음 급여일을 알려 주세요.']
      }
    },

    /* =================================================================
       03  크레스티드게코
       ================================================================= */
    crested: {
      id: 'crested',
      name: '크레스티드게코',
      latin: 'Correlophus ciliatus',
      short: '크레스티드',
      accent: '#B9C7A8',
      ageUnits: ['개월', '세'],
      ageDefaultUnit: '세',
      size: 'small',
      rates: SIZE_RATES.small,
      rateDesc: RATE_DESC,

      /* A5 가로 카드 (crew/hoteling/cards/ · 크루앱·고객뷰 공용) */
      card: { env: 'crested-env-a5.webp', feed: 'crested-feed-a5.webp' },

      contract01: {
        lookLabel: '입실 시 외관',
        lookPh: '피부와 발가락의 탈피 잔여물, 상처 등',
        tailLabel: '꼬리',
        tailOptions: ['있음', '없음', '일부 손상'],
        gripLabel: '발가락 부착력',
        gripOptions: ['평소와 같음', '변화 있음']
      },

      contract04: {
        foodLabel: '전용 사료',
        formulaNameLabel: '제품명',
        ratioLabel: '배합비(분말 대 물)',
        ratioUnit: '대',
        amountLabel: '1회량',
        weekUnit: '회',
        liveLabel: '생먹이',
        liveOptions: ['안 줌', '급여'],
        envFields: [
          { key: 'dayTemp', label: '낮', unit: '℃' },
          { key: 'nightTemp', label: '밤', unit: '℃' }
        ],
        humidLabel: '습도',
        humidUnit: '%',
        mistLabel: '분무 시각과 횟수',
        bringPh: '생먹이 종류와 수량, 지참품 등'
      },

      dailyCare: '보호자는 최근 증상과 치료 이력, 평소 사육 조건을 알립니다. 수탁자는 개별 사육장의 온습도와 등반 시설, 조명 및 위생 상태를 점검하고 섭식과 배변, 행동 변화를 수시로 확인합니다.',

      plan: {
        dietLabel: '전용 사료',
        dietPh: '제품명 · 분말과 물 __대 · 1회량 · 급여 주기',
        supplementLabel: '보충제 / 제한식',
        supplementPh: '제품과 사용 일정 · 피해야 할 식품',
        envDayPh: '예: 쿨존 22℃ · 일광욕 지점 27℃',
        envNightPh: '예: 20℃ (범위 18–20℃)',
        adapt: '세로로 이동할 수 있는 가지와 은신처, 급여대가 단단히 고정되어 있는지 봅니다. 꼬리를 잡지 않으며 평소 분무 시각과 생먹이 허용 여부를 확인합니다.',
        days: [
          { tag: '1일차 · 환경 적응', feed: '평소 급여일이면 저녁에 익숙한 전용 완전배합사료를 제품 안내에 맞게 갓 섞어 줍니다.', check: '가지와 은신처 이용, 발가락 부착력, 꼬리 상태를 관찰합니다.' },
          { tag: '2일차 · 섭취와 분무', feed: '아침에 먹은 흔적을 확인하고 잔식을 버립니다. 평소 곤충 급여일이고 동의가 있을 때만 생먹이를 줍니다.', check: '분무 전후 습도와 환기를 확인하고, 잎과 바닥에 고인 물을 점검합니다.' },
          { tag: '3일차 · 귀가 준비', feed: '사료 섭취 흔적과 배변을 기록합니다. 저녁까지 머물면 평소 일정에 따라 급여합니다.', check: '입실 시 꼬리와 발가락 상태를 비교하고 마지막 급여와 분무 시간을 인계합니다.' }
        ],
        daysNote: '평소 급여 간격은 2–3일 · 저녁 급여입니다. 먹은 양을 판단하기 어려우면 미확인으로 표시합니다. 꼬리 자절이나 출혈이 있으면 즉시 보호자와 병원에 연락합니다.',
        envTemp: '주간 쿨존 22℃(20–24℃), 상단 일광욕 지점 27℃(26–28℃), 야간 20℃(18–20℃)를 기준으로 합니다. 온도조절기를 사용하고 상하단 온도를 따로 확인하며 직사광선을 차단합니다.',
        envLight: '습도는 50–70%로, 분무 전후에 물이 직접 닿지 않는 곳에서 측정합니다. 저녁에 잎과 벽면에 분무하고 환기 후 습도가 내려가는지 확인하며 바닥에 고인 물은 닦습니다. UVB는 일광욕 지점에서 UVI 0.7, 그늘은 UVI 0입니다.',
        envTempLabel: '온도와 조명',
        envLightLabel: '습도와 분무',
        summaryRows: ['식사와 섭취량', '배변과 요산', '꼬리와 부착력', '환경 조정', '보호자 연락'],
        abnormal: '건강이나 행동에 이상이 보이면 발견 시각과 증상을 기록하고 즉시 보호자에게 알립니다. 응급 시 파충류 진료 병원에 연락하고 이송합니다. 보호자와 연락이 닿지 않으면 계약서의 응급진료 약정을 따릅니다.',
        references: ['RSPCA 사육환경 안내', '영국 왕립수의대 사육 및 급여 지침']
      },

      care: {
        envCols: [
          { key: 'cool', label: '서늘한 쪽', unit: '℃', ph: '20–24' },
          { key: 'warm', label: '상부 온열부', unit: '℃', ph: '26–28' },
          { key: 'act', label: '활동 높이', unit: '℃', ph: '' },
          { key: 'humid', label: '습도', unit: '%', ph: '50–70' }
        ],
        envRows: ['오전', '분무 전', '분무 후'],
        envNote: '',
        envExtras: ['mist'],
        mistChecks: ['환기 확인', '고인 물 제거', '등반 시설 고정 확인'],
        feedCols: ['formula', 'insect'],
        feedPlanPh: '평소 사료명과 배합비, 분무 시각, 곤충 급여 일정',
        observe: [
          { key: 'obsA', label: '꼬리', type: 'single', options: ['있음', '없음', '변화'] },
          { key: 'obsB', label: '부착력', type: 'single', options: ['평소와 같음', '변화', '미확인'] }
        ],
        dayPlans: {
          checkin: '이동 직후 상태, 마지막 급여와 배변, 분무 일정과 지참품 확인.',
          day1: '평소 급여일이면 저녁에 익숙한 전용 완전배합사료를 제품 안내에 맞게 갓 섞어 줍니다.',
          day2: '아침 섭취 흔적을 확인하고 잔식을 버립니다. 분무 전후 습도와 환기를 확인합니다.',
          day3: '사료 섭취 흔적과 배변을 기록하고 마지막 급여와 분무 시간을 정리합니다.',
          checkout: '마지막 급여와 분무 시간, 배변, 지참품, 퇴실 시각과 정산 여부를 확인합니다.'
        }
      },

      env: {
        title: '크레스티드게코 호텔링 환경 관리',
        basedOn: '건강한 성체 기준',
        headline: { label: '점등 예시', value: '12시간', sub: '08:00 – 20:00' },
        tiles: [
          { k: '주간 쿨존', v: '22', unit: '°C', sub: '범위 20–24°C', tone: 'cool' },
          { k: '상단 일광욕 지점', v: '27', unit: '°C', sub: '범위 26–28°C', tone: 'warm' },
          { k: '야간 온도', v: '20', unit: '°C', sub: '범위 18–20°C', tone: 'hot' }
        ],
        rows: [
          { icon: 'drop', label: '습도', v: '50–70%', note: '분무 전후에 물이 직접 닿지 않는 곳에서 측정' },
          { icon: 'sun', label: 'UVB', v: 'UVI 0.7', note: '일광욕 지점에서 측정 · 그늘은 UVI 0' },
          { icon: 'therm', label: '과열 예방', v: '직사광선 차단', note: '온도조절기 사용 · 상하단 온도 따로 확인' }
        ],
        callout: {
          title: '분무와 환기',
          body: '저녁에 잎과 벽면에 분무하세요. 환기 후 습도가 내려가는지 보세요. 바닥에 고인 물은 닦아 주세요.'
        },
        footer: ['입실 시 가지와 급여대가 단단히 고정됐는지 보세요.', '취급 시 꼬리를 잡지 말고 손으로 몸을 받쳐 주세요.'],
        sources: ['게코도니아 크레스티드게코 환경관리 A5 카드']
      },

      /* ---- 급여계획 A5 카드 정본 (앱 표시·수치 확인용) ---- */
      feed: {
        title: '크레스티드게코 호텔링 급여 계획',
        basedOn: '건강한 성체 기준',
        freq: '2–3일 간격 · 저녁 급여',
        example: '3일 급여 예시',
        water: '식수는 매일 교체',
        days: [
          { k: '1일차', t: '전용 사료', s: '평소 급여일이면 저녁에 갓 섞어 급여' },
          { k: '2일차', t: '아침 점검', s: '먹은 흔적을 확인하고 남은 사료는 폐기' },
          { k: '3일차', t: '다음 급여', s: '저녁까지 머물면 평소 일정대로 급여' }
        ],
        rulesTitle: '전용 사료 급여 수칙',
        rules: ['제품에 적힌 비율로 물을 섞으세요.', '고정된 급여대에 그릇을 놓으세요.', '다음 날 아침에 그릇을 씻으세요.'],
        rows: [
          { label: '주식', v: '완전배합사료(CGD)', note: '평소 먹던 제품으로 1회분만 혼합' },
          { label: '생먹이', v: '귀뚜라미', note: '보호자가 동의한 날만 급여 · 잔여 곤충 회수' },
          { label: '보충제', v: '칼슘·비타민', note: '완전배합사료에 임의로 섞지 않기' }
        ],
        footer: ['입실 시 제품명과 급여 주기, 1회 급여량을 확인하세요.', '퇴실 시 먹은 흔적과 마지막 급여 시각을 알려 주세요.']
      }
    }
  };

  /* 계약서 04조·일일 케어시트 공통 문구 */
  var COMMON = {
    rates: SIZE_RATES,
    rateDesc: RATE_DESC,
    rateLabel: RATE_LABEL,
    sizeOfSpecies: SIZE_OF_SPECIES,
    sizeLabel: SIZE_LABEL,
    sizeSpecies: SIZE_SPECIES,
    care: CARE_COMMON,
    dailyRules: DAILY_RULES,
    sheetFoot: SHEET_FOOT,
    envNote: ENV_NOTE,
    checkoutCheck: CHECKOUT_CHECK,
    closeChecks: CLOSE_CHECKS,
    notifyVia: NOTIFY_VIA
  };

  window.GD_HOTEL_SPECIES = SPECIES;
  window.GD_HOTEL_COMMON = COMMON;
  window.GD_HOTEL_ORDER = ['bearded', 'leopard', 'crested'];
})();
