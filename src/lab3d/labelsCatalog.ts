import { UnitId } from '../data/curriculum';

export interface FloatingLabelDef {
  id: string;
  title: string;
  roleHint: string;
  anchor: [number, number, number];
  stemPx?: number;
  dynamicValue?: string;
}

export interface HoveredSampleInfo {
  index: number;
  timeMin: number;
}

const SAMPLE_CUP_COORDS: [number, number, number][] = (() => {
  const coords: [number, number, number][] = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      coords.push([
        -0.421 + col * 0.048,
        row === 0 ? 0.072 : 0.154,
        row === 0 ? 0.025 : -0.044,
      ]);
    }
  }
  return coords;
})();

/**
 * Returns the complete list of 3D-anchored Floating Instrument Labels for the active unit and sub-mode.
 * Coordinates match the exact 3D apparatus geometry in src/lab3d/.
 */
export function getLabelsForUnit(
  unitId: UnitId,
  vs: Record<string, number>,
  hoveredSample?: HoveredSampleInfo | null,
): FloatingLabelDef[] {
  // ===========================================================================
  // 3AS UNIT 1: Kinetics (4 Blender GLB experiments on bench.glb at 1:1 metric scale)
  // ===========================================================================
  if (unitId === '3as-u1-kinetics') {
    const method = Math.round(vs.unit1Method ?? 0);

    if (method === 0) {
      const vAdded = vs.buretteVolumeAddedMl ?? 0;
      const activeIdx = Math.round(vs.activeSampleIndex ?? -1);
      const titratedCount = Math.round(vs.titratedCount ?? 0);

      let cupAnchor: [number, number, number] = [-0.325, 0.155, -0.044];
      let cupDynamic: string | undefined = `${titratedCount}/10`;

      if (hoveredSample && hoveredSample.index >= 0 && hoveredSample.index < SAMPLE_CUP_COORDS.length) {
        cupAnchor = SAMPLE_CUP_COORDS[hoveredSample.index];
        const isDone = (vs[`cupTitrated_${hoveredSample.index}`] ?? 0) > 0.5;
        cupDynamic = isDone
          ? `${hoveredSample.index + 1} ✓`
          : `${hoveredSample.index + 1}`;
      } else if (activeIdx >= 0 && activeIdx < SAMPLE_CUP_COORDS.length) {
        cupAnchor = SAMPLE_CUP_COORDS[activeIdx];
        cupDynamic = `${activeIdx + 1}`;
      }

      return [
        {
          id: 'u1-burette',
          title: 'سحاحة 50 mL',
          dynamicValue: `${vAdded.toFixed(2)} mL`,
          roleHint:
            'تُملأ بمحلول ثيوكبريتات الصوديوم لمعايرة ثنائي اليود وتحديد حجم التكافؤ V_E.',
          anchor: [0.135, 0.36, 0.005],
          stemPx: 14,
        },
        {
          id: 'u1-erlenmeyer',
          title: 'بيشر المعايرة',
          roleHint:
            'يُفرغ فيه الكأس المبرّد أثناء التنقيط من السحاحة حتى زوال اللون عند التكافؤ.',
          anchor: [0.135, 0.13, 0.005],
          stemPx: 14,
        },
        {
          id: 'u1-stirrer',
          title: 'محرك مغناطيسي',
          roleHint:
            'يدوّر القضيب المغناطيسي داخل البيشر لضمان تجانس المزيج التفاعلي.',
          anchor: [0.135, 0.025, 0.085],
          stemPx: 12,
        },
        {
          id: 'u1-icebath',
          title: 'حمام جليدي',
          dynamicValue: `${(vs.iceBathTempC ?? 25).toFixed(1)} °C`,
          roleHint:
            'يُوضع فيه الكأس المختار لإيقاف التفاعل فوراً بالتبريد المفاجئ إلى 0°C.',
          anchor: [-0.072, 0.06, -0.015],
          stemPx: 14,
        },
        {
          id: 'u1-icebottle',
          title: 'قارورة ماء مثلج',
          roleHint:
            'تُستعمل لتبريد العينات وتخفيفها بالماء المثلج لإيقاف التفاعل كيميائياً وحرارياً.',
          anchor: [-0.144, 0.12, -0.082],
          stemPx: 14,
        },
        {
          id: 'u1-cups',
          title: '10 عينات',
          dynamicValue: cupDynamic,
          roleHint:
            '10 كؤوس متماثلة (1 إلى 10 بحجم 10 mL لكل كأس)؛ انقر على أي كأس لنقله إلى الحمام الجليدي.',
          anchor: cupAnchor,
          stemPx: 14,
        },
        {
          id: 'u1-starch',
          title: 'صمغ النشاء',
          roleHint:
            'كاشف لوني يُضاف قبيل التكافؤ لتكوين معقد أزرق نيلي داكن مع I₂.',
          anchor: [0.02, 0.105, 0.026],
          stemPx: 14,
        },
        {
          id: 'u1-stopwatch',
          title: 'ميقتية رقمية',
          dynamicValue: `${Math.floor((vs.stopwatchSec ?? 0) / 60).toFixed(0)}:${String(Math.floor((vs.stopwatchSec ?? 0) % 60)).padStart(2, '0')}`,
          roleHint:
            'تقيس الزمن المنقضي للتفاعل الكيميائي بدقة.',
          anchor: [0.398, 0.088, 0.012],
          stemPx: 14,
        },
        {
          id: 'u1-mixers',
          title: 'كؤوس المتفاعلين والمزيج',
          roleHint:
            'اسحب كأسي S₂O₈²⁻ و KI إلى البيشر الرئيسي لتحضير المزيج التفاعلي عند t = 0.',
          anchor: [0.238, 0.088, 0.145],
          stemPx: 14,
        },
      ];
    }

    if (method === 1) {
      return [
        {
          id: 'u1c-reactants',
          title: 'كأسا المذيب والمتفاعل',
          roleHint:
            'اسحب كأس المذيب (ماء+أسيتون) ثم كأس R-Cl إلى بيشر التفاعل لبدء المتابعة.',
          anchor: [0.004, 0.068, 0.128],
          stemPx: 14,
        },
        {
          id: 'u1c-cell',
          title: 'خلية الناقلية',
          roleHint:
            'صفيحتا بلاتين مغمورتان في المحلول لقياس تغير الناقلية الكهربائية.',
          anchor: [0.115, 0.2, 0.005],
          stemPx: 14,
        },
        {
          id: 'u1c-beaker',
          title: 'بيشر التفاعل',
          roleHint:
            'يحوي المزيج التفاعلي فوق المحرك المغناطيسي.',
          anchor: [0.115, 0.115, 0.005],
          stemPx: 14,
        },
        {
          id: 'u1c-meter',
          title: 'جهاز الناقلية',
          dynamicValue: `${(vs.sigmaVal ?? 0).toFixed(2)} mS/cm`,
          roleHint:
            'يعرض الناقلية النوعية σ(t) والناقلية G(t) لحظياً.',
          anchor: [-0.18, 0.135, 0.02],
          stemPx: 14,
        },
        {
          id: 'u1c-stopwatch',
          title: 'ميقتية رقمية',
          dynamicValue: `${Math.floor((vs.stopwatchSec ?? 0) / 60).toFixed(0)}:${String(Math.floor((vs.stopwatchSec ?? 0) % 60)).padStart(2, '0')}`,
          roleHint: 'تسجل زمن المتابعة بالناقلية لحظياً.',
          anchor: [0.34, 0.088, 0.012],
          stemPx: 14,
        },
      ];
    }

    if (method === 2) {
      return [
        {
          id: 'u1p-reactants',
          title: 'حمض HCl وشريط Mg(s)',
          roleHint:
            'اسحب كأس HCl ثم زجاجة الساعة الحاملة لشريط المغنيزيوم Mg(s) إلى الدورق قبل إحكام السدادة.',
          anchor: [0.002, 0.068, 0.128],
          stemPx: 14,
        },
        {
          id: 'u1p-flask',
          title: 'دورق التفاعل',
          roleHint:
            'وعاء محكم الإغلاق يتفاعل فيه المغنيزيوم مع الحمض منتجاً غاز H₂.',
          anchor: [0.115, 0.185, 0.005],
          stemPx: 14,
        },
        {
          id: 'u1p-tube',
          title: 'أنبوب التوصيل',
          roleHint:
            'ينقل ضغط الغاز المتصاعد إلى حساس جهاز قياس الضغط.',
          anchor: [0.01, 0.215, -0.005],
          stemPx: 14,
        },
        {
          id: 'u1p-manometer',
          title: 'مقياس الضغط',
          dynamicValue: `${(vs.pressureHpa ?? 1013).toFixed(0)} hPa`,
          roleHint:
            'يقيس الضغط الكلي للغاز P(t) لحظياً.',
          anchor: [-0.195, 0.135, 0.02],
          stemPx: 14,
        },
        {
          id: 'u1p-stopwatch',
          title: 'ميقتية رقمية',
          dynamicValue: `${Math.floor((vs.stopwatchSec ?? 0) / 60).toFixed(0)}:${String(Math.floor((vs.stopwatchSec ?? 0) % 60)).padStart(2, '0')}`,
          roleHint: 'تسجل الزمن الموافق لتغير الضغط.',
          anchor: [0.34, 0.088, 0.012],
          stemPx: 14,
        },
      ];
    }

    return [
      {
        id: 'u1g-reactants',
        title: 'حمض HCl وشريط Mg(s)',
        roleHint:
          'اسحب كأس HCl ثم شريط المغنيزيوم الصلب Mg(s) إلى الدورق، ثم أغلق السدادة لبدء جمع غاز H₂.',
        anchor: [-0.33, 0.068, 0.128],
        stemPx: 14,
      },
      {
        id: 'u1g-flask',
        title: 'دورق التفاعل',
        roleHint:
          'دورق مسدود بإحكام يتفاعل فيه المغنيزيوم مع الحمض منطلقاً غاز H₂.',
        anchor: [-0.245, 0.16, 0.01],
        stemPx: 14,
      },
      {
        id: 'u1g-tube',
        title: 'أنبوب الغاز',
        roleHint:
          'ينقل غاز الهيدروجين المنطلق إلى المخبار المدرّج المنكوس.',
        anchor: [-0.03, 0.205, 0.005],
        stemPx: 14,
      },
      {
        id: 'u1g-cylinder',
        title: 'مخبار مدرّج (100 mL)',
        dynamicValue: `${(vs.gasVolumeMl ?? 0).toFixed(1)} mL`,
        roleHint:
          'يتجمع فيه غاز H₂ دافعاً الماء نحو الأسفل لقراءة حجم الغاز.',
        anchor: [0.16, 0.28, 0.0],
        stemPx: 14,
      },
      {
        id: 'u1g-trough',
        title: 'حوض مائي',
        roleHint:
          'حوض مائي شفاف لتجميع الغاز المنطلق بإزاحة الماء.',
        anchor: [0.16, 0.095, 0.095],
        stemPx: 12,
      },
      {
        id: 'u1g-console',
        title: 'ميقتية رقمية',
        dynamicValue: `${Math.floor((vs.stopwatchSec ?? 0) / 60).toFixed(0)}:${String(Math.floor((vs.stopwatchSec ?? 0) % 60)).padStart(2, '0')}`,
        roleHint:
          'تسجل الزمن أثناء قياس حجم الغاز المنطلق V_gaz(t).',
        anchor: [-0.425, 0.092, 0.01],
        stemPx: 14,
      },
    ];
  }

  // ===========================================================================
  // 3AS UNIT 2: Mechanics (Vertical Fall / Projectile / Inclined Plane)
  // ===========================================================================
  if (unitId === '3as-u2-mechanics') {
    const subIdx = Math.round(vs.subSimIndex ?? 0);

    if (subIdx === 0) {
      const yBall = 3.35 - Math.max(0, Math.min(1, vs.fallProgress ?? 0)) * 2.95;
      const bodyType = Math.round(vs.bodyType ?? 0);
      const isFreeFall = (vs.isFreeFall ?? 0) > 0.5;
      const bodyName =
        bodyType === 0
          ? 'بالون هواء'
          : bodyType === 1
            ? 'مظلة ورقية'
            : 'كرية فولاذية';

      return [
        {
          id: 'u2f-stand',
          title: 'المحور Oz',
          dynamicValue: `${(vs.zCurM ?? 0).toFixed(2)} m`,
          roleHint:
            'مسطرة شاقولية وفق المحور Oz لقياس مواضع التصوير المتعاقب أثناء السقوط.',
          anchor: [-0.66, 2.25, 0.0],
          stemPx: 14,
        },
        {
          id: 'u2f-sensor-clamp',
          title: 'لاقط الحركة',
          roleHint:
            'يحرر الجسم عند t = 0 دون سرعة ابتدائية ويسجل الموضع والسرعة.',
          anchor: [0.15, 3.82, 0.0],
          stemPx: 14,
        },
        {
          id: 'u2f-ball',
          title: bodyName,
          dynamicValue: `${(vs.vCur ?? 0).toFixed(2)} m/s`,
          roleHint: isFreeFall
            ? 'يخضع الجسم لثقله P⃗ فقط بتسارع a = g.'
            : 'يخضع الجسم لثقله P⃗ ودافعة أرخميدس Π⃗ والاحتكاك f⃗.',
          anchor: [0.34, yBall + 0.14, 0.0],
          stemPx: 14,
        },
        {
          id: 'u2f-monitor',
          title: 'محلل السرعة',
          dynamicValue: `${(vs.vCur ?? 0).toFixed(2)} m/s`,
          roleHint:
            'يعرض السرعة اللحظية v(t) والتسارع والسرعة الحدية.',
          anchor: [1.65, 1.32, -0.15],
          stemPx: 14,
        },
      ];
    }

    if (subIdx === 1) {
      const xRange = vs.xRange ?? 1;
      const yApex = vs.yApex ?? 1.5;
      const scaleX = 4.45 / Math.max(xRange, 2.0);
      const scaleY = Math.min(scaleX, 2.45 / Math.max(yApex, 1.5));
      const bx = -2.25 + 0.35 + (vs.xCur ?? 0) * scaleX;
      const by = 0.14 + (vs.yCur ?? 0) * scaleY;
      const ax = -2.25 + 0.35 + (vs.xApex ?? 0) * scaleX;
      const ay = 0.14 + yApex * scaleY;

      return [
        {
          id: 'u2p-cannon',
          title: 'قاذف القذيفة',
          dynamicValue: `α = ${(vs.angleDeg ?? 45).toFixed(0)}°`,
          roleHint:
            'يطلق القذيفة بسرعة ابتدائية v₀ وبزاوية قذف α قابلة للضبط في حقل الجاذبية المنتظم.',
          anchor: [-2.25, 0.14 + (vs.h0 ?? 1.2) * scaleY + 0.32, 0.0],
          stemPx: 20,
        },
        {
          id: 'u2p-ball',
          title: 'القذيفة',
          dynamicValue: `y = ${(vs.yCur ?? 0).toFixed(2)} m`,
          roleHint:
            'حركتها مركبة من حركة أفقية منتظمة وحركة شاقولية متغيرة بانتظام.',
          anchor: [bx, by + 0.22, 0.0],
          stemPx: 14,
        },
        {
          id: 'u2p-apex',
          title: 'الذروة S',
          roleHint:
            'أعلى نقطة في المسار القطعي وتنعدم عندها المركبة الشاقولية للسرعة.',
          anchor: [ax, ay + 0.15, 0.0],
          stemPx: 14,
        },
        {
          id: 'u2p-monitor',
          title: 'التتبع البالستي',
          roleHint:
            'يعرض المدى الأفقي وإحداثيات الذروة ومركبتي السرعة لحظياً.',
          anchor: [2.05, 0.94, -1.25],
          stemPx: 14,
        },
      ];
    }

    const hingeX = -0.15;
    const hingeY = 0.18;
    const inclineTrackLen = 2.6;
    const horizTrackLen = 2.55;
    const angleRad = ((vs.angleDeg ?? 25) * Math.PI) / 180;
    const onIncline = (vs.onIncline ?? 1) > 0.5;
    const incProg = Math.max(0, Math.min(1, vs.inclineProgress ?? 0));
    const horProg = Math.max(0, Math.min(1, vs.horizProgress ?? 0));
    let cartX = hingeX;
    let cartY = hingeY;
    if (onIncline) {
      const localS = (-inclineTrackLen + 0.42) * (1 - incProg);
      cartX = hingeX + localS * Math.cos(angleRad);
      cartY = hingeY - localS * Math.sin(angleRad);
    } else {
      cartX = hingeX + horProg * (horizTrackLen - 0.55);
      cartY = hingeY;
    }

    return [
      {
        id: 'u2i-incline',
        title: 'المستوي المائل',
        dynamicValue: `${(vs.angleDeg ?? 25).toFixed(0)}°`,
        roleHint:
          'تنزلق عليه العربة تحت تأثير مركبة الثقل وقوة الاحتكاك.',
        anchor: [-1.45, 0.95, 0.0],
        stemPx: 14,
      },
      {
        id: 'u2i-cart',
        title: 'العربة',
        dynamicValue: `${(vs.vCur ?? 0).toFixed(2)} m/s`,
        roleHint:
          'توضح تمثيل القوى الثلاث المؤثرة أثناء الحركة.',
        anchor: [cartX, cartY + 0.42, 0.0],
        stemPx: 14,
      },
      {
        id: 'u2i-gate',
        title: 'اللاقط الضوئي',
        roleHint:
          'يقيس سرعة العربة عند نهاية المستوي المائل.',
        anchor: [hingeX, hingeY + 0.48, 0.0],
        stemPx: 14,
      },
      {
        id: 'u2i-monitor',
        title: 'شاشة القياس',
        roleHint:
          'تسجل قيم السرعة والتسارع للتحقق من القانون الثاني لنيوتن.',
        anchor: [1.85, 0.94, -1.2],
        stemPx: 14,
      },
    ];
  }

  // ===========================================================================
  // 3AS UNIT 3: RC & RL Electric Circuits
  // ===========================================================================
  if (unitId === '3as-u3-rc-rl') {
    const isRL = (vs.isRL ?? 0) > 0.5;
    const sw = Math.round(vs.switchPos ?? 1);
    const expIdx = Math.round(vs.unit3ExpIdx ?? 1);
    const labels: FloatingLabelDef[] = [
      {
        id: 'u3-gen',
        title: 'المولد E',
        dynamicValue: `${(vs.emf ?? 6).toFixed(1)} V`,
        roleHint: 'يغذي الدارة بتوتر كهربائي مستمر.',
        anchor: [-0.36, 0.08, -0.05],
        stemPx: 14,
      },
      {
        id: 'u3-switch',
        title: 'القاطعة / البادلة K',
        dynamicValue: `${sw}`,
        roleHint: 'تحوّل الدارة بين الشحن والتفريغ والدارة المفتوحة.',
        anchor: [-0.22, 0.09, 0.06],
        stemPx: 14,
      },
      isRL
        ? {
            id: 'u3-coil',
            title: 'الوشيعة (L, r)',
            dynamicValue: `${(vs.iCurMa ?? 0).toFixed(1)} mA`,
            roleHint: 'تمانع تغيرات شدة التيار لحظياً وتخزن طاقة مغناطيسية.',
            anchor: [0.14, 0.09, 0.05],
            stemPx: 14,
          }
        : {
            id: 'u3-capacitor',
            title: 'المكثفة C',
            dynamicValue: `${(vs.uCCur ?? 0).toFixed(2)} V`,
            roleHint: 'تخزن الشحنات الكهربائية وطاقة كهربائية بين لبوسيها.',
            anchor: [expIdx === 5 ? -0.07 : 0.14, 0.08, 0.05],
            stemPx: 14,
          },
    ];
    if (expIdx === 5 || expIdx === 0) {
      labels.push({
        id: 'u3-scope',
        title: 'راسم الاهتزاز المهبطي',
        dynamicValue: `τ = ${(vs.tauMs ?? 0).toFixed(2)} ms`,
        roleHint: 'يعرض التطور اللحظي للتوتر والتيار مع الزمن.',
        anchor: [0.18, 0.21, -0.07],
        stemPx: 16,
      });
    } else {
      labels.push({
        id: 'u3-ammeter',
        title: 'الأمبيرمتر A',
        dynamicValue: `${(vs.iCurMa ?? 0).toFixed(1)} mA`,
        roleHint: 'يقيس شدة التيار الكهربائي اللحظية في الفرع.',
        anchor: [-0.06, 0.14, -0.11],
        stemPx: 14,
      });
    }
    return labels;
  }

  // ===========================================================================
  // 3AS UNIT 4: Acid-Base pH Titration
  // ===========================================================================
  if (unitId === '3as-u4-acids-bases') {
    return [
      {
        id: 'u4-burette',
        title: 'سحاحة 50mL',
        dynamicValue: `${(vs.vAddedMl ?? 0).toFixed(1)} mL`,
        roleHint:
          'تُسكب منها قاعدة المعايرة تدريجياً في البيشر لرصد تغيرات الـ pH.',
        anchor: [0.0, 4.05, 0.0],
        stemPx: 16,
      },
      {
        id: 'u4-beaker',
        title: 'بيشر المعايرة',
        roleHint:
          'يحتوي على المحلول المعايَر ويتغير لونه عند مجال الكاشف المختار.',
        anchor: [-0.45, 1.28, 0.32],
        stemPx: 14,
      },
      {
        id: 'u4-probe',
        title: 'مسبار pH',
        dynamicValue: `pH ${(vs.phVal ?? 3.0).toFixed(2)}`,
        roleHint:
          'يغمر في المزيج لقياس درجة الحموضة pH بدقة.',
        anchor: [0.34, 1.98, 0.08],
        stemPx: 14,
      },
      {
        id: 'u4-meter',
        title: 'جهاز pH-متر',
        roleHint:
          'يعرض قيمة الـ pH اللحظية.',
        anchor: [1.85, 0.98, 0.12],
        stemPx: 14,
      },
      {
        id: 'u4-indicator',
        title: 'كاشف ملون',
        roleHint:
          'يساعد في التحقق البصري من نقطة التكافؤ.',
        anchor: [-1.35, 0.80, 0.95],
        stemPx: 14,
      },
    ];
  }

  // ===========================================================================
  // 3AS UNIT 5: Nuclear Decay & Geiger Counter
  // ===========================================================================
  if (unitId === '3as-u5-nuclear') {
    return [
      {
        id: 'u5-sample',
        title: 'عينة مشعة',
        dynamicValue: `${Math.round((vs.remainingFrac ?? 1) * 100)}%`,
        roleHint:
          'تتناقص أنويتها المشعة عشوائياً وفق قانون التناقص الإشعاعي.',
        anchor: [-1.45, 1.44, 0.0],
        stemPx: 14,
      },
      {
        id: 'u5-collimator',
        title: 'موجّه رصاصي',
        roleHint:
          'يوجه الإشعاعات النووية المنبعثة نحو نافذة الكشف.',
        anchor: [-0.78, 1.04, 0.0],
        stemPx: 14,
      },
      {
        id: 'u5-geiger',
        title: 'أنبوب غايغر',
        roleHint:
          'يكشف الجسيمات المؤينة ويحولها إلى نبضات كهربائية.',
        anchor: [0.55, 1.12, 0.0],
        stemPx: 14,
      },
      {
        id: 'u5-counter',
        title: 'العدّاد الرقمي',
        dynamicValue: `${Math.round(vs.geigerCps ?? 0)} CPS`,
        roleHint:
          'يحسب عدد التفككات في الثانية لمتابعة النشاط الإشعاعي.',
        anchor: [1.75, 1.00, 0.52],
        stemPx: 14,
      },
    ];
  }

  // ===========================================================================
  // 3AS UNIT 6: Esterification & Reflux
  // ===========================================================================
  if (unitId === '3as-u6-esterification') {
    return [
      {
        id: 'u6-mantle',
        title: 'مسخن كروي',
        roleHint:
          'يرفع درجة حرارة المزيج لتسريع تفاعل الأسترة.',
        anchor: [0.0, 0.58, 0.68],
        stemPx: 14,
      },
      {
        id: 'u6-flask',
        title: 'حوجلة التفاعل',
        dynamicValue: `${(100 * (vs.esterRatio ?? 0)).toFixed(0)}%`,
        roleHint:
          'تجمع الحمض الكربوكسيلي والكحول مع حمض الكبريت.',
        anchor: [0.42, 1.38, 0.25],
        stemPx: 14,
      },
      {
        id: 'u6-condenser',
        title: 'مكثف ليبيغ',
        roleHint:
          'يكثف الأبخرة المتصاعدة ويعيدها للحوجلة.',
        anchor: [0.0, 3.35, 0.0],
        stemPx: 16,
      },
    ];
  }

  // ===========================================================================
  // 2AS UNIT 1: Work & Elastic Potential Energy
  // ===========================================================================
  if (unitId === '2as-u1-work-energy') {
    const comp = vs.springCompressionRatio ?? 0;
    const sNorm = vs.sNorm ?? 0;
    const springScale = Math.max(0.38, 1 - comp * 0.55);
    const blockX = Math.min(2.65, 0.12 + springScale * 0.95 + 0.21 + sNorm * 2.15);
    const angleRad = ((vs.angleDeg ?? 15) * Math.PI) / 180;
    const bxW = -1.6 + blockX * Math.cos(angleRad);
    const byW = 0.4 + blockX * Math.sin(angleRad) + 0.35;

    return [
      {
        id: '2u1-spring',
        title: 'النابض المرن',
        dynamicValue: `${(vs.epeNow ?? 0).toFixed(2)} J`,
        roleHint:
          'يخزن طاقة كامنة مرونية تتحول عند تحريره إلى طاقة حركية.',
        anchor: [-1.05, 0.68, 0.0],
        stemPx: 14,
      },
      {
        id: '2u1-block',
        title: 'الجسم المنزلق',
        dynamicValue: `${(vs.ecNow ?? 0).toFixed(2)} J`,
        roleHint:
          'يكتسب طاقة حركية على المسار.',
        anchor: [bxW, byW, 0.0],
        stemPx: 14,
      },
      {
        id: '2u1-gate',
        title: 'بوابة ضوئية',
        roleHint:
          'تقيس سرعة الجسم عند مروره بها.',
        anchor: [0.35, 1.08, 0.0],
        stemPx: 14,
      },
    ];
  }

  // ===========================================================================
  // 2AS UNIT 2: Conductimetric Titration
  // ===========================================================================
  if (unitId === '2as-u2-conductimetry') {
    return [
      {
        id: '2u2-burette',
        title: 'سحاحة 25mL',
        dynamicValue: `${(vs.vbNow ?? 0).toFixed(1)} mL`,
        roleHint:
          'تضيف محلول الصود NaOH تدريجياً لمتابعة تغير الناقلية.',
        anchor: [0.0, 4.02, 0.0],
        stemPx: 16,
      },
      {
        id: '2u2-beaker',
        title: 'بيشر المعايرة',
        roleHint:
          'يحتوي على محلول الحمض المعايَر.',
        anchor: [-0.45, 1.24, 0.3],
        stemPx: 14,
      },
      {
        id: '2u2-cell',
        title: 'خلية الناقلية',
        roleHint:
          'مسبار مغمور في البيشر يقيس الناقلية الكهربائية G.',
        anchor: [0.3, 1.92, 0.08],
        stemPx: 14,
      },
      {
        id: '2u2-meter',
        title: 'جهاز الناقلية',
        dynamicValue: `${(vs.gVal ?? 0).toFixed(2)} mS`,
        roleHint:
          'يعرض قيمة الناقلية G بدلالة الحجم المضاف.',
        anchor: [1.75, 0.92, 0.15],
        stemPx: 14,
      },
    ];
  }

  // ===========================================================================
  // 2AS UNIT 3: Magnetic Field
  // ===========================================================================
  if (unitId === '2as-u3-magnetic-field') {
    const sourceType = Math.round(vs.sourceType ?? 2);
    const compassPos: [number, number, number] =
      sourceType === 0
        ? [0.62, 0.92, 0.0]
        : sourceType === 1
          ? [0.0, 0.92, 0.0]
          : [1.5, 0.36, 0.55];

    return [
      {
        id: '2u3-source',
        title:
          sourceType === 0
            ? 'السلك المستقيم'
            : sourceType === 1
              ? 'وشيعة مسطحة'
              : 'وشيعة حلزونية',
        roleHint:
          'تولّد حقلاً مغناطيسياً B⃗ تتناسب شدته طردياً مع شدة التيار I.',
        anchor: [0.0, sourceType === 0 ? 1.85 : 1.28, 0.0],
        stemPx: 14,
      },
      {
        id: '2u3-compass',
        title: 'إبرة ممغنطة',
        dynamicValue: `${(((vs.deflectionRad ?? 0) * 180) / Math.PI).toFixed(1)}°`,
        roleHint:
          'توضح اتجاه وجهات خطوط الحقل المغناطيسي.',
        anchor: compassPos,
        stemPx: 14,
      },
    ];
  }

  // ===========================================================================
  // 1AS UNIT 1: Curved Motion & Principle of Inertia
  // ===========================================================================
  if (unitId === '1as-u1-curved-motion') {
    const isCircular = Math.round(vs.motionType ?? 0) === 1;
    if (isCircular) {
      const theta = vs.thetaRad ?? 0;
      const bx = 0.1 + Math.cos(theta) * 1.15;
      const bz = Math.sin(theta) * 1.15;
      return [
        {
          id: '1u1-center',
          title: 'مركز الدوران',
          roleHint:
            'يتجه نحوه شعاع تغير السرعة Δv⃗ والقوة المركزية.',
          anchor: [0.1, 0.34, 0.0],
          stemPx: 14,
        },
        {
          id: '1u1-ball',
          title: 'المتحرك',
          roleHint:
            'تبقى طويلة سرعته ثابتة بينما يتغير منحاه باستمرار.',
          anchor: [bx, 0.38, bz],
          stemPx: 14,
        },
      ];
    }

    const yStart = 0.2 + (vs.h0Norm ?? 0.2) * 0.85;
    const bx = -1.65 + (vs.xNorm ?? 0) * 3.7;
    const by = 0.16 + (vs.yNorm ?? 0) * 1.95;
    return [
      {
        id: '1u1-launcher',
        title: 'قاذف الكرية',
        roleHint:
          'يطلق الكرية بسرعة ابتدائية مائلة لدراسة مبدأ العطالة.',
        anchor: [-1.85, yStart + 0.22, 0.0],
        stemPx: 14,
      },
      {
        id: '1u1-proj',
        title: 'الكرية',
        roleHint:
          'مركبة سرعتها الأفقية ثابتة بينما تتغير المركبة الشاقولية.',
        anchor: [bx, by + 0.2, 0.0],
        stemPx: 14,
      },
    ];
  }

  // ===========================================================================
  // 1AS UNIT 2: Snell-Descartes Refraction
  // ===========================================================================
  const i1Rad = vs.i1Rad ?? 0.6;
  const i1Deg = Math.round((i1Rad * 180) / Math.PI);
  const lx = -Math.sin(i1Rad) * 1.52;
  const lz = -Math.cos(i1Rad) * 1.52;
  return [
    {
      id: '1u2-laser',
      title: 'شعاع الليزر',
      dynamicValue: `${i1Deg}°`,
      roleHint:
        'يرسل حزمة ضوئية بزاوية ورود i₁ نحو سطح الفصل.',
      anchor: [lx, 0.44, lz],
      stemPx: 14,
    },
    {
      id: '1u2-hemi',
      title: 'حوض الانكسار',
      dynamicValue: `n₂ = ${(vs.n2 ?? 1.48).toFixed(2)}`,
      roleHint:
        'وسط شفاف ينكسر داخله الشعاع الضوئي وفق قانون سنيل-ديكارت.',
      anchor: [0.0, 0.58, 0.45],
      stemPx: 14,
    },
    {
      id: '1u2-disc',
      title: 'قرص بصري',
      roleHint:
        'منقلة دائرية لقياس زاويتي الورود والانكسار.',
      anchor: [0.0, 0.14, 1.68],
      stemPx: 14,
    },
  ];
}
