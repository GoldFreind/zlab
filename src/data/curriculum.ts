export type LevelCode = '3AS' | '2AS' | '1AS';

export type LabMode = 'guided' | 'pro' | 'demo';
export type SpeedMultiplier = 1 | 2 | 5;
export type PrecisionTier = 'educational' | 'laboratory' | 'exam';

export type UnitId =
  | '3as-u1-kinetics'
  | '3as-u2-mechanics'
  | '3as-u3-rc-rl'
  | '3as-u4-acids-bases'
  | '3as-u5-nuclear'
  | '3as-u6-esterification'
  | '2as-u1-work-energy'
  | '2as-u2-conductimetry'
  | '2as-u3-magnetic-field'
  | '1as-u1-curved-motion'
  | '1as-u2-refraction';

export interface ParameterSpec {
  key: string;
  label: string;
  symbol: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  /** Optional categorical options (renders as segmented toggle when present) */
  options?: { value: number; label: string }[];
}

export interface GuidedStep {
  title: string;
  instruction: string;
  hint: string;
}

export interface UnitSpec {
  id: UnitId;
  levelCode: LevelCode;
  levelLabel: string;
  stream: string;
  trimester: string;
  unitNumberLabel: string;
  title: string;
  shortTitle: string;
  category: 'chemistry' | 'physics';
  hoursVolume: string;
  targetCompetency: string;
  redLines: string[];
  apparatusSummary: string;
  loupeFocusLabel: string;
  xAxisLabel: string;
  xAxisUnit: string;
  yAxisLabel: string;
  yAxisUnit: string;
  slopeLabel: string;
  slopeUnit: string;
  maxTime: number;
  parameters: ParameterSpec[];
  guidedSteps: GuidedStep[];
  examChallengePrompt: string;
  examMetricKey: string;
  examMetricUnit: string;
}

export interface TrimesterNode {
  id: string;
  title: string;
  unitIds: UnitId[];
}

export interface StreamNode {
  id: string;
  title: string;
  trimesters: TrimesterNode[];
}

export interface LevelNode {
  code: LevelCode;
  title: string;
  subtitle: string;
  streams: StreamNode[];
}

export const PRECISION_CONFIG: Record<
  PrecisionTier,
  {
    label: string;
    shortLabel: string;
    tolerance: number;
    noiseAmplitude: number;
    description: string;
  }
> = {
  educational: {
    label: 'تعليمي',
    shortLabel: 'تعليمي (±0.50)',
    tolerance: 0.5,
    noiseAmplitude: 0,
    description: 'قراءات مثالية مع إرشادات بيداغوجية وهامش خطأ واسع للتدريب الأولي.',
  },
  laboratory: {
    label: 'مخبري',
    shortLabel: 'مخبري (±0.10)',
    tolerance: 0.1,
    noiseAmplitude: 0.008,
    description: 'ارتيابات قياس مخبرية واقعية تحاكي أجهزة القياس الحقيقية.',
  },
  exam: {
    label: 'امتحاني دقيق ±0.02',
    shortLabel: 'امتحاني ±0.02',
    tolerance: 0.02,
    noiseAmplitude: 0.002,
    description: 'دقة صارمة مطابقة لمعايير شهادة البكالوريا (±0.02) للتحقق من النتائج.',
  },
};

export const UNITS_MAP: Record<UnitId, UnitSpec> = {
  '3as-u1-kinetics': {
    id: '3as-u1-kinetics',
    levelCode: '3AS',
    levelLabel: 'السنة الثالثة ثانوي (3AS)',
    stream: 'علوم تجريبية · رياضيات · تقني رياضي',
    trimester: 'الفصل الأول',
    unitNumberLabel: 'الوحدة 01',
    title: 'المتابعة الزمنية لتحول كيميائي في وسط مائي',
    shortTitle: 'المتابعة الزمنية لتحول كيميائي',
    category: 'chemistry',
    hoursVolume: '16 ساعة (10 نظري + 6 أعمال مخبرية)',
    targetCompetency:
      'تتبع تطور تحول كيميائي بطيء عن طريق المعايرة اللونية أو قياس الناقلية، وتحديد زمن نصف التفاعل والسرعة الحجمية للتفاعل والعوامل الحركية المؤثرة.',
    redLines: [
      'يُمنع إدخال رتب التفاعل (الرتبة 0 أو 1 أو 2) أو قانون أرهينيوس الرياضي.',
      'يُكتفى بالمتابعة عن طريق المعايرة اللونية، قياس الناقلية، وقياس حجم/ضغط غاز.',
      'يُشترط التمييز الدقيق بين التحولات السريعة، البطيئة، والبطيئة جداً.',
    ],
    apparatusSummary: 'بيشر التفاعل على مخلاط مغناطيسي، مسبار ناقلية ومجس حراري، وسحاحة معايرة.',
    loupeFocusLabel: 'قراءة مسبار الناقلية وتغير لون المحلول',
    xAxisLabel: 'الزمن t',
    xAxisUnit: 'min',
    yAxisLabel: 'التقدم x(t)',
    yAxisUnit: 'mmol',
    slopeLabel: 'السرعة الحجمية v_vol',
    slopeUnit: 'mmol·L⁻¹·min⁻¹',
    maxTime: 30,
    parameters: [
      {
        key: 'c1',
        label: 'تركيز بيروكسوديكبريتات [S₂O₈²⁻]',
        symbol: 'C₁',
        unit: 'mol/L',
        min: 0.05,
        max: 0.25,
        step: 0.01,
        defaultValue: 0.1,
      },
      {
        key: 'c2',
        label: 'تركيز يود البوتاسيوم [I⁻]',
        symbol: 'C₂',
        unit: 'mol/L',
        min: 0.1,
        max: 0.6,
        step: 0.02,
        defaultValue: 0.3,
      },
      {
        key: 'temp',
        label: 'درجة الحرارة (عامل حركي)',
        symbol: 'θ',
        unit: '°C',
        min: 15,
        max: 60,
        step: 5,
        defaultValue: 25,
      },
      {
        key: 'vm',
        label: 'الحجم المولي للغاز',
        symbol: 'V_M',
        unit: 'L/mol',
        min: 22.4,
        max: 26.0,
        step: 0.2,
        defaultValue: 24.0,
      },
      {
        key: 'catalyst',
        label: 'وسيط شوارد Fe²⁺',
        symbol: 'Cat',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'بدون وسيط' },
          { value: 1, label: 'بوجود Fe²⁺' },
        ],
      },
    ],
    guidedSteps: [
      {
        title: '1. تحضير المزيج التفاعلي',
        instruction: 'اضبط التركيزين C₁ و C₂ لـ 50 mL من كل محلول ولاحظ المعادلة في جدول التقدم.',
        hint: 'تفاعل الأكسدة-إرجاع: S₂O₈²⁻ + 2I⁻ → 2SO₄²⁻ + I₂ (ثنائي اليود يعطي لوناً بنياً متزايداً).',
      },
      {
        title: '2. تشغيل المتابعة الزمنية',
        instruction: 'شغّل المحاكاة وراقب تصاعد التقدم x(t) وتغيّر لون المحلول من شفاف إلى كهرماني داكن.',
        hint: 'يمكنك تسريع الزمن (2x أو 5x) لبلوغ الحالة النهائية وملاحظة استقرار المنحنى عند x_max.',
      },
      {
        title: '3. حساب السرعة الحجمية وزمن نصف التفاعل',
        instruction: 'افتح تبويب "المنحنى والمماس" وفعّل أداة المماس عند t = 0 ثم عند t = t₁/₂.',
        hint: 'تتناقص السرعة الحجمية مع الزمن بسبب تناقص تراكيز المتفاعلات الابتدائية.',
      },
    ],
    examChallengePrompt: 'أوجد زمن نصف التفاعل t₁/₂ (بالدقائق) من منحنى التقدم x(t) = x_max / 2:',
    examMetricKey: 'tHalf',
    examMetricUnit: 'min',
  },

  '3as-u2-mechanics': {
    id: '3as-u2-mechanics',
    levelCode: '3AS',
    levelLabel: 'السنة الثالثة ثانوي (3AS)',
    stream: 'علوم تجريبية · رياضيات · تقني رياضي',
    trimester: 'الفصل الأول',
    unitNumberLabel: 'الوحدة 02',
    title: 'تطور جملة ميكانيكية (السقوط الشاقولي في الهواء)',
    shortTitle: 'تطور جملة ميكانيكية',
    category: 'physics',
    hoursVolume: '20 ساعة (14 نظري + 6 أعمال مخبرية)',
    targetCompetency:
      'تطبيق القانون الثاني لنيوتن لدراسة السقوط الشاقولي لجسم صلب في الهواء (والسقوط الحر)، استخراج المعادلة التفاضلية للسرعة، وتحديد التسارع الابتدائي a₀ والسرعة الحدية v_lim والزمن المميز τ.',
    redLines: [
      'يُقتصر في المعادلات التفاضلية الخطية على نموذج احتكاك الهواء f = k·v (السرعات الصغيرة)؛ وفي السرعات الكبيرة f = k·v² يُكتفى بالحل الرقمي واستخراج v_lim.',
      'يُمنع دراسة حركة جسم ذي كتلة متغيرة أو القوى غير العطالية (كوريوليس).',
      'يجب التمييز بين السقوط الشاقولي الحقيقي في الهواء (P⃗، دافعة أرخميدس Π⃗ = ρ_air·V·g، احتكاك الهواء f⃗) والسقوط الحر (f = 0 و Π = 0).',
    ],
    apparatusSummary:
      'حامل مخبري شاقولي مدرّج بالمتر، لاقط حركة علوي، ملقط كهرومغناطيسي يحرر الجسم عند t = 0، وتصوير متعاقب مع أشعة القوى P⃗ و Π⃗ و f⃗.',
    loupeFocusLabel: 'مراقبة توازن القوى في الهواء والنظام الدائم',
    xAxisLabel: 'الزمن t',
    xAxisUnit: 's',
    yAxisLabel: 'السرعة v(t)',
    yAxisUnit: 'm/s',
    slopeLabel: 'التسارع اللحظي a(t)',
    slopeUnit: 'm/s²',
    maxTime: 5,
    parameters: [
      {
        key: 'u2_massG',
        label: 'كتلة الجسم الصلب',
        symbol: 'm',
        unit: 'g',
        min: 4,
        max: 300,
        step: 1,
        defaultValue: 5,
      },
      {
        key: 'u2_volumeL',
        label: 'حجم الجسم',
        symbol: 'V',
        unit: 'L',
        min: 0.02,
        max: 2.5,
        step: 0.02,
        defaultValue: 1.5,
      },
      {
        key: 'u2_rhoAir',
        label: 'الكتلة الحجمية للهواء',
        symbol: 'ρ_air',
        unit: 'kg/m³',
        min: 1.0,
        max: 1.5,
        step: 0.05,
        defaultValue: 1.3,
      },
      {
        key: 'u2_kAir',
        label: 'معامل احتكاك الهواء',
        symbol: 'k',
        unit: 'SI',
        min: 0.002,
        max: 0.06,
        step: 0.001,
        defaultValue: 0.015,
      },
    ],
    guidedSteps: [
      {
        title: '1. تحرير الجسم وتحليل القوى عند t = 0',
        instruction:
          'اختر الجسم (بالون خفيف، قمع ورقي، أو كرية فولاذية) وأطلقه من الملقط الكهرومغناطيسي دون سرعة ابتدائية.',
        hint: 'عند t = 0 تكون v₀ = 0 فينعدم الاحتكاك f(0)=0، ويكون التسارع الابتدائي a₀ = g(1 - ρ_air·V/m) أصغر من g بوجود دافعة أرخميدس.',
      },
      {
        title: '2. التمييز بين النظام الانتقالي والدائم (5τ)',
        instruction:
          'راقب التصوير المتعاقب في الفضاء 3D وتزايد شعاع الاحتكاك f⃗ للأعلى حتى يتحقق التوازن P = Π + f_lim عند t ≈ 5τ.',
        hint: 'في النظام الدائم تتساوى المسافات المقطوعة خلال أزمنة متساوية وتثبت السرعة عند v_lim.',
      },
      {
        title: '3. استخراج a₀ و v_lim و τ من البيان',
        instruction:
          'افتح "المنحنى والمماس" وضع المماس عند t = 0: ميله يساوي a₀ وتقاطعه مع المقارب v = v_lim يعطي τ.',
        hint: 'جرب إهمال دافعة أرخميدس أو اختيار الكرية الفولاذية لمعاينة حالة السقوط الحر حيث a₀ = g.',
      },
    ],
    examChallengePrompt: 'حدد قيمة السرعة الحدية v_lim (بوحدة m/s) عند بلوغ النظام الدائم:',
    examMetricKey: 'vLim',
    examMetricUnit: 'm/s',
  },

  '3as-u3-rc-rl': {
    id: '3as-u3-rc-rl',
    levelCode: '3AS',
    levelLabel: 'السنة الثالثة ثانوي (3AS)',
    stream: 'علوم تجريبية · رياضيات · تقني رياضي',
    trimester: 'الفصل الثاني',
    unitNumberLabel: 'الوحدة 03',
    title: 'دراسة الظواهر الكهربائية (ثنائي القطب RC و RL)',
    shortTitle: 'الظواهر الكهربائية RC و RL',
    category: 'physics',
    hoursVolume: '18 ساعة (12 نظري + 6 أعمال مخبرية)',
    targetCompetency:
      'نمذجة سلوك ثنائي القطب RC أثناء الشحن والتفريغ وثنائي القطب RL أثناء إقامة وقطع التيار، تحديد ثابت الزمن τ بيانياً وحسابياً، وتقييم الطاقة المخزنة.',
    redLines: [
      'يُمنع إدخال الأعداد المركبة أو الممانعة في النظام المتناوب الجيبي في هذه الوحدة.',
      'التركيز محصور في المعادلات التفاضلية من الرتبة الأولى ذات المعاملات الثابتة لـ u_C(t) و i(t).',
      'يجب احترام اصطلاح المستقبل في توجيه التوترات والتيار على الدارة الكهربائية.',
    ],
    apparatusSummary: 'دارة كهربائية ثلاثية الأبعاد بمولد توتر مستمر E، مقاومة متغيرة R، مكثفة C، وشيعة (L, r)، وراسم اهتزاز مهبطي رقمي.',
    loupeFocusLabel: 'تفاصيل شاشة راسم الاهتزاز وقاطعة الدارة',
    xAxisLabel: 'الزمن t',
    xAxisUnit: 'ms',
    yAxisLabel: 'التوتر / التيار',
    yAxisUnit: 'V / mA',
    slopeLabel: 'الميل (du/dt أو di/dt)',
    slopeUnit: 'V/s',
    maxTime: 100,
    parameters: [
      {
        key: 'circuitType',
        label: 'نوع الدارة الكهربائية',
        symbol: 'Circuit',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'ثنائي القطب RC' },
          { value: 1, label: 'ثنائي القطب RL' },
        ],
      },
      {
        key: 'phase',
        label: 'وضعية البادلة K',
        symbol: 'K',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'شحن / إقامة تيار' },
          { value: 1, label: 'تفريغ / انقطاع' },
        ],
      },
      {
        key: 'emf',
        label: 'القوة المحركة للمولد',
        symbol: 'E',
        unit: 'V',
        min: 3,
        max: 15,
        step: 1,
        defaultValue: 12,
      },
      {
        key: 'resistance',
        label: 'المقاومة الأومية',
        symbol: 'R',
        unit: 'Ω',
        min: 50,
        max: 500,
        step: 10,
        defaultValue: 200,
      },
      {
        key: 'reactiveVal',
        label: 'السعة C (µF) أو الذاتية L (mH)',
        symbol: 'C / L',
        unit: 'µF | mH',
        min: 20,
        max: 250,
        step: 10,
        defaultValue: 100,
      },
    ],
    guidedSteps: [
      {
        title: '1. معاينة عناصر الدارة والتوجيه',
        instruction: 'اختر دارة RC أو RL واضبط قيم E و R و C/L، ولاحظ توجيه الدارة على الطاولة المخبرية.',
        hint: 'ثابت الزمن هو τ = R·C في دارة RC، و τ = L/(R+r) في دارة RL.',
      },
      {
        title: '2. متابعة تطور التوتر أو التيار',
        instruction: 'شغّل المحاكاة وراقب امتلاء المكثفة بالشحنات (أو توهج الحقل المغناطيسي في الوشيعة) واستجابة راسم الاهتزاز.',
        hint: 'عند t = τ تبلغ القيمة 63.2% من قيمتها الأعظمية في حالة الشحن/الإقامة، و36.8% في حالة التفريغ.',
      },
      {
        title: '3. إيجاد ثابت الزمن τ بطريقة المماس',
        instruction: 'ضع مؤشر أداة المماس عند t = 0 ولاحظ تقاطع المماس مع المستقيم المقارب الأفقي.',
        hint: 'المماس عند المبدأ يقطع المستقيم المقارب عند الفاصلة t = τ بالضبط.',
      },
    ],
    examChallengePrompt: 'احسب ثابت الزمن τ للدارة المختارة بوحدة الميلي ثانية (ms):',
    examMetricKey: 'tauMs',
    examMetricUnit: 'ms',
  },

  '3as-u4-acids-bases': {
    id: '3as-u4-acids-bases',
    levelCode: '3AS',
    levelLabel: 'السنة الثالثة ثانوي (3AS)',
    stream: 'علوم تجريبية · رياضيات · تقني رياضي',
    trimester: 'الفصل الثاني',
    unitNumberLabel: 'الوحدة 04',
    title: 'تطور جملة كيميائية نحو حالة التوازن (الأحماض والأسس)',
    shortTitle: 'الأحماض والأسس والمعايرة الـ pH مترية',
    category: 'chemistry',
    hoursVolume: '18 ساعة (12 نظري + 6 أعمال مخبرية)',
    targetCompetency:
      'تحديد نسبة التقدم النهائي τ_f وكسر التفاعل Q_r,eq وثابت الحموضة pK_a، وإجراء معايرة pH مترية لحمض ضعيف بأساس قوي لتعيين نقطة التكافؤ E بطريقة المماسات.',
    redLines: [
      'يُمنع دراسة الأحماض متعددة الوظائف (ثنائية أو ثلاثية البروتون) في المعايرات الـ pH مترية.',
      'يُمنع استخدام معادلة هندرسون بشكل آلي دون إثباتها من علاقة Ka = [A⁻][H₃O⁺]/[AH].',
      'يجب اختيار الكاشف الملون بحيث يضم مجال تغيره اللوني قيمة pH_E عند التكافؤ.',
    ],
    apparatusSummary: 'سحاحة زجاجية مدرجة (NaOH)، بيشر يحتوي حمض الإيثانويك (CH₃COOH) على مخلاط مغناطيسي، مسبار pH رقمي دقيق.',
    loupeFocusLabel: 'قراءة هلالة السحاحة ومسبار الـ pH في المحلول',
    xAxisLabel: 'حجم الأساس المضاف V_b',
    xAxisUnit: 'mL',
    yAxisLabel: 'قيمة الـ pH',
    yAxisUnit: 'pH',
    slopeLabel: 'المشتق dpH/dV_b',
    slopeUnit: 'pH/mL',
    maxTime: 25,
    parameters: [
      {
        key: 'ca',
        label: 'تركيز الحمض الضعيف C_a',
        symbol: 'C_a',
        unit: 'mol/L',
        min: 0.04,
        max: 0.16,
        step: 0.01,
        defaultValue: 0.1,
      },
      {
        key: 'va',
        label: 'حجم الحمض المعاير V_a',
        symbol: 'V_a',
        unit: 'mL',
        min: 10,
        max: 25,
        step: 5,
        defaultValue: 20,
      },
      {
        key: 'cb',
        label: 'تركيز الأساس القوي (NaOH) C_b',
        symbol: 'C_b',
        unit: 'mol/L',
        min: 0.05,
        max: 0.25,
        step: 0.01,
        defaultValue: 0.15,
      },
      {
        key: 'pka',
        label: 'ثابت الحموضة pK_a (حمض الإيثانويك 4.75)',
        symbol: 'pK_a',
        unit: '',
        min: 3.2,
        max: 6.2,
        step: 0.05,
        defaultValue: 4.75,
      },
    ],
    guidedSteps: [
      {
        title: '1. قراءة الـ pH الابتدائي للحمض الضعيف',
        instruction: 'قبل فتح صنبور السحاحة (V_b = 0 mL)، سجل قيمة pH₀ وتحقق من أن التحول غير تام (τ_f < 1).',
        hint: 'لأن الحمض ضعيف فإن pH₀ > -log(C_a).',
      },
      {
        title: '2. سكب الأساس ومراقبة القفزة عند التكافؤ',
        instruction: 'شغّل التقطير من السحاحة وراقب تغير لون الكاشف (الفينول فتالين) عند تجاوز نقطة التكافؤ E.',
        hint: 'عند التكافؤ لحمض ضعيف بأساس قوي يكون الوسط قاعدياً: pH_E > 7.',
      },
      {
        title: '3. تعيين نقطة التكافؤ ونصف التكافؤ',
        instruction: 'حرّك أداة المماس على المنحنى لإيجاد أعظم ميل (dpH/dV_b) عند V_bE، ثم اقرأ الـ pH عند V_bE/2.',
        hint: 'عند نصف التكافؤ V_b = V_bE / 2 يتحقق pH = pK_a بدقة.',
      },
    ],
    examChallengePrompt: 'أوجد حجم التكافؤ V_bE (بوحدة mL) الموافق للقفزة العظمى في الـ pH:',
    examMetricKey: 'vbEq',
    examMetricUnit: 'mL',
  },

  '3as-u5-nuclear': {
    id: '3as-u5-nuclear',
    levelCode: '3AS',
    levelLabel: 'السنة الثالثة ثانوي (3AS)',
    stream: 'علوم تجريبية · رياضيات · تقني رياضي',
    trimester: 'الفصل الثاني',
    unitNumberLabel: 'الوحدة 05',
    title: 'التحولات النووية (التناقص الإشعاعي)',
    shortTitle: 'التحولات النووية',
    category: 'physics',
    hoursVolume: '14 ساعة (10 نظري + 4 أعمال موجهة/مخبرية)',
    targetCompetency:
      'توظيف قانون التناقص الإشعاعي N(t) = N₀e^(-λt) والنشاط الإشعاعي A(t) في التأريخ، تعيين زمن نصف العمر t₁/₂ وثابت الزمن τ، وحساب الطاقة المحررة وفق علاقة أينشتاين.',
    redLines: [
      'يُمنع الخوض في تفاصيل القوة النووية القوية أو النموذج القياسي للجسيمات الأولية.',
      'يُشترط توضيح الطابع العشوائي والتلقائي والحتمي للتفكك النووي وعدم تأثره بالحرارة أو الضغط.',
      'الالتزام بقانوني صودي للانحفاظ (العدد الكتلي A والعدد الشحني Z).',
    ],
    apparatusSummary: 'حجرة عينة مشعة بدرع رصاصي، أنبوب عداد غايغر-مولر (Geiger-Müller)، وشاشة عد رقمية لنبضات التفكك.',
    loupeFocusLabel: 'أنبوب غايغر-مولر وتدفق الجسيمات المشعة',
    xAxisLabel: 'الزمن t',
    xAxisUnit: 's',
    yAxisLabel: 'الأنوية المتبقية N(t)',
    yAxisUnit: '×10³ نواة',
    slopeLabel: 'معدل التفكك dN/dt = -A(t)',
    slopeUnit: '×10³ Bq',
    maxTime: 60,
    parameters: [
      {
        key: 'n0',
        label: 'عدد الأنوية الابتدائي N₀',
        symbol: 'N₀',
        unit: '×10³',
        min: 20,
        max: 120,
        step: 10,
        defaultValue: 80,
      },
      {
        key: 'tHalf',
        label: 'زمن نصف العمر t₁/₂',
        symbol: 't₁/₂',
        unit: 's',
        min: 5,
        max: 30,
        step: 1,
        defaultValue: 12,
      },
      {
        key: 'decayMode',
        label: 'نمط التفكك الإشعاعي',
        symbol: 'Type',
        unit: '',
        min: 0,
        max: 2,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'ألفا α (⁴He)' },
          { value: 1, label: 'بيتا⁻ β⁻ (e⁻)' },
          { value: 2, label: 'بيتا⁺ β⁺ (e⁺)' },
        ],
      },
    ],
    guidedSteps: [
      {
        title: '1. ضبط العينة المشعة والعداد',
        instruction: 'اختر نمط التفكك وزمن نصف العمر t₁/₂ ولاحظ استجابة أنبوب غايغر-مولر.',
        hint: 'ثابت التفكك يرتبط بزمن نصف العمر بالعلاقة λ = ln(2) / t₁/₂.',
      },
      {
        title: '2. رصد التناقص الأسي للأنوية',
        instruction: 'شغّل المحاكاة وراقب تناقص الأنوية غير المتفككة وتناقص شدة النشاط الإشعاعي A(t).',
        hint: 'بعد كل مدة زمنية تساوي t₁/₂ ينخفض عدد الأنوية المتبقية إلى النصف.',
      },
      {
        title: '3. تعيين ثابت الزمن τ بالمماس',
        instruction: 'فعّل أداة المماس عند t = 0: يقطع المماس محور الأزمنة عند t = τ = t₁/₂ / ln(2).',
        hint: 'الميل السالب عند t = 0 يساوي (-A₀)، أي مقابل النشاط الإشعاعي الابتدائي.',
      },
    ],
    examChallengePrompt: 'احسب ثابت الزمن الإشعاعي τ = t₁/₂ / ln(2) بوحدة الثانية (s):',
    examMetricKey: 'tau',
    examMetricUnit: 's',
  },

  '3as-u6-esterification': {
    id: '3as-u6-esterification',
    levelCode: '3AS',
    levelLabel: 'السنة الثالثة ثانوي (3AS)',
    stream: 'علوم تجريبية · رياضيات · تقني رياضي',
    trimester: 'الفصل الثالث',
    unitNumberLabel: 'الوحدة 06',
    title: 'مراقبة تطور جملة كيميائية (تفاعل الأسترة)',
    shortTitle: 'الأسترة ومراقبة تطور جملة',
    category: 'chemistry',
    hoursVolume: '12 ساعة (8 نظري + 4 أعمال مخبرية)',
    targetCompetency:
      'تفسير خصائص تفاعل الأسترة (بطيء، محدود، لا حراري)، التحكم في سرعة التفاعل بالتسخين المرتد والوسيط، وتحسين مردود الأسترة بتغيير تركيب المزيج أو سحب أحد النواتج.',
    redLines: [
      'يُمنع دراسة آليات التفاعل العضوي التفصيلية (الهجوم النكليوفيلي بالكربوكاتيون).',
      'يُقتصر على الكحولات الأولية (مردود 67%، K=4) والثانوية (مردود 60%، K=2.25) والثالثية (5-10%).',
      'التأكيد على أن التسخين والوسيط H₂SO₄ يسرّعان بلوغ التوازن دون تغيير المردود النهائي.',
    ],
    apparatusSummary: 'تركيب التسخين بالارتداد (Reflux): مسخن حوجلة، حوجلة كروية، مبرد ماء ليبيغ الزجاجي، ومقياس حرارة.',
    loupeFocusLabel: 'تكثف الأبخرة في مبرد ليبيغ وتشكّل طبقة الأستر',
    xAxisLabel: 'الزمن t',
    xAxisUnit: 'min',
    yAxisLabel: 'كمية الأستر n(E)',
    yAxisUnit: 'mol',
    slopeLabel: 'سرعة التشكّل dn(E)/dt',
    slopeUnit: 'mol/min',
    maxTime: 60,
    parameters: [
      {
        key: 'nAcid',
        label: 'كمية الحمض الكربوكسيلي',
        symbol: 'n_A',
        unit: 'mol',
        min: 0.5,
        max: 2.5,
        step: 0.1,
        defaultValue: 1.0,
      },
      {
        key: 'nAlcohol',
        label: 'كمية الكحول الأولي',
        symbol: 'n_B',
        unit: 'mol',
        min: 0.5,
        max: 2.5,
        step: 0.1,
        defaultValue: 1.0,
      },
      {
        key: 'alcoholClass',
        label: 'صنف الكحول (المردود النظري المتساوي المولات)',
        symbol: 'K',
        unit: '',
        min: 0,
        max: 2,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'أولي (67%)' },
          { value: 1, label: 'ثانوي (60%)' },
          { value: 2, label: 'ثالثي (5–10%)' },
        ],
      },
      {
        key: 'catalyst',
        label: 'وسيط حمض الكبريت المركز H₂SO₄',
        symbol: 'H⁺',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 1,
        options: [
          { value: 0, label: 'بدون وسيط' },
          { value: 1, label: 'بوجود H₂SO₄' },
        ],
      },
      {
        key: 'heating',
        label: 'التسخين المرتد (المسخن الكروي)',
        symbol: 'θ',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 1,
        options: [
          { value: 0, label: 'حرارة عادية (بطيء)' },
          { value: 1, label: 'تسخين مرتد (سريع)' },
        ],
      },
      {
        key: 'waterRemoval',
        label: 'تقطير وسحب الماء (دين-ستارك)',
        symbol: 'H₂O',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'تسخين مرتد عادي' },
          { value: 1, label: 'سحب الماء (تحسين المردود)' },
        ],
      },
    ],
    guidedSteps: [
      {
        title: '1. تحضير المزيج متساوي المولات',
        instruction: 'أبقِ n_A = 1.0 mol و n_B = 1.0 mol مع كحول أولي (K = 4) وابدأ التسخين بالارتداد.',
        hint: 'التسخين المرتد يمنع ضياع المادة عبر تكثيف الأبخرة داخل المبرد الزجاجي.',
      },
      {
        title: '2. التحقق من محدودية التفاعل',
        instruction: 'راقب استقرار المنحنى عند n_eq(E) = 0.67 mol أي بمردود 67% رغم استمرار التسخين.',
        hint: 'تتساوى سرعة الأسترة مع سرعة الإماهة العكسية عند التوازن الديناميكي.',
      },
      {
        title: '3. تحسين مردود الأسترة',
        instruction: 'ارفع كمية أحد المتفاعلات (أو فعّل خيار سحب الماء) وقارن المردود الجديد r%.',
        hint: 'إضافة فائض من الحمض أو سحب الماء يزيح التوازن في الاتجاه المباشر.',
      },
    ],
    examChallengePrompt: 'حدد مردود الأسترة النهائي r (بالنسبة المئوية %) للتجربة المضبوطة:',
    examMetricKey: 'yieldPercent',
    examMetricUnit: '%',
  },

  '2as-u1-work-energy': {
    id: '2as-u1-work-energy',
    levelCode: '2AS',
    levelLabel: 'السنة الثانية ثانوي (2AS)',
    stream: 'علوم تجريبية · رياضيات · تقني رياضي',
    trimester: 'الفصل الأول',
    unitNumberLabel: 'الوحدة 01',
    title: 'العمل والطاقة الحركية والطاقة الكامنة المرونية',
    shortTitle: 'العمل والطاقة الحركية والمرونية',
    category: 'physics',
    hoursVolume: '18 ساعة (12 نظري + 6 أعمال مخبرية)',
    targetCompetency:
      'تطبيق مبدأ انحفاظ الطاقة وحساب عمل القوى الثابتة (الثقل، الاحتكاك) والتحويل بين الطاقة الكامنة المرونية E_pe والطاقة الحركية E_c والطاقة الكامنة الثقالية E_pp.',
    redLines: [
      'يُقتصر على الحركة الانسحابية للأجسام الصلبة دون الطاقة الحركية الدورانية.',
      'يُشترط تحديد الجملة المدروسة والمرجع السطحي الأرضي والمستوى المرجعي لـ E_pp = 0 قبل كتابة معادلة انحفاظ الطاقة.',
      'لا يُطلب استخدام التكامل لحساب عمل قوة متغيرة بل يُعتمد التعبير الجاهز E_pe = ½k·x².',
    ],
    apparatusSummary: 'مستوٍ مائل مدرج قابل لتعديل الزاوية α، نابض مرن ذو ثابت صلابة k، جسم منزلق، وحاجز ضوئي لقياس السرعة.',
    loupeFocusLabel: 'انضغاط النابض المرن وقراءة مسطرة الاستطالة',
    xAxisLabel: 'الزمن t',
    xAxisUnit: 's',
    yAxisLabel: 'الطاقة الحركية E_c',
    yAxisUnit: 'J',
    slopeLabel: 'الاستطاعة اللحظية dE_c/dt',
    slopeUnit: 'W',
    maxTime: 3.5,
    parameters: [
      {
        key: 'stiffness',
        label: 'ثابت صلابة النابض',
        symbol: 'k',
        unit: 'N/m',
        min: 40,
        max: 240,
        step: 10,
        defaultValue: 120,
      },
      {
        key: 'compression',
        label: 'مقدار انضغاط النابض',
        symbol: 'x₀',
        unit: 'cm',
        min: 5,
        max: 25,
        step: 1,
        defaultValue: 15,
      },
      {
        key: 'mass',
        label: 'كتلة الجسم المنزلق',
        symbol: 'm',
        unit: 'kg',
        min: 0.2,
        max: 1.5,
        step: 0.1,
        defaultValue: 0.5,
      },
      {
        key: 'angleDeg',
        label: 'زاوية ميل المستوي',
        symbol: 'α',
        unit: '°',
        min: 0,
        max: 35,
        step: 5,
        defaultValue: 15,
      },
      {
        key: 'friction',
        label: 'شدة قوة الاحتكاك',
        symbol: 'f',
        unit: 'N',
        min: 0,
        max: 2.0,
        step: 0.1,
        defaultValue: 0.2,
      },
    ],
    guidedSteps: [
      {
        title: '1. تخزين الطاقة الكامنة المرونية',
        instruction: 'اضغط النابض بمقدار x₀ واحسب الطاقة المخزنة E_pe = ½k·x₀².',
        hint: 'تذكر تحويل الانضغاط من السنتيمتر (cm) إلى المتر (m) قبل الحساب.',
      },
      {
        title: '2. تحرير النابض وتحول الطاقة',
        instruction: 'شغّل الإطلاق وراقب تحول E_pe إلى طاقة حركية E_c ثم إلى طاقة كامنة ثقالية E_pp على المستوي المائل.',
        hint: 'في غياب الاحتكاك (f = 0) تبقى الطاقة الميكانيكية الكلية محفوظة تماماً.',
      },
      {
        title: '3. دراسة تأثير الاحتكاك',
        instruction: 'زد شدة الاحتكاك f وراقب تناقص المسافة القصوى المقطوعة d_max بسبب العمل المقاوم W(f) = -f·d.',
        hint: 'قارن الطاقة الميكانيكية الابتدائية والنهائية للتأكد من ΔE_m = W(f).',
      },
    ],
    examChallengePrompt: 'احسب الطاقة الكامنة المرونية الابتدائية E_pe0 (بالجول J) المخزنة في النابض:',
    examMetricKey: 'epe0',
    examMetricUnit: 'J',
  },

  '2as-u2-conductimetry': {
    id: '2as-u2-conductimetry',
    levelCode: '2AS',
    levelLabel: 'السنة الثانية ثانوي (2AS)',
    stream: 'علوم تجريبية · رياضيات · تقني رياضي',
    trimester: 'الفصل الثاني',
    unitNumberLabel: 'الوحدة 02',
    title: 'تعيين كمية المادة عن طريق الناقلية والمعايرة',
    shortTitle: 'الناقلية والمعايرة بالناقلية',
    category: 'chemistry',
    hoursVolume: '16 ساعة (10 نظري + 6 أعمال مخبرية)',
    targetCompetency:
      'تطبيق قانون كولروش σ = Σλ_i[X_i] في المحاليل الشاردية الممددة، وتفسير تغير الناقلية النوعية أثناء معايرة حمض قوي بأساس قوي لتحديد نقطة التكافؤ بيانياً.',
    redLines: [
      'قانون كولروش صالح فقط للمحاليل الشاردية الممددة (C ≤ 10⁻² mol/L).',
      'يُمنع استخدام تيار مستمر في خلية قياس الناقلية لتجنب ظاهرة الاستقطاب والتحليل الكهربائي.',
      'تُهمل الناقلية الناتجة عن التفكك الذاتي للماء، ويُشترط الانتباه للوحدات: mS/cm و mS·m²/mol و mol/m³.',
    ],
    apparatusSummary: 'خلية قياس الناقلية بصفيحتي بلاتين متوازيتين (ثابت الخلية K = S/L)، سحاحة معايرة NaOH، وجهاز ناقلية رقمي.',
    loupeFocusLabel: 'صفيحتا خلية الناقلية وهجرة الشوارد',
    xAxisLabel: 'حجم NaOH المضاف V_b',
    xAxisUnit: 'mL',
    yAxisLabel: 'الناقلية G(V_b)',
    yAxisUnit: 'mS',
    slopeLabel: 'معدل التغير dG/dV_b',
    slopeUnit: 'mS·mL⁻¹',
    maxTime: 25,
    parameters: [
      {
        key: 'ca',
        label: 'تركيز حمض كلور الماء (HCl)',
        symbol: 'C_a',
        unit: 'mmol/L',
        min: 4,
        max: 16,
        step: 1,
        defaultValue: 10,
      },
      {
        key: 'va',
        label: 'حجم المحلول في البيشر',
        symbol: 'V_a',
        unit: 'mL',
        min: 100,
        max: 250,
        step: 25,
        defaultValue: 200,
      },
      {
        key: 'cb',
        label: 'تركيز محلول الصودا (NaOH)',
        symbol: 'C_b',
        unit: 'mmol/L',
        min: 100,
        max: 300,
        step: 10,
        defaultValue: 200,
      },
    ],
    guidedSteps: [
      {
        title: '1. فهم الناقلية الابتدائية المرتفعة',
        instruction: 'لاحظ أن الناقلية σ₀ مرتفعة جداً عند V_b = 0 بسبب الناقلية المولية العالية لشوارد H₃O⁺ (35.0 mS·m²/mol).',
        hint: 'تضاف كمية كبيرة من الماء المقطر في البيشر لإهمال التمديد أثناء المعايرة.',
      },
      {
        title: '2. متابعة المنحنى ذي الشكل V',
        instruction: 'شغّل سكب NaOH: تتناقص σ لأن شوارد H₃O⁺ السريعة تُستبدل بشوارد Na⁺ الأقل ناقلية، ثم تتزايد بعد التكافؤ بظهور HO⁻.',
        hint: 'نقطة انكسار المستقيمين (الرأس الأدنى) توافق حجم التكافؤ V_bE بدقة.',
      },
      {
        title: '3. التحقق من ميل المستقيمين',
        instruction: 'استخدم أداة المماس قبل التكافؤ وبعده ولاحظ تغير إشارة الميل من سالب إلى موجب.',
        hint: 'احسب C_a = (C_b · V_bE) / V_a وقارنها بقيمة الضبط.',
      },
    ],
    examChallengePrompt: 'حدد حجم التكافؤ V_bE (بوحدة mL) عند النقطة الدنيا لمنحنى الناقلية σ(V_b):',
    examMetricKey: 'vbEq',
    examMetricUnit: 'mL',
  },

  '2as-u3-magnetic-field': {
    id: '2as-u3-magnetic-field',
    levelCode: '2AS',
    levelLabel: 'السنة الثانية ثانوي (2AS)',
    stream: 'علوم تجريبية · رياضيات · تقني رياضي',
    trimester: 'الفصل الثاني',
    unitNumberLabel: 'الوحدة 03',
    title: 'الحقل المغناطيسي المتولد عن تيار كهربائي (الوشيعة الطويلة)',
    shortTitle: 'الحقل المغناطيسي لتيار كهربائي',
    category: 'physics',
    hoursVolume: '10 ساعات (6 نظري + 4 أعمال مخبرية)',
    targetCompetency:
      'تحديد خصائص شعاع الحقل المغناطيسي B داخل وشيعة حلزونية طويلة (الجهة، المنحى، الشدة B = μ₀·n·I)، وتركيب الحقول المغناطيسية مع المركبة الأفقية للحقل الأرضي B_H.',
    redLines: [
      'يُشترط أن تكون الوشيعة طويلة (L ≥ 10·R) لاعتبار الحقل المغناطيسي منتظماً في مركزها.',
      'يُمنع إدخال قانون بيو وسافار التكاملي أو معادلات ماكسويل في الطور الثانوي.',
      'تُحدد جهة شعاع الحقل المغناطيسي بقاعدة اليد اليمنى أو قاعدة إنسان أمبير.',
    ],
    apparatusSummary: 'وشيعة حلزونية نحاسية، مولد تيار مستمر ومعدلة مقاومة، إبرة مغناطيسية (بوصلة) ومسبار جهاز تسلا متر رقمي.',
    loupeFocusLabel: 'انحراف الإبرة المغناطيسية وخطوط الحقل داخل الوشيعة',
    xAxisLabel: 'شدة التيار I',
    xAxisUnit: 'A',
    yAxisLabel: 'شدة الحقل B',
    yAxisUnit: 'mT',
    slopeLabel: 'المعامل التوجيهي dB/dI = μ₀·n',
    slopeUnit: 'mT/A',
    maxTime: 5,
    parameters: [
      {
        key: 'current',
        label: 'شدة التيار الكهربائي I',
        symbol: 'I',
        unit: 'A',
        min: 0,
        max: 5,
        step: 0.2,
        defaultValue: 2.0,
      },
      {
        key: 'turns',
        label: 'عدد حلقات الوشيعة N',
        symbol: 'N',
        unit: 'لفة',
        min: 200,
        max: 1200,
        step: 50,
        defaultValue: 500,
      },
      {
        key: 'lengthCm',
        label: 'طول الوشيعة L',
        symbol: 'L',
        unit: 'cm',
        min: 20,
        max: 60,
        step: 5,
        defaultValue: 40,
      },
      {
        key: 'sourceType',
        label: 'مصدر الحقل المغناطيسي 3D',
        symbol: 'Src',
        unit: '',
        min: 0,
        max: 2,
        step: 1,
        defaultValue: 2,
        options: [
          { value: 0, label: 'سلك مستقيم' },
          { value: 1, label: 'وشيعة مسطحة' },
          { value: 2, label: 'وشيعة حلزونية' },
        ],
      },
      {
        key: 'polarity',
        label: 'جهة التيار الكهربائي',
        symbol: '±',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 1,
        options: [
          { value: 1, label: 'مباشر (+I)' },
          { value: 0, label: 'معكوس (-I)' },
        ],
      },
    ],
    guidedSteps: [
      {
        title: '1. معاينة خطوط الحقل المنتظم',
        instruction: 'مرّر تياراً كهربائياً في الوشيعة الطويلة وراقب اصطفاف خطوط الحقل المتوازية في المركز.',
        hint: 'عكس جهة التيار يعكس فورا القطبين الشمالي والجنوبي للوشيعة واتجاه الإبرة المغناطيسية.',
      },
      {
        title: '2. دراسة التناسب الطردي B(I)',
        instruction: 'شغّل المسح التدريجي للتيار أو غيّر I يدوياً وراقب الخط المستقيم المار بالمبدأ في المنحنى B = f(I).',
        hint: 'ميل المستقيم يساوي μ₀ · (N/L) حيث μ₀ = 4π×10⁻⁷ T·m/A.',
      },
      {
        title: '3. التحقق بالمماس والتسلا متر',
        instruction: 'استخدم أداة المماس لحساب dB/dI واستنتج عدد اللفات في المتر n = N/L.',
        hint: 'لاحظ زاوية انحراف البوصلة θ الناتجة عن محصلة الحقل الأرضي B_H وحقل الوشيعة B.',
      },
    ],
    examChallengePrompt: 'احسب شدة الحقل المغناطيسي B (بوحدة mT) في مركز الوشيعة للتيار المضبوط:',
    examMetricKey: 'bFieldMt',
    examMetricUnit: 'mT',
  },

  '1as-u1-curved-motion': {
    id: '1as-u1-curved-motion',
    levelCode: '1AS',
    levelLabel: 'السنة الأولى ثانوي (1AS)',
    stream: 'جذع مشترك علوم وتكنولوجيا',
    trimester: 'الفصل الأول',
    unitNumberLabel: 'الوحدة 01',
    title: 'القوة والحركات المنحنية ومبدأ العطالة',
    shortTitle: 'القوة والحركات المنحنية',
    category: 'physics',
    hoursVolume: '14 ساعة (8 نظري + 6 أعمال مخبرية)',
    targetCompetency:
      'تمثيل المواضع المتعاقبة لحركة قذيفة بالتصوير المتعاقب، إنشاء أشعة السرعة اللحظية v_i وتغير السرعة Δv، وربط خصائص Δv بالقوة المؤثرة ومبدأ العطالة.',
    redLines: [
      'يُمنع استعمال المعادلات التفاضلية أو الاشتقاق الرياضي في السنة الأولى ثانوي؛ يعتمد التحليل على التصوير المتعاقب (τ) وطريقة التقطيع الزمني.',
      'تُحسب السرعة اللحظية عند الموضع M_i بتقريب: v_i = M_{i-1}M_{i+1} / (2τ).',
      'يُستنتج من تساوي المسافات الأفقية x أن الحركة أفقياً مستقيمة منتظمة (لا توجد قوة أفقية) بينما شاقولياً متغيرة بفعل الثقل P.',
    ],
    apparatusSummary: 'منضدة قذف مخبرية بقاذف نابضي قابل لضبط الزاوية، مسار قذيفة بالتصوير المتعاقب مع أشعة السرعة وتغير السرعة.',
    loupeFocusLabel: 'رصد الموضع المتعاقب وشعاع تغير السرعة Δv',
    xAxisLabel: 'المسافة الأفقية x',
    xAxisUnit: 'm',
    yAxisLabel: 'الارتفاع y(x)',
    yAxisUnit: 'm',
    slopeLabel: 'الميل dy/dx = v_y/v_x',
    slopeUnit: 'rad',
    maxTime: 2.5,
    parameters: [
      {
        key: 'motionType',
        label: 'نوع الحركة بالتصوير المتعاقب',
        symbol: 'M',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'حركة قذيفة (قطعي)' },
          { value: 1, label: 'حركة دائرية منتظمة' },
        ],
      },
      {
        key: 'v0',
        label: 'السرعة الابتدائية للقذف',
        symbol: 'v₀',
        unit: 'm/s',
        min: 4,
        max: 14,
        step: 0.5,
        defaultValue: 9.0,
      },
      {
        key: 'angleDeg',
        label: 'زاوية القذف α',
        symbol: 'α',
        unit: '°',
        min: 15,
        max: 75,
        step: 5,
        defaultValue: 45,
      },
      {
        key: 'h0',
        label: 'الارتفاع الابتدائي للطاولة',
        symbol: 'h₀',
        unit: 'm',
        min: 0,
        max: 2.0,
        step: 0.2,
        defaultValue: 0.4,
      },
    ],
    guidedSteps: [
      {
        title: '1. إطلاق القذيفة ورصد التصوير المتعاقب',
        instruction: 'أطلق الكرية وشاهد المواضع المتتالية M₀, M₁, M₂... الملتقطة خلال فواصل زمنية متساوية τ.',
        hint: 'المساقط الأفقية للمواضع متساوية البعد، مما يثبت مبدأ العطالة على المحور الأفقي Ox.',
      },
      {
        title: '2. تحليل أشعة السرعة v و Δv',
        instruction: 'راقب اتجاه شعاع تغير السرعة Δv في المشهد ثلاثي الأبعاد عند كل موضع.',
        hint: 'شعاع Δv شاقولي دائماً ومتجه نحو الأسفل (نفس جهة قوة الثقل P) وطويلته ثابتة.',
      },
      {
        title: '3. الذروة والمدى الأفقي',
        instruction: 'استخدم أداة المماس عند قمة المسار: يصبح المماس أفقياً (الميل = 0) لأن المركبة الشاقولية v_y تنعدم.',
        hint: 'تتحقق أبعد مسافة أفقية (المدى) من مستوى الأرض عند زاوية قذف α = 45°.',
      },
    ],
    examChallengePrompt: 'حدد المدى الأفقي الأقصى x_max (بوحدة المتر m) الذي تبلغه القذيفة عند بلوغ الأرض:',
    examMetricKey: 'rangeX',
    examMetricUnit: 'm',
  },

  '1as-u2-refraction': {
    id: '1as-u2-refraction',
    levelCode: '1AS',
    levelLabel: 'السنة الأولى ثانوي (1AS)',
    stream: 'جذع مشترك علوم وتكنولوجيا',
    trimester: 'الفصل الثاني',
    unitNumberLabel: 'الوحدة 02',
    title: 'انكسار الضوء وقانونا ديكارت والانعكاس الكلي',
    shortTitle: 'انكسار الضوء والانعكاس الكلي',
    category: 'physics',
    hoursVolume: '10 ساعات (6 نظري + 4 أعمال مخبرية)',
    targetCompetency:
      'التحقق التجريبي من قانوني ديكارت للانكسار n₁·sin(i₁) = n₂·sin(i₂)، تعيين قرينة الانكسار لوسط شفاف، وتحديد الزاوية الحدية i_lim لحدوث ظاهرة الانعكاس الكلي.',
    redLines: [
      'يُمنع إدخال ظاهرة التداخل أو الانعراج الموجي للضوء في السنة الأولى ثانوي (يُقتصر على البصريات الهندسية).',
      'تُقاس زاويتا الورود i₁ والانكسار i₂ دائماً بالنسبة للناظم على السطح الكاسر وليس بالنسبة للسطح نفسه.',
      'ظاهرة الانعكاس الكلي لا تحدث إلا عند انتقال الضوء من وسط أكثر كسراً إلى وسط أقل كسراً (n₁ > n₂) وبشرط i₁ > i_lim.',
    ],
    apparatusSummary: 'قرص بصري مدرّج بالدرجات، منبع ليزر أحادي اللون قابل للتدوير، ونصف أسطوانة زجاجية بقرينة انكسار IOR قابلة للضبط.',
    loupeFocusLabel: 'نقطة الورود على الناظم وزاوية الانكسار i₂',
    xAxisLabel: 'زاوية الورود i₁',
    xAxisUnit: '°',
    yAxisLabel: 'زاوية الانكسار i₂',
    yAxisUnit: '°',
    slopeLabel: 'معدل التغير di₂/di₁',
    slopeUnit: '°/°',
    maxTime: 85,
    parameters: [
      {
        key: 'i1Deg',
        label: 'زاوية الورود i₁',
        symbol: 'i₁',
        unit: '°',
        min: 0,
        max: 85,
        step: 1,
        defaultValue: 35,
      },
      {
        key: 'n1',
        label: 'قرينة انكسار وسط الورود n₁',
        symbol: 'n₁',
        unit: '',
        min: 1.0,
        max: 1.65,
        step: 0.05,
        defaultValue: 1.0,
      },
      {
        key: 'n2',
        label: 'قرينة انكسار وسط الانكسار n₂',
        symbol: 'n₂',
        unit: '',
        min: 1.0,
        max: 1.75,
        step: 0.02,
        defaultValue: 1.48,
      },
    ],
    guidedSteps: [
      {
        title: '1. التحقق من قانون ديكارت الأول والثاني',
        instruction: 'حرّك منبع الليزر (زاوية الورود i₁) للانتقال من الهواء (n₁=1.00) إلى الزجاج (n₂=1.48).',
        hint: 'عند الانتقال نحو وسط أكثر كسراً ينكسر الشعاع مقترباً من الناظم (i₂ < i₁).',
      },
      {
        title: '2. عكس جهتي الوسطين واستكشاف الانعكاس الكلي',
        instruction: 'اجعل n₁ = 1.48 (زجاج) و n₂ = 1.00 (هواء)، ثم زد زاوية الورود i₁ تدريجياً حتى تتجاوز الزاوية الحدية.',
        hint: 'تحسب الزاوية الحدية بالعلاقة sin(i_lim) = n₂ / n₁، وبعدها ينعكس الشعاع كلياً داخل الزجاج.',
      },
      {
        title: '3. استغلال المنحنى والمماس',
        instruction: 'راقب انحناء المنحنى i₂(i₁) وتوقفه عند بلوغ الانعكاس الكلي، واقرأ قيمتي sin(i₁) و sin(i₂).',
        hint: 'تبقى النسبة sin(i₁)/sin(i₂) ثابتة ومساوية لـ n₂/n₁ مهما تغيرت زاوية الورود.',
      },
    ],
    examChallengePrompt: 'أوجد قيمة زاوية الانكسار i₂ (أو الزاوية الحدية i_lim عند الانعكاس الكلي) بالدرجات (°):',
    examMetricKey: 'refractedOrLimDeg',
    examMetricUnit: '°',
  },
};

export const CURRICULUM_TREE: LevelNode[] = [
  {
    code: '3AS',
    title: 'السنة الثالثة ثانوي (3AS)',
    subtitle: 'شعبة البكالوريا — 6 وحدات تجريبية وفق التدرجات 2026–2027',
    streams: [
      {
        id: '3as-sci-math',
        title: 'علوم تجريبية / رياضيات / تقني رياضي',
        trimesters: [
          {
            id: '3as-t1',
            title: 'الفصل الأول',
            unitIds: ['3as-u1-kinetics', '3as-u2-mechanics'],
          },
          {
            id: '3as-t2',
            title: 'الفصل الثاني',
            unitIds: ['3as-u3-rc-rl', '3as-u4-acids-bases', '3as-u5-nuclear'],
          },
          {
            id: '3as-t3',
            title: 'الفصل الثالث',
            unitIds: ['3as-u6-esterification'],
          },
        ],
      },
    ],
  },
  {
    code: '2AS',
    title: 'السنة الثانية ثانوي (2AS)',
    subtitle: 'الطاقة، الناقلية، والحقل المغناطيسي — 3 وحدات أساسية',
    streams: [
      {
        id: '2as-sci-math',
        title: 'علوم تجريبية / رياضيات / تقني رياضي',
        trimesters: [
          {
            id: '2as-t1',
            title: 'الفصل الأول',
            unitIds: ['2as-u1-work-energy'],
          },
          {
            id: '2as-t2',
            title: 'الفصل الثاني',
            unitIds: ['2as-u2-conductimetry', '2as-u3-magnetic-field'],
          },
        ],
      },
    ],
  },
  {
    code: '1AS',
    title: 'السنة الأولى ثانوي (1AS)',
    subtitle: 'ميكانيك القذائف والبصريات الهندسية — وحدتان أساسيتان',
    streams: [
      {
        id: '1as-st',
        title: 'جذع مشترك علوم وتكنولوجيا',
        trimesters: [
          {
            id: '1as-t1',
            title: 'الفصل الأول',
            unitIds: ['1as-u1-curved-motion'],
          },
          {
            id: '1as-t2',
            title: 'الفصل الثاني',
            unitIds: ['1as-u2-refraction'],
          },
        ],
      },
    ],
  },
];

export const ALL_UNITS: UnitSpec[] = Object.values(UNITS_MAP);

export function getDefaultParams(unitId: UnitId): Record<string, number> {
  const unit = UNITS_MAP[unitId];
  const params: Record<string, number> = {};
  for (const p of unit.parameters) {
    params[p.key] = p.defaultValue;
  }
  return params;
}
