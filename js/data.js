/* =========================================================================
   0. 엔진 설정값 · 샘플 프리셋 · 기준 사전 정의 (SSOT)
========================================================================= */
export const ANALYSIS_CONFIG = {
  DECAY_RATE: 0.2,
  TOP_BLOCK_LIMIT: 3,
  BUDGET_PERCENT: 100,
  PRODUCT_BASIS_TOLERANCE: 0.05,
  PEA_GRAIN_PROMOTION: {
    TARGET_RANK: 5,
    MAX_BLOCK_INDEX: 2,
    MIN_EXPLICIT_PCT: 15
  },
  LATE_RANK9_DAMPING: {
    TARGET_RANK: 9,
    MIN_BLOCK_INDEX: 1,
    MIN_POS_1BASED: 10,
    MULTIPLIER: 0.25
  },
  VERDICT_THRESHOLDS: {
    RECOMMEND_MAX: 3.40,
    OK_MAX: 5.50
  },
  FLAGS: {
    LOW_PROTEIN_MIN_POS: 6,
    HIGH_SUGAR_TOP_POS: 3,
    HIGH_SUGAR_TIERS: [1, 2],
    FREE_AMINO_SPIKING_MAX_POS: 9,
    HIDDEN_CARB_POS_THRESHOLD: 5
  },
  HIDDEN_CARB_THRESHOLDS: {
    LOW_MAX: 3,
    HIGH_MIN: 5
  },
  TOAST_DURATION_MS: 2200,
  INPUT_DEBOUNCE_MS: 180
};

export const TRUNCATION_PATTERNS = [
  /※/g,
  /(?:\/|\||•|\n)\s*[^,\n]*(?:함유|포함)/g,
  /알레르기/g,
  /제조시설/g,
  /이\s*제품은/g,
  /(?:^|[\s,/|•])\S*\s*함유(?=$|[\s.,/|•])/g
];

export const NON_PROTEIN_META_CONFIG = {
  emulsifiers: ['대두레시틴', '해바라기레시틴', '레시틴', '유화제', 'Lecithin'],
  originGeneral: ['국산', '외국산', '수입산', '국내산', '유럽산'],
  originCountries: [
    '미국', '스위스', '중국', '네덜란드', '프랑스', '캐나다', '독일',
    '뉴질랜드', '호주', '아일랜드', '덴마크', '벨기에', '영국', '인도', '브라질'
  ],
  allergenTags: ['우유', '대두']
};
export const SAMPLE_PRESETS = [
  {
    id: 1,
    label: '샘플 1 (블랜드 내부 % 정규화)',
    btnClass: 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 dark:bg-transparent dark:hover:bg-slate-800 dark:text-emerald-300 dark:border-emerald-500/70',
    text: '초코블랜드 50%[코코아분말, 분리유청단백 30%, 분리대두단백 30%], 에리스리톨, 아몬드분말',
    calc: { priceWon: '39000', totalWeight: '1000', unit: 'g', servingWeight: '30', servingProtein: '20' }
  },
  {
    id: 2,
    label: '샘플 2 (고당류·저함량 간식류)',
    btnClass: 'bg-orange-50 hover:bg-orange-100 text-orange-900 border border-orange-200 dark:bg-transparent dark:hover:bg-slate-800 dark:text-orange-300 dark:border-orange-500/70',
    text: '설탕, 물엿, 팜유, 코코아분말, 버터, 분리유청단백',
    calc: { priceWon: '18000', totalWeight: '600', unit: 'g', servingWeight: '50', servingProtein: '10' }
  },
  {
    id: 3,
    label: '샘플 3 (유리아미노산 스파이킹 의심)',
    btnClass: 'bg-rose-50 hover:bg-rose-100 text-rose-900 border border-rose-200 dark:bg-transparent dark:hover:bg-slate-800 dark:text-rose-300 dark:border-rose-500/70',
    text: '분리유청단백(WPI90, 우유 함유), L-Glutamine, 타우린, 카제인나트륨, 탈지분유, 코코아분말, 아세설팜칼륨 / 우유, 대두 함유 ※ 이 제품은 알류, 밀, 땅콩을 사용한 제품과 같은 제조시설에서 제조',
    calc: { priceWon: '42000', totalWeight: '2000', unit: 'g', servingWeight: '30', servingProtein: '25' }
  }
];

export const SUGAR_MASK_KEYWORDS = [
  '저항성전분', '저항성옥수수전분', '저항성타피오카전분', '저항성감자전분',
  '저항성밀전분', '저항성쌀전분', 'Resistant Starch'
];

export const SUGAR_MASK_PATTERNS = [
  /저항성\s*[가-힣A-Za-z0-9-]*전분/gi,
  /(?<![A-Za-z])Resistant\s+[A-Za-z\s-]*Starch(?![A-Za-z])/gi
];

export const PROTEIN_MASK_KEYWORDS = [
  '카제인나트륨', '탈지분유', '전지분유'
];

export const PROTEIN_MASK_PATTERNS = [
  /(?:L[-\s]?)?글루타민산(?:나트륨|칼륨|칼슘)?/gi
];

export const SUGAR_TIER_META = {
  1: {
    label: '1그룹 · 당류 미표시 · 혈당 영향',
    shortLabel: '1그룹 · 숨은 혈당 주의',
    summaryLabel: '1그룹(당류 미표시·혈당 영향)',
    refTextCls: 'text-rose-700 dark:text-rose-300',
    badgeCls: 'bg-rose-100 text-rose-800 dark:bg-transparent dark:text-rose-300',
    tableRowCls: 'text-rose-800 bg-rose-50/40 dark:text-rose-300 dark:bg-transparent',
    highlightCls: 'px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 dark:bg-transparent dark:text-rose-300 dark:border-rose-500/70 font-semibold mx-0.5',
    cardPalette: { fg: '#9F1239', bg: '#FFF1F2', border: '#FECDD3' },
    desc: "영양성분표 '당류(g)'에 집계되지 않더라도 총 탄수화물에 포함되어 혈당이나 칼로리에 영향을 줄 수 있으므로 원재료 순서와 함께 고려가 필요한 다당류·당알코올·올리고당"
  },
  2: {
    label: '2그룹 · 당류 표시',
    shortLabel: '2그룹 · 당류 표시',
    summaryLabel: '2그룹(당류 표시)',
    refTextCls: 'text-orange-700 dark:text-orange-300',
    badgeCls: 'bg-orange-100 text-orange-800 dark:bg-transparent dark:text-orange-300',
    tableRowCls: 'text-orange-800 bg-orange-50/40 dark:text-orange-300 dark:bg-transparent',
    highlightCls: 'px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200 dark:bg-transparent dark:text-orange-300 dark:border-orange-500/70 font-semibold mx-0.5',
    cardPalette: { fg: '#9A3412', bg: '#FFF7ED', border: '#FED7AA' },
    desc: "식약처 영양성분표 '당류(g)'에 직접 표기되는 단당류·이당류 및 시럽·과즙류 (앞순위 배합 시 1회 당류 함량을 함께 고려)"
  },
  3: {
    label: '3그룹 · 대체감미료',
    shortLabel: '3그룹 · 대체감미료',
    summaryLabel: '3그룹(대체감미료)',
    refTextCls: 'text-emerald-700 dark:text-emerald-300',
    badgeCls: 'bg-emerald-100 text-emerald-800 dark:bg-transparent dark:text-emerald-300',
    tableRowCls: 'text-emerald-800 bg-emerald-50/40 dark:text-emerald-300 dark:bg-transparent',
    highlightCls: 'px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-transparent dark:text-emerald-300 dark:border-emerald-500/70 font-semibold mx-0.5',
    cardPalette: { fg: '#065F46', bg: '#ECFDF5', border: '#A7F3D0' },
    desc: '혈당 및 인슐린 반응 영향이 적은 편으로 알려진 저칼로리·무칼로리 대체감미료 (개인별 소화 민감도 등은 별도 고려)'
  }
};

export const PROTEIN_RANK_META = {
  1: {
    group: '유청단백 (Whey)',
    note: 'DIAAS 1.09 내외 · 류신 밀도 최고 · 흡수 속도 우수'
  },
  2: {
    group: '우유·카제인 (Milk/Casein)',
    note: '완전 단백질 · 지속적 아미노산 공급'
  },
  3: {
    group: '난백·동물성',
    note: '지방·유당 부담이 적은 고순도 완전 단백질'
  },
  4: {
    group: '대두단백 (Soy)',
    note: '식물성 대표 완전 단백질 · DIAAS 약 0.90'
  },
  5: {
    group: '완두 + 곡물 보완 조합',
    isDynamicPromotion: true
  },
  6: {
    group: '단독 완두단백 (Pea)',
    note: '라이신은 풍부하나 메티오닌이 부족한 제한 아미노산 한계'
  },
  7: {
    group: '곡물·견과·글루텐·모호 표기',
    note: '라이신 결핍 또는 원료 출처 불명확'
  },
  8: {
    group: '저순도 유청분말',
    note: '단백질 순도가 낮고 유당 함량이 높음'
  },
  9: {
    group: '9A 구조단백 / 9B 유리아미노산',
    note: '트립토판 결핍(근합성 극저) 및 질소 스파이킹 주의 대상'
  }
};

export const SUGAR_DB = [
  // Tier 1: 당류 미표시 · 혈당 영향 (다당류·전분·당알코올·올리고당)
  {"tier": 1, "name": "말토덱스트린", "aliases": ["말토덱스트린", "말토덱스트린분말", "Maltodextrin"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / '난소화성말토덱스트린' 우선 제외 필수"},
  {"tier": 1, "name": "덱스트린", "aliases": ["덱스트린", "백색덱스트린", "황색덱스트린", "Dextrin"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / '난소화성말토덱스트린', '말토덱스트린', '사이클로덱스트린' 제외 필수"},
  {"tier": 1, "name": "가수분해전분", "aliases": ["가수분해전분", "전분가수분해물", "효소분해전분", "Hydrolyzed Starch"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / 공전 단독명 없음(수입품 번역 표기 대응)"},
  {"tier": 1, "name": "옥수수시럽고형분", "aliases": ["옥수수시럽고형분", "콘시럽고형분", "옥수수시럽분말", "콘시럽분말", "Corn Syrup Solids"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / 부분 회피(단·이당류 분획 표기, 다당류 분획 미표기)"},
  {"tier": 1, "name": "포도당시럽분말", "aliases": ["포도당시럽분말", "포도당시럽고형분", "글루코스시럽분말", "Glucose Syrup Powder", "Dried Glucose Syrup"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / 부분 회피(단·이당류 분획 표기, 다당류 분획 미표기)"},
  {"tier": 1, "name": "타피오카시럽고형분", "aliases": ["타피오카시럽고형분", "타피오카시럽분말", "Tapioca Syrup Solids"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / 부분 회피 원료"},
  {"tier": 1, "name": "쌀시럽고형분", "aliases": ["쌀시럽고형분", "현미시럽고형분", "쌀시럽분말", "현미시럽분말", "Rice Syrup Solids", "Brown Rice Syrup Solids"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / 부분 회피 원료"},
  {"tier": 1, "name": "이소말토올리고당", "aliases": ["이소말토올리고당", "이소말토올리고당분말", "이소말토올리고당시럽", "IMO분말", "Isomaltooligosaccharide", "IMO"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / 부분 회피, 라벨에 '올리고당' 단독 표기 시 별도 확인 필요"},
  {"tier": 1, "name": "말토올리고당", "aliases": ["말토올리고당", "맥아올리고당", "말토올리고당분말", "Maltooligosaccharide"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / 부분 회피 원료"},
  {"tier": 1, "name": "올리고당류(종류 미특정)", "aliases": ["올리고파우더", "올리고당파우더", "올리고당분말", "올리고당류", "올리고당", "Oligo Powder", "Oligosaccharide Powder", "Oligosaccharide"], "highGlycemic": true, "hiddenCarbSource": true, "needsCheck": true, "parsingNote": "종류 확인 필요(모호군) / 단독 '올리고당·올리고파우더'는 소화성(IMO)이거나 말토덱스트린 부형제 혼합 가능성이 있어 괄호·제조사 표기(FOS/IMO) 확인 권장"},
  {"tier": 1, "name": "사이클로덱스트린", "aliases": ["사이클로덱스트린", "시클로덱스트린", "사이클로덱스트린시럽", "γ-사이클로덱스트린", "감마사이클로덱스트린", "Cyclodextrin", "Gamma-Cyclodextrin"], "highGlycemic": true, "hiddenCarbSource": true, "needsCheck": true, "parsingNote": "확인 필요(모호군) / 공전상 α·β·γ 미구분(γ형만 소화성 고혈당, α·β형은 난소화성)"},
  {"tier": 1, "name": "알파화전분", "aliases": ["알파화전분", "호화전분", "젤라틴화전분", "알파콘스타치", "알파옥수수전분", "Pregelatinized Starch"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / 일반 전분 대비 소화·흡수 속도 빠름"},
  {"tier": 1, "name": "변성전분", "aliases": ["변성전분", "아세틸아디핀산이전분", "히드록시프로필인산이전분", "히드록시프로필전분", "아세틸인산이전분", "인산화인산이전분", "옥테닐호박산나트륨전분", "산화전분", "초산전분", "인산이전분", "인산일전분", "산처리전분", "표백전분", "Modified Starch"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / 대표명 및 개별 화학명 모두 매칭, '저항성전분' 제외"},
  {"tier": 1, "name": "정제전분", "aliases": ["옥수수전분", "타피오카전분", "감자전분", "고구마전분", "밀전분", "쌀전분", "완두전분", "콘스타치", "Corn Starch", "Tapioca Starch", "Potato Starch", "Wheat Starch"], "highGlycemic": true, "hiddenCarbSource": true, "parsingNote": "혈당 주의 배지 표시 / '저항성*전분' 패턴 우선 제외 필수"},
  {"tier": 1, "name": "타피오카섬유(확인 필요)", "aliases": ["가용성타피오카섬유", "타피오카섬유", "Soluble Tapioca Fiber", "Tapioca Fiber"], "highGlycemic": true, "hiddenCarbSource": true, "needsCheck": true, "parsingNote": "종류 확인 필요(모호군) / 해외 프로틴바의 '타피오카섬유'는 소화성 IMO(이소말토올리고당)로 제조된 경우가 있어 원료 규격 확인 권장"},
  {"tier": 1, "name": "말티톨", "aliases": ["말티톨", "결정말티톨", "Maltitol"], "highGlycemic": true, "parsingNote": "혈당 주의 배지 표시 / '말티톨시럽', '말티톨액'보다 후순위 매칭"},
  {"tier": 1, "name": "말티톨시럽", "aliases": ["말티톨시럽", "말티톨액", "환원맥아당물엿", "Maltitol Syrup"], "highGlycemic": true, "parsingNote": "혈당 주의 배지 표시 / '말티톨'보다 우선 매칭(긴 문자열 우선)"},
  {"tier": 1, "name": "폴리글리시톨시럽", "aliases": ["폴리글리시톨시럽", "폴리글리시톨액", "폴리글리시톨", "환원물엿", "환원전분당화물", "환원전분가수분해물", "Polyglycitol Syrup"], "highGlycemic": true, "parsingNote": "혈당 주의 배지 표시 / 국내 라벨에서 '폴리글리시톨액' 표기 빈도 높음"},
  {"tier": 1, "name": "이소말트", "aliases": ["이소말트", "환원팔라티노스", "Isomalt"], "highGlycemic": false, "parsingNote": "중·저혈당 당알코올(다량 섭취 주의) / '이소말토올리고당', '이소말툴로스' 제외"},
  {"tier": 1, "name": "자일리톨", "aliases": ["자일리톨", "Xylitol"], "highGlycemic": false, "parsingNote": "중·저혈당 당알코올 / 법적 당류인 'D-자일로스'와 혼동 주의"},
  {"tier": 1, "name": "D-소비톨액", "aliases": ["D-소비톨액", "소비톨액", "D-솔비톨액", "솔비톨액", "D-Sorbitol Solution", "Sorbitol Solution"], "highGlycemic": false, "parsingNote": "중·저혈당 당알코올 / 'D-소비톨'보다 우선 매칭, 'D-' 생략 간략명 허용"},
  {"tier": 1, "name": "D-소비톨", "aliases": ["D-소비톨", "소비톨", "D-솔비톨", "솔비톨", "D-Sorbitol", "Sorbitol"], "highGlycemic": false, "parsingNote": "중·저혈당 당알코올 / 'D-소비톨액' 제외, 'D-' 생략 간략명 허용"},
  {"tier": 1, "name": "락티톨", "aliases": ["락티톨", "Lactitol"], "highGlycemic": false, "parsingNote": "중·저혈당 당알코올 / 법적 당류인 '락토오스(유당)'와 혼동 주의"},
  {"tier": 1, "name": "D-만니톨", "aliases": ["D-만니톨", "만니톨", "D-Mannitol", "Mannitol"], "highGlycemic": false, "parsingNote": "중·저혈당 당알코올 / 'D-' 생략 간략명 허용"},

  // Tier 2: 당류 표시 (식약처 영양성분표 당류 정식 합산 대상)
  {"tier": 2, "name": "설탕", "aliases": ["설탕", "백설탕", "갈색설탕", "정백당", "사탕수수원당", "원당분말", "원당", "비정제사탕수수당", "사탕수수당", "코코넛꽃즙시럽", "코코넛넥타", "코코넛슈가", "야자당", "자당", "Sugar", "Sucrose", "Cane Sugar", "Coconut Sugar"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상"},
  {"tier": 2, "name": "포도당", "aliases": ["포도당", "결정포도당", "함수결정포도당", "무수결정포도당", "글루코스", "덱스트로스", "Glucose", "Dextrose"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상 / '포도당시럽분말'과 구분 매칭"},
  {"tier": 2, "name": "과당", "aliases": ["과당", "결정과당", "액상과당", "기타과당", "고과당옥수수시럽", "프럭토스", "Fructose", "High Fructose Corn Syrup", "HFCS"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상 / 액상·기타과당은 포도당 혼합으로 혈당 상승 큼"},
  {"tier": 2, "name": "맥아당", "aliases": ["맥아당", "말토오스", "말토스", "Maltose"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상 / '말토덱스트린', '말토올리고당'과 구분"},
  {"tier": 2, "name": "유당", "aliases": ["유당", "락토오스", "락토스", "Lactose"], "highGlycemic": false, "parsingNote": "법적 당류 정식 합산 대상 / 중·저 GI 이당류, '락티톨'과 혼동 주의"},
  {"tier": 2, "name": "전화당", "aliases": ["전화당", "전화당시럽", "Invert Sugar", "Inverted Sugar Syrup"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상"},
  {"tier": 2, "name": "갈락토오스", "aliases": ["갈락토오스", "갈락토스", "Galactose"], "highGlycemic": false, "parsingNote": "법적 당류 정식 합산 대상 / '갈락토올리고당'과 구분"},
  {"tier": 2, "name": "물엿", "aliases": ["물엿", "옥수수물엿", "쌀물엿", "Starch Syrup", "Corn Syrup"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상 / '환원물엿', '환원맥아당물엿' 제외 필수"},
  {"tier": 2, "name": "조청", "aliases": ["조청", "쌀조청", "현미조청", "현미시럽", "쌀시럽", "Grain Syrup", "Brown Rice Syrup", "Rice Syrup"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상"},
  {"tier": 2, "name": "벌꿀", "aliases": ["벌꿀", "꿀", "사양벌꿀", "아카시아꿀", "Honey"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상"},
  {"tier": 2, "name": "메이플시럽", "aliases": ["메이플시럽", "단풍나무시럽", "Maple Syrup"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상"},
  {"tier": 2, "name": "아가베시럽", "aliases": ["아가베시럽", "아가베넥타", "Agave Syrup", "Agave Nectar"], "highGlycemic": false, "parsingNote": "법적 당류 정식 합산 대상 / 과당 비율이 높아 GI는 낮으나 당류 함량 높음"},
  {"tier": 2, "name": "대추야자시럽", "aliases": ["대추야자시럽", "데이츠시럽", "Date Syrup"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상"},
  {"tier": 2, "name": "당밀", "aliases": ["당밀", "몰라세스", "사탕수수당밀", "Molasses"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상"},
  {"tier": 2, "name": "과일농축액", "aliases": ["과일농축액", "사과농축액", "배농축액", "포도농축액", "화이트그레이프농축액", "백포도농축액", "Fruit Juice Concentrate", "Apple Juice Concentrate"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상 / '무설탕' 마케팅 제품에 자주 사용됨"},
  {"tier": 2, "name": "연유", "aliases": ["연유", "가당연유", "전지연유", "Sweetened Condensed Milk", "Condensed Milk"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상 / 설탕 및 유당 함유"},
  {"tier": 2, "name": "탈지분유", "aliases": ["탈지분유", "전지분유", "혼합분유", "Skim Milk Powder", "Whole Milk Powder"], "highGlycemic": false, "parsingNote": "법적 당류 정식 합산 대상 / 유당 성분으로 인해 영양성분표 당류에 집계"},
  {"tier": 2, "name": "타가토스", "aliases": ["타가토스", "D-타가토스", "D-Tagatose", "Tagatose"], "highGlycemic": false, "parsingNote": "저혈당 기능성 당이나 식약처 기준 법적 당류 포함(알룰로스만 예외)"},
  {"tier": 2, "name": "팔라티노스", "aliases": ["팔라티노스", "이소말툴로스", "이소말툴로오스", "Palatinose", "Isomaltulose"], "highGlycemic": false, "parsingNote": "완만한 혈당 상승 기능성 이당류이나 법적 당류 포함 / '환원팔라티노스' 제외"},
  {"tier": 2, "name": "트레할로스", "aliases": ["트레할로스", "트레할로오스", "Trehalose"], "highGlycemic": true, "parsingNote": "법적 당류 정식 합산 대상 / 포도당 2분자 결합 이당류"},
  {"tier": 2, "name": "D-자일로스", "aliases": ["D-자일로스", "자일로스", "자일로스설탕", "D-Xylose", "Xylose"], "highGlycemic": false, "parsingNote": "법적 당류 정식 합산 대상 / 당알코올인 '자일리톨'과 혼동 주의"},

  // Tier 3: 대체감미료 · 난소화성 식이섬유
  {"tier": 3, "name": "알룰로스", "aliases": ["알룰로스", "알룰로스액", "결정알룰로스", "알룰로오스", "사이코스", "Allulose", "D-Allulose", "D-Psicose"], "highGlycemic": false, "parsingNote": "단당류이나 식약처 법적 당류 표기 제외 / 혈당 영향 미미"},
  {"tier": 3, "name": "에리스리톨", "aliases": ["에리스리톨", "에리트리톨", "Erythritol"], "highGlycemic": false, "parsingNote": "무열량·무혈당 당알코올 / 법적 당류 제외"},
  {"tier": 3, "name": "스테비올배당체", "aliases": ["스테비올배당체", "스테비아추출물", "스테비아", "레바우디오사이드A", "Steviol Glycosides", "Stevia Extract"], "highGlycemic": false, "parsingNote": "천연 유래 고감미도 감미료 / '효소처리스테비아'와 별도 공식 품목"},
  {"tier": 3, "name": "효소처리스테비아", "aliases": ["효소처리스테비아", "Enzymatically Modified Stevia", "Glucosyl Stevia"], "highGlycemic": false, "parsingNote": "식약처 식품첨가물공전 별도 공식 품목명 / 혈당 영향 미미"},
  {"tier": 3, "name": "나한과추출물", "aliases": ["나한과추출물", "나한과추출분말", "나한과농축액", "몽크프루트추출물", "Monk Fruit Extract", "Luo Han Guo Extract"], "highGlycemic": false, "parsingNote": "천연 유래 고감미도 감미료 / 혈당 영향 미미"},
  {"tier": 3, "name": "글리시리진산이나트륨", "aliases": ["글리시리진산이나트륨", "감초추출물", "효소처리지감초", "Disodium Glycyrrhizinate", "Licorice Extract"], "highGlycemic": false, "parsingNote": "천연 유래 고감미도 감미료 / 혈당 영향 미미"},
  {"tier": 3, "name": "토마틴", "aliases": ["토마틴", "소마틴", "Thaumatin"], "highGlycemic": false, "parsingNote": "천연 유래 단백질 감미료 / 혈당 영향 미미"},
  {"tier": 3, "name": "수크랄로스", "aliases": ["수크랄로스", "Sucralose"], "highGlycemic": false, "parsingNote": "합성 고감미도 감미료 / 혈당 영향 미미"},
  {"tier": 3, "name": "아세설팜칼륨", "aliases": ["아세설팜칼륨", "아세설팜K", "아세설팜케이", "Acesulfame Potassium", "Acesulfame K"], "highGlycemic": false, "parsingNote": "합성 고감미도 감미료 / 혈당 영향 미미"},
  {"tier": 3, "name": "아스파탐", "aliases": ["아스파탐", "Aspartame"], "highGlycemic": false, "parsingNote": "합성 고감미도 감미료 / 페닐알라닌 함유 표시 대상"},
  {"tier": 3, "name": "사카린나트륨", "aliases": ["사카린나트륨", "사카린", "Sodium Saccharin", "Saccharin Sodium"], "highGlycemic": false, "parsingNote": "합성 고감미도 감미료 / 혈당 영향 미미"},
  {"tier": 3, "name": "네오탐", "aliases": ["네오탐", "Neotame"], "highGlycemic": false, "parsingNote": "합성 고감미도 감미료 / 혈당 영향 미미"},
  {"tier": 3, "name": "어드밴탐", "aliases": ["어드밴탐", "어드반탐", "Advantame"], "highGlycemic": false, "parsingNote": "합성 고감미도 감미료 / 혈당 영향 미미"},
  {"tier": 3, "name": "프락토올리고당", "aliases": ["프락토올리고당", "프럭토올리고당", "프락토올리고당분말", "프럭토올리고당분말", "프락토올리고당시럽", "Fructooligosaccharide", "FOS"], "highGlycemic": false, "parsingNote": "난소화성 식이섬유 / 순수 성분 기준 혈당 영향 미미(시럽형 잔류당 확인 필요)"},
  {"tier": 3, "name": "갈락토올리고당", "aliases": ["갈락토올리고당", "갈락토올리고당분말", "Galactooligosaccharide", "GOS"], "highGlycemic": false, "parsingNote": "난소화성 식이섬유 / 순수 성분 기준 혈당 영향 미미(시럽형 잔류당 확인 필요)"},
  {"tier": 3, "name": "자일로올리고당", "aliases": ["자일로올리고당", "자일로올리고당분말", "Xylooligosaccharide", "XOS"], "highGlycemic": false, "parsingNote": "난소화성 식이섬유 / 순수 성분 기준 혈당 영향 미미"},
  {"tier": 3, "name": "폴리덱스트로스", "aliases": ["폴리덱스트로스", "Polydextrose"], "highGlycemic": false, "parsingNote": "합성 수용성 식이섬유 / '덱스트린'보다 우선 매칭 필수"},
  {"tier": 3, "name": "난소화성말토덱스트린", "aliases": ["난소화성말토덱스트린", "화이바솔", "Indigestible Maltodextrin", "Resistant Maltodextrin"], "highGlycemic": false, "parsingNote": "수용성 식이섬유 / '말토덱스트린', '덱스트린'보다 최우선 매칭 필수"},
  {"tier": 3, "name": "이눌린(치커리식이섬유)", "aliases": ["치커리식이섬유", "치커리뿌리추출물", "이눌린", "Inulin", "Chicory Root Fiber"], "highGlycemic": false, "parsingNote": "수용성 식이섬유 / 혈당 영향 미미(과량 섭취 시 복부 팽만 주의)"},
  {"tier": 3, "name": "가용성옥수수섬유", "aliases": ["가용성옥수수섬유", "수용성옥수수섬유", "Soluble Corn Fiber", "SCF"], "highGlycemic": false, "parsingNote": "난소화성 수용성 식이섬유 / 혈당 영향 미미"}
];

export const PROTEIN_DB = [
  // 1위: 유청단백
  { rank: 1, canonical: '분리유청단백', aliases: ['분리유청단백분말', '분리유청단백질', '분리유청단백', '유청단백분리물', 'Whey Protein Isolate', 'WPI90', 'WPI-90', 'WPI85', 'WPI'] },
  { rank: 1, canonical: '가수분해유청단백', aliases: ['가수분해유청단백분말', '가수분해유청단백', '유청단백가수분해물', 'Whey Protein Hydrolysate', 'Hydrolyzed Whey Protein', 'WPH80', 'WPH-80', 'WPH'] },
  { rank: 1, canonical: '농축유청단백', aliases: ['농축유청단백분말', '농축유청단백질', '농축유청단백', '유청단백농축물', 'Whey Protein Concentrate', 'WPC80', 'WPC-80', 'WPC70', 'WPC'] },
  { rank: 1, canonical: '유청단백', aliases: ['유청단백크리스프', '유청단백분말', '유청단백질', '유청단백', 'Whey Protein'] },

  // 2위: 우유·카제인
  { rank: 2, canonical: '분리우유단백', aliases: ['분리우유단백분말', '분리우유단백', '우유단백분리물', 'Milk Protein Isolate', 'MPI85', 'MPI'] },
  { rank: 2, canonical: '농축우유단백', aliases: ['농축우유단백분말', '농축우유단백', '우유단백농축물', 'Milk Protein Concentrate', 'MPC85', 'MPC80', 'MPC'] },
  { rank: 2, canonical: '미셀라카제인', aliases: ['미셀라카제인', 'Micellar Casein'] },
  { rank: 2, canonical: '카제인단백', aliases: ['카제인칼슘', '카제인단백', '카제인', 'Calcium Caseinate', 'Casein'] },
  { rank: 2, canonical: '우유단백', aliases: ['우유단백분말', '우유단백', '유단백분말', '유단백', 'Milk Protein'] },

  // 3위: 난백·동물성
  { rank: 3, canonical: '난백단백', aliases: ['계란흰자단백', '난백단백', '난백분말', '건조난백', '알부민', 'Egg White Protein', 'Egg Albumin'] },
  { rank: 3, canonical: '소고기단백', aliases: ['소고기단백', 'Beef Protein Isolate', 'Beef Protein'] },
  { rank: 3, canonical: '닭가슴살단백', aliases: ['분리닭가슴살단백', '닭가슴살단백분말', '닭가슴살단백', '닭가슴살분말', 'Chicken Breast Protein', 'Chicken Protein'] },

  // 4위: 대두단백
  { rank: 4, canonical: '분리대두단백', aliases: ['분리대두단백분말', '분리대두단백질', '분리대두단백', '대두단백분리물', 'Soy Protein Isolate', 'Isolated Soy Protein', 'ISP90', 'ISP-90', 'ISP'] },
  { rank: 4, canonical: '농축대두단백', aliases: ['농축대두단백분말', '농축대두단백', '대두단백농축물', 'Soy Protein Concentrate', 'SPC'] },
  { rank: 4, canonical: '대두단백', aliases: ['대두단백크리스프', '대두단백너겟', '대두단백분말', '대두단백', 'Soy Protein'] },
  { rank: 4, canonical: '효모단백', aliases: ['효모단백분말', '효모단백', 'Yeast Protein'] },

  // 6위: 단독 완두
  { rank: 6, canonical: '분리완두단백', aliases: ['분리완두단백분말', '분리완두단백', '완두단백분말', '완두단백', 'Pea Protein Isolate', 'Pea Protein'], tag: 'pea' },
  { rank: 6, canonical: '병아리콩단백', aliases: ['병아리콩단백분말', '병아리콩단백', 'Chickpea Protein'], tag: 'pea' },
  { rank: 6, canonical: '파바빈단백', aliases: ['분리파바빈단백', '파바빈단백분말', '파바빈단백', '잠두단백분말', '잠두단백', 'Fava Bean Protein', 'Faba Bean Protein'], tag: 'pea' },

  // 7위: 곡물·견과·글루텐·모호 표기 (특정 제품/맛 하드코딩 제외)
  { rank: 7, canonical: '쌀단백', aliases: ['쌀단백분말', '현미단백분말', '현미단백', '쌀단백', 'Brown Rice Protein', 'Rice Protein'], tag: 'grain' },
  { rank: 7, canonical: '귀리단백', aliases: ['귀리단백분말', '귀리단백', 'Oat Protein'], tag: 'grain' },
  { rank: 7, canonical: '햄프단백', aliases: ['햄프씨드단백', '햄프단백', 'Hemp Protein'] },
  { rank: 7, canonical: '호박씨단백', aliases: ['호박씨단백', 'Pumpkin Seed Protein'] },
  { rank: 7, canonical: '아몬드단백', aliases: ['아몬드단백분말', '아몬드단백', 'Almond Protein'] },
  { rank: 7, canonical: '밀글루텐', aliases: ['활성밀글루텐', '밀글루텐', '밀단백', 'Wheat Gluten', 'Vital Wheat Gluten'] },
  { rank: 7, canonical: '복합단백', aliases: ['단백질혼합분말', '단백질블랜드', '복합식물성단백', '식물성단백', '복합단백', '혼합단백'], ambiguous: true, uiTag: '출처 불명확' },

  // 8위: 저순도 유청분말
  { rank: 8, canonical: '유청분말', aliases: ['탈염유청분말', '스위트유청분말', '유청분말', 'Sweet Whey Powder', 'Whey Powder'], uiTag: '저순도·유당 주의' },

  // 9위: 9A 구조단백질
  { rank: 9, canonical: '피쉬콜라겐', aliases: ['저분자피쉬콜라겐', '피쉬콜라겐', '어류콜라겐', 'Fish Collagen', 'Marine Collagen'], subType: '9A', uiTag: '9A 구조단백·근합성 극저' },
  { rank: 9, canonical: '콜라겐', aliases: ['저분자콜라겐', '콜라겐펩타이드', '콜라겐', 'Collagen Peptides', 'Collagen'], subType: '9A', uiTag: '9A 구조단백·근합성 극저' },
  { rank: 9, canonical: '젤라틴', aliases: ['돈피젤라틴', '우피젤라틴', '젤라틴', 'Gelatin'], subType: '9A', uiTag: '9A 구조단백·근합성 극저' },

  // 9위: 9B 유리아미노산 스파이킹 의심군
  { rank: 9, canonical: 'L-글루타민', aliases: ['L-글루타민', '글루타민'], regex: /\b(?:L[-\s]?)?Glutamine\b/i, subType: '9B', uiTag: '9B 유리아미노산·스파이킹 주의' },
  { rank: 9, canonical: '글리신', aliases: ['L-글리신', '글리신'], regex: /\b(?:L[-\s]?)?Glycine\b/i, subType: '9B', uiTag: '9B 유리아미노산·스파이킹 주의' },
  { rank: 9, canonical: '타우린', aliases: ['타우린'], regex: /\bTaurine\b/i, subType: '9B', uiTag: '9B 유리아미노산·스파이킹 주의' },
  { rank: 9, canonical: 'L-알라닌', aliases: ['L-알라닌', '알라닌'], regex: /\b(?:L[-\s]?)?Alanine\b/i, subType: '9B', uiTag: '9B 유리아미노산·스파이킹 주의' },
  { rank: 9, canonical: 'L-아르기닌', aliases: ['L-아르기닌', '아르기닌'], regex: /\b(?:L[-\s]?)?Arginine\b/i, subType: '9B', uiTag: '9B 유리아미노산·스파이킹 주의' },
  { rank: 9, canonical: '크레아틴', aliases: ['크레아틴모노하이드레이트', '크레아틴일수화물', '크레아틴'], regex: /\bCreatine(?:\s+Monohydrate)?\b/i, subType: '9B', uiTag: '9B 질소 스파이킹 주의' }
];

export const UI_CONFIG = {
  MEMO_MAX_LENGTH: 40,
  SHARE_URL_WARN_LENGTH: 2000,
  TOP_PROTEIN_DISPLAY_LIMIT: 3,
  HISTORY_LABEL_PREVIEW_LEN: 20,
  CARD_FILENAME_MAX_LEN: 30,
  COMPARE_RANK_TIE_THRESHOLD: 0.05,
  COMPARE_PRICE_TIE_PCT: 1
};

export const HISTORY_CONFIG = {
  STORAGE_KEY: 'ingredient_analyzer_history_v1',
  MAX_ITEMS: 8
};

export const STORAGE_CONFIG = {
  THEME_KEY: 'ingredient_analyzer_theme_v1'
};

export const OCR_CONFIG = {
  scriptUrl: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
  bestLangPath: 'https://tessdata.projectnaptha.com/4.0.0_best',
  lang: 'kor',
  langOptions: {
    koEn: 'kor+eng',
    koOnly: 'kor'
  },
  psm: {
    full: '3',
    crop: '6'
  },
  minFileBytes: 1,
  autoHideMs: 4500,
  preprocess: {
    minWidth: 1400,
    maxDimension: 2600,
    maxUpscale: 2.5,
    cropMinWidth: 1800,
    cropMaxUpscale: 3.5,
    cropPaddingPx: 24,
    minSelectionPx: 14,
    lowClipPercentile: 0.02,
    highClipPercentile: 0.98,
    minDynamicRange: 12,
    contrastFactor: 1.35,
    sharpenAmount: 0.35
  },
  fuzzyCorrection: {
    minKoreanLength: 4,
    maxEditDistance: 1
  }
};

// OCR 추출 텍스트에서 실제 원재료명 시작 헤더를 탐색 (가장 구체적인 패턴 우선)
export const OCR_INGREDIENT_START_PATTERNS = [
  // 한국어: 원재료명 및 함량 / 원재료 및 함량 / 원재료명·원산지 등
  /(?:[\[(]\s*)?원\s*재\s*료\s*명\s*(?:및|\/|·|,|\+)\s*(?:함\s*량|원\s*산\s*지)(?:\s*[\])])?\s*[:：\-–—|·]?\s*/i,
  /(?:[\[(]\s*)?원\s*재\s*료\s*(?:및|\/|·|,|\+)\s*(?:함\s*량|원\s*산\s*지)(?:\s*[\])])?\s*[:：\-–—|·]?\s*/i,
  /(?:[\[(]\s*)?원\s*재\s*료\s*명(?:\s*[\])])?\s*[:：\-–—|·]?\s*/i,
  /(?:[\[(]\s*)?원\s*재\s*료(?:\s*[\])])?\s*[:：\-–—|·]\s*/i,
  // 영어: Other Ingredients / Ingredients List / Ingredients
  /(?<![A-Za-z])(?:other\s+)?ingredients?(?:\s+list)?\s*[:：\-–—|·]?\s*/i
];

// OCR 추출 텍스트에서 원재료명 이후 별도 라벨 섹션(줄바꿈 또는 표 구분자 '|') 절단 대상
const OCR_TRAILING_SECTION_HEAD_KO =
  '(?:영\\s*양\\s*(?:정\\s*보|성\\s*분)|보\\s*관\\s*(?:방\\s*법|상\\s*주\\s*의)|유\\s*통\\s*기\\s*한|소\\s*비\\s*기\\s*한|제\\s*조\\s*(?:원|사|업\\s*소)|판\\s*매\\s*원|유\\s*통\\s*전\\s*문\\s*판\\s*매\\s*원|수\\s*입\\s*원|반\\s*품\\s*(?:및|\\/)\\s*교\\s*환|고\\s*객\\s*(?:상\\s*담|센\\s*터)|주\\s*의\\s*사\\s*항|섭\\s*취\\s*(?:방\\s*법|시\\s*주\\s*의)|품\\s*목\\s*(?:보\\s*고|제\\s*조)\\s*번\\s*호|포\\s*장\\s*재\\s*질|내\\s*용\\s*량|제\\s*품\\s*명|식\\s*품\\s*(?:의\\s*)?유\\s*형)';

const OCR_TRAILING_SECTION_HEAD_EN =
  '(?:nutrition\\s+(?:facts|information)|allergen(?:\\s+(?:warning|info(?:rmation)?|statement))?|contains|directions|suggested\\s+use|how\\s+to\\s+use|storage|keep\\s+out\\s+of\\s+reach|distributed\\s+by|manufactured\\s+(?:by|for|in)|produced\\s+(?:by|in)|made\\s+in|marketed\\s+by|best\\s+before|expiry|exp\\.?\\s*date|warnings?|caution)';

export const OCR_TRAILING_SECTION_PATTERNS = [
  new RegExp(`^\\s*${OCR_TRAILING_SECTION_HEAD_KO}(?:\\s*[:：\\-–—|]|\\s+|$)`, 'im'),
  new RegExp(`^\\s*${OCR_TRAILING_SECTION_HEAD_EN}(?:\\s*[:：\\-–—|]|\\s+|$)`, 'im')
];

export const OCR_INLINE_TRAILING_SECTION_PATTERNS = [
  new RegExp(`\\s*[|｜]\\s*${OCR_TRAILING_SECTION_HEAD_KO}(?:\\s*[:：\\-–—|]|\\s+|$)`, 'i'),
  new RegExp(`\\s*[|｜]\\s*${OCR_TRAILING_SECTION_HEAD_EN}(?:\\s*[:：\\-–—|]|\\s+|$)`, 'i')
];

export const OCR_SECONDARY_INGREDIENTS_PATTERN = /\n?\s*other\s+ingredients?\s*[:：\-–—|·]?\s*/gi;

export const SUMMARY_CARD_THEME = {
  width: 1080,
  pad: 52,
  bg: '#F8FAFC',
  cardBg: '#FFFFFF',
  border: '#E2E8F0',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  panelBg: '#F8FAFC',
  flagBg: '#F1F5F9',
  flagFg: '#334155',
  flagPalette: {
    emerald: { bg: '#D1FAE5', fg: '#065F46', border: '#6EE7B7' },
    rose: { bg: '#FFE4E6', fg: '#9F1239', border: '#FECDD3' },
    amber: { bg: '#FEF3C7', fg: '#78350F', border: '#FCD34D' },
    blue: { bg: '#DBEAFE', fg: '#1E40AF', border: '#BFDBFE' },
    neutral: { bg: '#F1F5F9', fg: '#334155', border: '#CBD5E1' }
  },
  accentBar: ['#E11D48', '#F59E0B', '#059669'],
  fontFamily: "'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
  verdictPalette: {
    '추천': { bg: '#059669', fg: '#FFFFFF', soft: '#ECFDF5', border: '#A7F3D0' },
    '추천_주의': { bg: '#D97706', fg: '#FFFFFF', soft: '#FFFBEB', border: '#FDE68A' },
    '무난': { bg: '#D97706', fg: '#FFFFFF', soft: '#FFFBEB', border: '#FDE68A' },
    '고려': { bg: '#E11D48', fg: '#FFFFFF', soft: '#FFF1F2', border: '#FECDD3' },
    '미검출': { bg: '#64748B', fg: '#FFFFFF', soft: '#F1F5F9', border: '#CBD5E1' }
  },
  sugarPalette: {
    1: { label: SUGAR_TIER_META[1].shortLabel, ...SUGAR_TIER_META[1].cardPalette },
    2: { label: SUGAR_TIER_META[2].shortLabel, ...SUGAR_TIER_META[2].cardPalette },
    3: { label: SUGAR_TIER_META[3].shortLabel, ...SUGAR_TIER_META[3].cardPalette }
  }
};

export const SUMMARY_CARD_THEME_DARK = {
  width: 1080,
  pad: 52,
  bg: '#020617',
  cardBg: '#0F172A',
  border: '#334155',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  panelBg: '#1E293B',
  flagBg: '#1E293B',
  flagFg: '#E2E8F0',
  flagPalette: {
    emerald: { bg: '#0F172A', fg: '#6EE7B7', border: '#10B981' },
    rose: { bg: '#0F172A', fg: '#FDA4AF', border: '#F43F5E' },
    amber: { bg: '#0F172A', fg: '#FCD34D', border: '#F59E0B' },
    blue: { bg: '#0F172A', fg: '#93C5FD', border: '#3B82F6' },
    neutral: { bg: '#1E293B', fg: '#E2E8F0', border: '#475569' }
  },
  accentBar: ['#F43F5E', '#F59E0B', '#10B981'],
  fontFamily: "'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
  verdictPalette: {
    '추천': { bg: '#059669', fg: '#FFFFFF', soft: '#0F172A', border: '#10B981' },
    '추천_주의': { bg: '#D97706', fg: '#FFFFFF', soft: '#0F172A', border: '#F59E0B' },
    '무난': { bg: '#D97706', fg: '#FFFFFF', soft: '#0F172A', border: '#F59E0B' },
    '고려': { bg: '#E11D48', fg: '#FFFFFF', soft: '#0F172A', border: '#F43F5E' },
    '미검출': { bg: '#475569', fg: '#F8FAFC', soft: '#0F172A', border: '#475569' }
  },
  sugarPalette: {
    1: { label: SUGAR_TIER_META[1].shortLabel, fg: '#FDA4AF', bg: '#0F172A', border: '#F43F5E' },
    2: { label: SUGAR_TIER_META[2].shortLabel, fg: '#FDBA74', bg: '#0F172A', border: '#F97316' },
    3: { label: SUGAR_TIER_META[3].shortLabel, fg: '#6EE7B7', bg: '#0F172A', border: '#10B981' }
  }
};
