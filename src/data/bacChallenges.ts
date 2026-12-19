import { UnitId } from '../data/curriculum';

export interface BacChallengeSpec {
  unitId: UnitId;
  title: string;
  scenarioAr: string;
  objectiveAr: string;
  targetMetricLabel: string;
  targetUnit: string;
  /** Default mystery configuration used when the student launches the Practical Exam Challenge */
  mysteryParams?: Record<string, number>;
  /** Expected numerical answer when solving the mystery configuration (otherwise falls back to snapshot.examExpectedValue) */
  getExpectedValue?: (params: Record<string, number>, snapshotExpected: number) => number;
  tolerancePct: number;
}

export interface UnitProgressRecord {
  unitId: UnitId;
  completed: boolean;
  bestScorePct: number;
  attempts: number;
  lastErrorPct: number;
  updatedAt: string;
}

const STORAGE_KEY = 'zlab_bac_progress_v1';
const PROGRESS_EVENT = 'zlab:progress-updated';

export const BAC_CHALLENGES: Record<UnitId, BacChallengeSpec> = {
  '3as-u1-kinetics': {
    unitId: '3as-u1-kinetics',
    title: 'التحدي العملي 1: تحديد تركيز محلول مجهول H₂O₂ / HCl',
    scenarioAr:
      'أمامك محلول مائي مجهول التركيز C₁. اختر طريقة المتابعة الزمنية المناسبة (المعايرة اللونية أو الناقلية أو الضغط أو حجم الغاز)، أجرِ البروتوكول بدقة ثم عيّن التركيز المجهول أو زمن نصف التفاعل t₁/₂.',
    objectiveAr: 'استخرج القيمة التجريبية المطلوبة بدقة ±5% لتسجيل نجاح الوحدة.',
    targetMetricLabel: 'التركيز المجهول C₁ أو t₁/₂',
    targetUnit: 'mol/L | min',
    mysteryParams: { c1: 0.14, c2: 0.3, temp: 25, catalyst: 0 },
    getExpectedValue: (_p, snapExpected) => snapExpected,
    tolerancePct: 5,
  },
  '3as-u2-mechanics': {
    unitId: '3as-u2-mechanics',
    title: 'التحدي العملي 2: تعيين السرعة الحدية v_lim أو المدى X',
    scenarioAr:
      'ادرس السقوط الشاقولي لجسم في الهواء أو حركة قذيفة على المستوي المائل، وحدّد السرعة الحدية تجريبياً انطلاقاً من المنحنى v(t).',
    objectiveAr: 'عيّن v_lim بدقة ±4% وقارنها بالنظرية.',
    targetMetricLabel: 'السرعة الحدية / المدى',
    targetUnit: 'm/s | m',
    tolerancePct: 4,
  },
  '3as-u3-rc-rl': {
    unitId: '3as-u3-rc-rl',
    title: 'التحدي العملي 3: تعيين ثابت الزمن τ وسعة المكثفة C',
    scenarioAr:
      'ارسم المماس عند اللحظة t = 0 على منحنى التوتر u_C(t) أو شدة التيار i(t)، عيّن تقاطعه مع المقارب الأفقي لاستنتاج ثابت الزمن τ.',
    objectiveAr: 'عيّن τ عملياً بدقة ±4% وقارنه بالقيمة النظرية τ = RC.',
    targetMetricLabel: 'ثابت الزمن τ',
    targetUnit: 'ms',
    tolerancePct: 4,
  },
  '3as-u4-acids-bases': {
    unitId: '3as-u4-acids-bases',
    title: 'التحدي العملي 4: معايرة حمض ضعيف وتعيين pKa و V_E',
    scenarioAr:
      'عاير محلولاً حمضياً بأساس قوي، حدّد نقطة التكافؤ ثم استنتج pKa عند نصف التكافؤ V_E / 2.',
    objectiveAr: 'استخرج نقطة التكافؤ بدقة ±4%.',
    targetMetricLabel: 'نقطة التكافؤ / pH_E',
    targetUnit: 'mL | pH',
    tolerancePct: 4,
  },
  '3as-u5-nuclear': {
    unitId: '3as-u5-nuclear',
    title: 'التحدي العملي 5: التأريخ وتعيين زمن نصف العمر t₁/₂',
    scenarioAr:
      'استغل منحنى التناقص الإشعاعي N(t) أو النشاط A(t) لتعيين زمن نصف العمر t₁/₂ عملياً.',
    objectiveAr: 'عيّن زمن نصف العمر بدقة ±5%.',
    targetMetricLabel: 'زمن نصف العمر t₁/₂',
    targetUnit: 'min',
    tolerancePct: 5,
  },
  '3as-u6-esterification': {
    unitId: '3as-u6-esterification',
    title: 'التحدي العملي 6: مردود الأسترة r وثابت التوازن K',
    scenarioAr:
      'تابع تشكل الإستر حتى بلوغ التوازن الكيميائي، واحسب المردود المئوي r% للتفاعل.',
    objectiveAr: 'عيّن المردود النهائي بدقة ±4%.',
    targetMetricLabel: 'مردود الأسترة r',
    targetUnit: '%',
    tolerancePct: 4,
  },
  '2as-u1-work-energy': {
    unitId: '2as-u1-work-energy',
    title: 'التحدي العملي 7: مبدأ انحفاظ الطاقة وحساب العمل',
    scenarioAr:
      'تابع تغيرات الطاقة الحركية والكامنة أثناء حركة العربة على المستويين المائل والأفقي.',
    objectiveAr: 'حدّد الطاقة عند نقطة القياس بدقة ±5%.',
    targetMetricLabel: 'الطاقة الحركية Ec',
    targetUnit: 'J',
    tolerancePct: 5,
  },
  '2as-u2-conductimetry': {
    unitId: '2as-u2-conductimetry',
    title: 'التحدي العملي 8: تحديد تركيز مجهول بواسطة المعايرة بالناقلية',
    scenarioAr:
      'من تقاطع نصفي المستقيمين في منحنى الناقلية G(V)، حدّد حجم التكافؤ بدقة.',
    objectiveAr: 'استخرج القيمة المطلوبة بدقة ±4%.',
    targetMetricLabel: 'الناقلية G / الحجم',
    targetUnit: 'mS',
    tolerancePct: 4,
  },
  '2as-u3-magnetic-field': {
    unitId: '2as-u3-magnetic-field',
    title: 'التحدي العملي 9: قياس شدة الحقل المغناطيسي B',
    scenarioAr:
      'اضبط شدة التيار الكهربائي I وقِس شدة الحقل المغناطيسي المتولد B داخل الوشيعة.',
    objectiveAr: 'حدّد شدة الحقل B بدقة ±4%.',
    targetMetricLabel: 'الحقل المغناطيسي B',
    targetUnit: 'mT',
    tolerancePct: 4,
  },
  '1as-u1-curved-motion': {
    unitId: '1as-u1-curved-motion',
    title: 'التحدي العملي 10: القوة المركزية والحركة المنحنية',
    scenarioAr:
      'حلّل مواضع الحركة المتعاقبة لحساب السرعة والتسارع الناظمي.',
    objectiveAr: 'عيّن القيمة بدقة ±5%.',
    targetMetricLabel: 'السرعة / التسارع',
    targetUnit: 'm/s',
    tolerancePct: 5,
  },
  '1as-u2-refraction': {
    unitId: '1as-u2-refraction',
    title: 'التحدي العملي 11: تحقيق قانون سنيل-ديكارت وتعيين قرينة الانكسار n',
    scenarioAr:
      'دوّر منبع الليزر وحدّد زاوية الانكسار i₂ والزاوية الحدية للانعكاس الكلي.',
    objectiveAr: 'استخرج الزاوية أو قرينة الانكسار بدقة ±3%.',
    targetMetricLabel: 'زاوية الانكسار i₂',
    targetUnit: '°',
    tolerancePct: 3,
  },
};

export function loadAllUnitProgress(): Partial<Record<UnitId, UnitProgressRecord>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveUnitChallengeResult(
  unitId: UnitId,
  studentValue: number,
  expectedValue: number,
  tolerancePct = 5,
): {
  passed: boolean;
  errorPct: number;
  scorePct: number;
  record: UnitProgressRecord;
} {
  const denom = Math.max(Math.abs(expectedValue), 1e-4);
  const errorPct = (Math.abs(studentValue - expectedValue) / denom) * 100;
  const passed = errorPct <= tolerancePct;
  const scorePct = Math.max(0, Math.min(100, Math.round(100 - errorPct * 4)));

  const all = loadAllUnitProgress();
  const prev = all[unitId];
  const record: UnitProgressRecord = {
    unitId,
    completed: Boolean(prev?.completed) || passed,
    bestScorePct: Math.max(prev?.bestScorePct ?? 0, scorePct),
    attempts: (prev?.attempts ?? 0) + 1,
    lastErrorPct: +errorPct.toFixed(2),
    updatedAt: new Date().toISOString(),
  };
  all[unitId] = record;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
      window.dispatchEvent(new CustomEvent(PROGRESS_EVENT, { detail: all }));
    } catch {
      // ignore storage errors
    }
  }

  return { passed, errorPct, scorePct, record };
}

export function subscribeUnitProgress(
  cb: (all: Partial<Record<UnitId, UnitProgressRecord>>) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb(loadAllUnitProgress());
  window.addEventListener(PROGRESS_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(PROGRESS_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}
