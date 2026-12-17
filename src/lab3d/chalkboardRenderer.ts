import type { UnitId } from '../data/curriculum';

export type ChalkToken =
  | { type: 'text'; text: string; color?: string }
  | { type: 'sub'; base: string; sub?: string; sup?: string; color?: string }
  | {
      type: 'vec';
      symbol: string;
      sub?: string;
      prefix?: string;
      color?: string;
    }
  | { type: 'frac'; num: ChalkToken[]; den: ChalkToken[]; color?: string };

export interface ChalkLine {
  tokens: ChalkToken[];
  arLabel?: string;
}

export type ChalkDiagramType =
  | 'kinetics_up'
  | 'vertical_fall'
  | 'projectile'
  | 'inclined_plane'
  | 'rc_charge'
  | 'rc_discharge'
  | 'rl_build'
  | 'rl_decay'
  | 'ph_titration'
  | 'ph_titration_rev'
  | 'nuclear_decay'
  | 'esterification'
  | 'work_energy'
  | 'conductimetry_v'
  | 'magnetic_solenoid'
  | 'circular_motion'
  | 'refraction_snell';

export interface ChalkboardSpec {
  key: string;
  title: string;
  badge: string;
  lines: ChalkToken[][];
  lineLabels?: (string | undefined)[];
  diagram: ChalkDiagramType;
  diagramLabel: string;
}

const WHITE = '#f8fafc';
const YELLOW = '#fef08a';
const SKY = '#bae6fd';
const MINT = '#bbf7d0';

const t = (text: string, color?: string): ChalkToken => ({
  type: 'text',
  text,
  color,
});
const s = (
  base: string,
  sub?: string,
  sup?: string,
  color?: string,
): ChalkToken => ({
  type: 'sub',
  base,
  sub,
  sup,
  color,
});
const v = (
  symbol: string,
  sub?: string,
  prefix?: string,
  color?: string,
): ChalkToken => ({
  type: 'vec',
  symbol,
  sub,
  prefix,
  color,
});
const f = (
  num: ChalkToken[],
  den: ChalkToken[],
  color?: string,
): ChalkToken => ({
  type: 'frac',
  num,
  den,
  color,
});

/**
 * Computes a compact cache key identifying the active unit and sub-experiment/mode
 * so the 2048x1024 chalkboard texture only redraws when the lesson changes.
 */
export function getChalkboardKey(
  unitId: UnitId,
  visualState?: Record<string, number>,
): string {
  const vs = visualState ?? {};
  if (unitId === '3as-u1-kinetics') {
    const m = Math.round(vs.unit1Method ?? 0);
    return `${unitId}:m${m}`;
  }
  if (unitId === '3as-u2-mechanics') {
    const sub = Math.round(vs.subSimIndex ?? 0);
    return `${unitId}:s${sub}`;
  }
  if (unitId === '3as-u3-rc-rl') {
    const circuit = (vs.isRL ?? 0) >= 0.5 ? 'rl' : 'rc';
    const sw = Math.round(vs.switchPos ?? 1) === 2 ? 'k2' : 'k1';
    return `${unitId}:${circuit}:${sw}`;
  }
  if (unitId === '3as-u4-acids-bases') {
    const mode = Math.round(vs.modeIdx ?? 0);
    return `${unitId}:m${mode}`;
  }
  if (unitId === '3as-u5-nuclear') {
    const d = Math.round(vs.decayModeIdx ?? 0);
    return `${unitId}:d${d}`;
  }
  if (unitId === '1as-u1-curved-motion') {
    const m = Math.round(vs.motionType ?? 0);
    return `${unitId}:t${m}`;
  }
  return unitId;
}

/**
 * Returns textbook-accurate, level-compliant chalkboard formulas and diagram specs
 * for all 11 Algerian curriculum units and sub-experiments.
 * Note: Equation token rows stay purely mathematical/chemical LTR so Canvas2D BiDi
 * never reverses parentheses or indices; Arabic labels live in dedicated RTL slots.
 */
export function getChalkboardSpec(boardKey: string): ChalkboardSpec {
  switch (boardKey) {
    // -------------------------------------------------------------------------
    // 3AS — UNIT 01: Kinetics (4 methods)
    // -------------------------------------------------------------------------
    case '3as-u1-kinetics:m1':
      return {
        key: boardKey,
        title: 'الوحدة 01 · المتابعة الزمنية عن طريق قياس الناقلية',
        badge: '3AS · الكيمياء الحركية',
        lines: [
          [t('R−Cl + 2 H₂O  →  R−OH + H₃O⁺ + Cl⁻', YELLOW)],
          [
            t('σ(t) = (λ', WHITE),
            s('', 'H₃O⁺', undefined, SKY),
            t(' + λ', WHITE),
            s('', 'Cl⁻', undefined, SKY),
            t(') · ', WHITE),
            f([t('x(t)')], [t('V')], YELLOW),
            t('   |   G(t) = k · σ(t)', WHITE),
          ],
          [
            s('v', 'vol', undefined, YELLOW),
            t('(t) = ', WHITE),
            f([t('1')], [t('V')], WHITE),
            t(' · ', WHITE),
            f([t('dx')], [t('dt')], YELLOW),
            t('   |   x(t₁/₂) = ', WHITE),
            f([s('x', 'max')], [t('2')], SKY),
          ],
          [
            t('σ(t₁/₂) = ', WHITE),
            f([s('σ', 'max')], [t('2')], YELLOW),
            t('   |   k = ', SKY),
            f([t('S')], [t('L')], SKY),
          ],
        ],
        lineLabels: [undefined, undefined, undefined, 'ثابت الخلية'],
        diagram: 'kinetics_up',
        diagramLabel: 'σ(t) , x(t)',
      };

    case '3as-u1-kinetics:m2':
      return {
        key: boardKey,
        title: 'الوحدة 01 · المتابعة الزمنية عن طريق قياس الضغط',
        badge: '3AS · قانون الغازات المثالية',
        lines: [
          [t('Mg(s) + 2 H₃O⁺(aq)  →  Mg²⁺(aq) + H₂(g) + 2 H₂O(l)', YELLOW)],
          [
            t('P(H₂) · ', WHITE),
            s('V', 'gaz'),
            t(' = x(t) · R · T   ⇒   ΔP(t) = ', WHITE),
            f([t('x(t) · R · T')], [s('V', 'gaz')], YELLOW),
          ],
          [
            t('P(t) = P₀ + ΔP(t)   |   ', WHITE),
            s('v', 'vol', undefined, YELLOW),
            t('(t) = ', WHITE),
            f([t('1')], [s('V', 'sol')], WHITE),
            t(' · ', WHITE),
            f([t('dx')], [t('dt')], YELLOW),
          ],
          [
            t('x(t₁/₂) = ', WHITE),
            f([s('x', 'max')], [t('2')], SKY),
            t('   ⇒   ΔP(t₁/₂) = ', WHITE),
            f([t('ΔP', YELLOW), s('', 'max', undefined, YELLOW)], [t('2')], YELLOW),
          ],
        ],
        diagram: 'kinetics_up',
        diagramLabel: 'P(t) , x(t)',
      };

    case '3as-u1-kinetics:m3':
      return {
        key: boardKey,
        title: 'الوحدة 01 · المتابعة الزمنية بقياس حجم الغاز المنطلق',
        badge: '3AS · المتابعة الحجمية للغاز',
        lines: [
          [t('Mg(s) + 2 H₃O⁺(aq)  →  Mg²⁺(aq) + H₂(g) + 2 H₂O(l)', YELLOW)],
          [
            t('n(H₂) = x(t) = ', WHITE),
            f([s('V', 'gaz', undefined, YELLOW), t('(t)', YELLOW)], [s('V', 'M', undefined, WHITE)], YELLOW),
            t('   [V_M = 24 L/mol]', SKY),
          ],
          [
            s('v', 'vol', undefined, YELLOW),
            t('(t) = ', WHITE),
            f([t('1')], [s('V', 'sol')], WHITE),
            t(' · ', WHITE),
            f([t('dx')], [t('dt')], YELLOW),
            t('   |   x(t₁/₂) = ', WHITE),
            f([s('x', 'max')], [t('2')], SKY),
          ],
          [
            s('V', 'gaz'),
            t('(t₁/₂) = ', WHITE),
            f([s('V', 'max')], [t('2')], YELLOW),
          ],
        ],
        lineLabels: [undefined, undefined, undefined, 'زمن نصف التفاعل'],
        diagram: 'kinetics_up',
        diagramLabel: 'V_gaz(t)',
      };

    case '3as-u1-kinetics':
    case '3as-u1-kinetics:m0':
      return {
        key: boardKey,
        title: 'الوحدة 01 · المتابعة الزمنية بالمعايرة اللونية',
        badge: '3AS · الأكسدة والإرجاع',
        lines: [
          [t('H₂O₂ + 2 I⁻ + 2 H₃O⁺  →  I₂ + 4 H₂O', YELLOW)],
          [t('I₂ + 2 S₂O₃²⁻  →  2 I⁻ + S₄O₆²⁻', WHITE)],
          [
            t('x(t) = 10 · n(I₂) = 5 · ', WHITE),
            s('C', 't', undefined, YELLOW),
            t(' · ', WHITE),
            s('V', 'E', undefined, YELLOW),
            t('   |   x(t₁/₂) = ', WHITE),
            f([s('x', 'max')], [t('2')], SKY),
          ],
          [
            s('v', 'vol', undefined, YELLOW),
            t('(t) = ', WHITE),
            f([t('1')], [s('V', 'tot')], WHITE),
            t(' · ', WHITE),
            f([t('dx')], [t('dt')], YELLOW),
            t('   [mmol·L⁻¹·min⁻¹]', SKY),
          ],
        ],
        lineLabels: ['التفاعل البطيء', 'تفاعل المعايرة', undefined, undefined],
        diagram: 'kinetics_up',
        diagramLabel: 'x(t) , t₁/₂',
      };

    // -------------------------------------------------------------------------
    // 3AS — UNIT 02: Mechanics (Newton's 2nd Law: Fall, Projectile, Inclined)
    // -------------------------------------------------------------------------
    case '3as-u2-mechanics:s1':
      return {
        key: boardKey,
        title: 'الوحدة 02 · دراسة حركة قذيفة في حقل الجاذبية',
        badge: '3AS · القانون الثاني لنيوتن',
        lines: [
          [
            t('Σ', YELLOW),
            v('F', 'ext', undefined, YELLOW),
            t(' = m · ', WHITE),
            v('a', 'G', undefined, YELLOW),
            t('   ⇒   ', WHITE),
            v('P', undefined, undefined, SKY),
            t(' = m · ', WHITE),
            v('g', undefined, undefined, SKY),
            t('   ⇒   ', WHITE),
            v('a', undefined, undefined, YELLOW),
            t(' = ', WHITE),
            v('g', undefined, undefined, YELLOW),
          ],
          [
            s('a', 'x'),
            t(' = 0  ⇒  ', WHITE),
            s('v', 'x', undefined, YELLOW),
            t(' = v₀·cos α   |   x(t) = (v₀·cos α)·t', WHITE),
          ],
          [
            s('a', 'y'),
            t(' = −g  ⇒  ', WHITE),
            s('v', 'y', undefined, YELLOW),
            t('(t) = −g·t + v₀·sin α', WHITE),
          ],
          [
            t('y(x) = −', WHITE),
            f([t('g')], [t('2·v₀²·cos²α')], YELLOW),
            t('·x² + x·tan α + h₀', WHITE),
          ],
        ],
        lineLabels: [undefined, undefined, undefined, 'معادلة المسار'],
        diagram: 'projectile',
        diagramLabel: 'مسار القذيفة',
      };

    case '3as-u2-mechanics:s2':
      return {
        key: boardKey,
        title: 'الوحدة 02 · الحركة على مستوٍ مائل (القانون الثاني لنيوتن)',
        badge: '3AS · تطبيقات قوانين نيوتن',
        lines: [
          [
            t('Σ', YELLOW),
            v('F', 'ext', undefined, YELLOW),
            t(' = m · ', WHITE),
            v('a', 'G', undefined, YELLOW),
            t('   ⇒   ', WHITE),
            v('P'),
            t(' + '),
            v('R'),
            t(' + '),
            v('f'),
            t(' = m · '),
            v('a', 'G', undefined, YELLOW),
          ],
          [
            t('(Ox):  m·g·sin α − f = m·a   ⇒   a = g·sin α − ', WHITE),
            f([t('f')], [t('m')], YELLOW),
          ],
          [
            t('(Oy):  R − m·g·cos α = 0   ⇒   R = m·g·cos α', SKY),
          ],
          [
            t('v² − v₀² = 2 · a · Δx', YELLOW),
          ],
        ],
        lineLabels: [undefined, undefined, undefined, 'محذوفية الزمن'],
        diagram: 'inclined_plane',
        diagramLabel: 'المستوي المائل',
      };

    case '3as-u2-mechanics':
    case '3as-u2-mechanics:s0':
      return {
        key: boardKey,
        title: 'الوحدة 02 · السقوط الشاقولي الحقيقي لجسم صلب في مائع',
        badge: '3AS · القانون الثاني لنيوتن',
        lines: [
          [
            t('Σ', YELLOW),
            v('F', 'ext', undefined, YELLOW),
            t(' = m · ', WHITE),
            v('a', 'G', undefined, YELLOW),
            t('   ⇒   ', WHITE),
            v('P', undefined, undefined, SKY),
            t(' + ', WHITE),
            v('Π', undefined, undefined, MINT),
            t(' + ', WHITE),
            v('f', undefined, undefined, YELLOW),
            t(' = m · ', WHITE),
            v('a', 'G', undefined, YELLOW),
          ],
          [
            f([t('dv')], [t('dt')], YELLOW),
            t(' + ', WHITE),
            f([t('k')], [t('m')], SKY),
            t(' · v = g · (1 − ', WHITE),
            f([s('ρ', 'f')], [s('ρ', 's')], WHITE),
            t(')   |   ', SKY),
            v('f'),
            t(' = −k · ', SKY),
            v('v'),
          ],
          [
            s('a', '0', undefined, YELLOW),
            t(' = g · (1 − ', WHITE),
            f([s('ρ', 'f')], [s('ρ', 's')], WHITE),
            t(')', WHITE),
          ],
          [
            s('v', 'lim', undefined, YELLOW),
            t(' = ', WHITE),
            f([t('m · '), s('a', '0')], [t('k')], YELLOW),
            t('   |   τ = ', WHITE),
            f([t('m')], [t('k')], SKY),
          ],
        ],
        lineLabels: [undefined, undefined, 'التسارع الابتدائي', 'السرعة الحدية'],
        diagram: 'vertical_fall',
        diagramLabel: 'v(t) , القوى',
      };

    // -------------------------------------------------------------------------
    // 3AS — UNIT 03: RC & RL Electric Dipoles
    // -------------------------------------------------------------------------
    case '3as-u3-rc-rl:rc:k2':
      return {
        key: boardKey,
        title: 'الوحدة 03 · ثنائي القطب RC — تفريغ المكثفة (K في الوضع 2)',
        badge: '3AS · الظواهر الكهربائية',
        lines: [
          [
            s('u', 'C', undefined, YELLOW),
            t('(t) + ', WHITE),
            s('u', 'R', undefined, SKY),
            t('(t) = 0', WHITE),
          ],
          [
            t('R·C · ', WHITE),
            f([t('d'), s('u', 'C')], [t('dt')], YELLOW),
            t(' + ', WHITE),
            s('u', 'C', undefined, YELLOW),
            t('(t) = 0', WHITE),
          ],
          [
            s('u', 'C', undefined, YELLOW),
            t('(t) = E · ', WHITE),
            s('e', undefined, '−t/τ', YELLOW),
            t('   |   τ = R · C', SKY),
          ],
          [
            s('E', 'c'),
            t('(t) = ', WHITE),
            f([t('1')], [t('2')], WHITE),
            t(' · C · ', WHITE),
            s('u', 'C', '2', YELLOW),
            t('(t)   |   ', WHITE),
            s('u', 'C'),
            t('(τ) = 0.37 · E', SKY),
          ],
        ],
        lineLabels: ['جمع التوترات', 'المعادلة التفاضلية', 'الحل الزمني', undefined],
        diagram: 'rc_discharge',
        diagramLabel: 'u_C(t) التفريغ',
      };

    case '3as-u3-rc-rl:rl:k1':
      return {
        key: boardKey,
        title: 'الوحدة 03 · ثنائي القطب RL — إقامة التيار (K في الوضع 1)',
        badge: '3AS · الظواهر الكهربائية',
        lines: [
          [
            s('u', 'b', undefined, YELLOW),
            t(' + ', WHITE),
            s('u', 'R', undefined, SKY),
            t(' = E   ⇒   L·', WHITE),
            f([t('di')], [t('dt')], YELLOW),
            t(' + (R + r)·i = E', WHITE),
          ],
          [
            f([t('di')], [t('dt')], YELLOW),
            t(' + ', WHITE),
            f([t('1')], [t('τ')], SKY),
            t(' · i = ', WHITE),
            f([t('E')], [t('L')], WHITE),
            t('   |   τ = ', WHITE),
            f([t('L')], [t('R + r')], YELLOW),
          ],
          [
            t('i(t) = ', WHITE),
            s('I', '0', undefined, YELLOW),
            t(' · (1 − ', WHITE),
            s('e', undefined, '−t/τ', YELLOW),
            t(')   |   ', WHITE),
            s('I', '0'),
            t(' = ', WHITE),
            f([t('E')], [t('R + r')], SKY),
          ],
          [
            s('E', 'L'),
            t('(t) = ', WHITE),
            f([t('1')], [t('2')], WHITE),
            t(' · L · i²(t)   |   i(τ) = 0.63 · ', WHITE),
            s('I', '0', undefined, SKY),
          ],
        ],
        lineLabels: ['جمع التوترات', 'ثابت الزمن', 'الحل الزمني', undefined],
        diagram: 'rl_build',
        diagramLabel: 'i(t) , τ',
      };

    case '3as-u3-rc-rl:rl:k2':
      return {
        key: boardKey,
        title: 'الوحدة 03 · ثنائي القطب RL — انقطاع التيار (K في الوضع 2)',
        badge: '3AS · الظواهر الكهربائية',
        lines: [
          [
            s('u', 'b', undefined, YELLOW),
            t('(t) + ', WHITE),
            s('u', 'R', undefined, SKY),
            t('(t) = 0', WHITE),
          ],
          [
            t('L · ', WHITE),
            f([t('di')], [t('dt')], YELLOW),
            t(' + (R + r) · i(t) = 0', WHITE),
          ],
          [
            t('i(t) = ', WHITE),
            s('I', '0', undefined, YELLOW),
            t(' · ', WHITE),
            s('e', undefined, '−t/τ', YELLOW),
            t('   |   τ = ', WHITE),
            f([t('L')], [t('R + r')], SKY),
          ],
          [
            t('i(τ) = 0.37 · ', WHITE),
            s('I', '0', undefined, YELLOW),
            t('   |   ', WHITE),
            s('E', 'L'),
            t('(t) = ', WHITE),
            f([t('1')], [t('2')], WHITE),
            t(' · L · i²(t)', WHITE),
          ],
        ],
        lineLabels: ['جمع التوترات', 'المعادلة التفاضلية', 'الحل الزمني', undefined],
        diagram: 'rl_decay',
        diagramLabel: 'i(t) الانقطاع',
      };

    case '3as-u3-rc-rl':
    case '3as-u3-rc-rl:rc:k1':
      return {
        key: boardKey,
        title: 'الوحدة 03 · ثنائي القطب RC — شحن المكثفة (K في الوضع 1)',
        badge: '3AS · الظواهر الكهربائية',
        lines: [
          [
            s('u', 'C', undefined, YELLOW),
            t('(t) + ', WHITE),
            s('u', 'R', undefined, SKY),
            t('(t) = E   |   q = C · ', WHITE),
            s('u', 'C'),
          ],
          [
            t('R·C · ', WHITE),
            f([t('d'), s('u', 'C')], [t('dt')], YELLOW),
            t(' + ', WHITE),
            s('u', 'C', undefined, YELLOW),
            t('(t) = E', WHITE),
          ],
          [
            s('u', 'C', undefined, YELLOW),
            t('(t) = E · (1 − ', WHITE),
            s('e', undefined, '−t/τ', YELLOW),
            t(')   |   τ = R · C', SKY),
          ],
          [
            s('u', 'C'),
            t('(τ) = 0.63 · E   |   ', WHITE),
            s('E', 'c'),
            t(' = ', WHITE),
            f([t('1')], [t('2')], WHITE),
            t(' · C · ', WHITE),
            s('u', 'C', '2', YELLOW),
          ],
        ],
        lineLabels: ['جمع التوترات', 'المعادلة التفاضلية', 'الحل الزمني', undefined],
        diagram: 'rc_charge',
        diagramLabel: 'u_C(t) , τ',
      };

    // -------------------------------------------------------------------------
    // 3AS — UNIT 04: Acids & Bases pH Titration
    // -------------------------------------------------------------------------
    case '3as-u4-acids-bases:m1':
      return {
        key: boardKey,
        title: 'الوحدة 04 · معايرة أساس ضعيف بحمض قوي (pH-مترية)',
        badge: '3AS · تطور جملة نحو التوازن',
        lines: [
          [t('B + H₃O⁺  →  BH⁺ + H₂O   (K ≫ 1)', YELLOW)],
          [
            s('C', 'b'),
            t(' · '),
            s('V', 'b'),
            t(' = '),
            s('C', 'a', undefined, YELLOW),
            t(' · '),
            s('V', 'aE', undefined, YELLOW),
            t('   |   pH_E < 7', SKY),
          ],
          [
            t('pH = ', WHITE),
            s('pK', 'a', undefined, YELLOW),
            t(' + log ', WHITE),
            f([t('[B]')], [t('[BH⁺]')], SKY),
          ],
          [
            s('V', 'a'),
            t(' = ', WHITE),
            f([s('V', 'aE')], [t('2')], YELLOW),
            t('  ⇒  pH = ', WHITE),
            s('pK', 'a', undefined, YELLOW),
          ],
        ],
        lineLabels: ['تفاعل المعايرة', 'عند التكافؤ E', 'علاقة هندرسون', 'نصف التكافؤ'],
        diagram: 'ph_titration_rev',
        diagramLabel: 'pH(V_a) , E',
      };

    case '3as-u4-acids-bases':
    case '3as-u4-acids-bases:m0':
      return {
        key: boardKey,
        title: 'الوحدة 04 · معايرة حمض ضعيف بأساس قوي (pH-مترية)',
        badge: '3AS · الأحماض والأسس',
        lines: [
          [t('AH + HO⁻  →  A⁻ + H₂O   (K ≫ 1)', YELLOW)],
          [
            s('C', 'a'),
            t(' · '),
            s('V', 'a'),
            t(' = '),
            s('C', 'b', undefined, YELLOW),
            t(' · '),
            s('V', 'bE', undefined, YELLOW),
            t('   |   pH_E > 7', SKY),
          ],
          [
            t('pH = ', WHITE),
            s('pK', 'a', undefined, YELLOW),
            t(' + log ', WHITE),
            f([t('[A⁻]')], [t('[AH]')], SKY),
          ],
          [
            s('V', 'b'),
            t(' = ', WHITE),
            f([s('V', 'bE')], [t('2')], YELLOW),
            t('  ⇒  pH = ', WHITE),
            s('pK', 'a', undefined, YELLOW),
          ],
        ],
        lineLabels: ['تفاعل المعايرة', 'عند التكافؤ E', 'علاقة هندرسون', 'نصف التكافؤ'],
        diagram: 'ph_titration',
        diagramLabel: 'pH(V_b) , E',
      };

    // -------------------------------------------------------------------------
    // 3AS — UNIT 05: Nuclear Transformations
    // -------------------------------------------------------------------------
    case '3as-u5-nuclear:d1':
    case '3as-u5-nuclear:d2':
    case '3as-u5-nuclear':
    case '3as-u5-nuclear:d0': {
      const decayEq =
        boardKey === '3as-u5-nuclear:d1'
          ? '¹⁴₆C  →  ¹⁴₇N + ⁰₋₁e + ν̄   (β⁻)'
          : boardKey === '3as-u5-nuclear:d2'
            ? '¹⁸₉F  →  ¹⁸₈O + ⁰₊₁e + ν   (β⁺)'
            : '²²⁶₈₈Ra  →  ²²²₈₆Rn + ⁴₂He   (α)';
      return {
        key: boardKey,
        title: 'الوحدة 05 · التحولات النووية والتناقص الإشعاعي',
        badge: '3AS · الفيزياء النووية',
        lines: [
          [t(decayEq, YELLOW)],
          [
            t('N(t) = N₀ · ', WHITE),
            s('e', undefined, '−λt', YELLOW),
            t('   |   A(t) = λ · N(t) = A₀ · ', WHITE),
            s('e', undefined, '−λt', SKY),
          ],
          [
            s('t', '1/2', undefined, YELLOW),
            t(' = ', WHITE),
            f([t('ln 2')], [t('λ')], YELLOW),
            t('   |   τ = ', WHITE),
            f([t('1')], [t('λ')], SKY),
          ],
          [
            t('|ΔE| = |Δm| · c²   [MeV]', MINT),
          ],
        ],
        lineLabels: ['قانونا صودي', 'التناقص الإشعاعي', 'نصف العمر', 'طاقة التفاعل'],
        diagram: 'nuclear_decay',
        diagramLabel: 'N(t) , t₁/₂',
      };
    }

    // -------------------------------------------------------------------------
    // 3AS — UNIT 06: Esterification
    // -------------------------------------------------------------------------
    case '3as-u6-esterification':
      return {
        key: boardKey,
        title: 'الوحدة 06 · مراقبة تطور جملة كيميائية — تفاعل الأسترة',
        badge: '3AS · الكيمياء العضوية',
        lines: [
          [t('R−COOH + R′−OH  ⇌  R−COO−R′ + H₂O', YELLOW)],
          [
            s('Q', 'r,eq'),
            t(' = K = ', WHITE),
            f([t('[E] · [H₂O]')], [t('[Ac] · [Alc]')], YELLOW),
            t('   |   K = 4', SKY),
          ],
          [
            t('r = ', WHITE),
            f([s('n', 'exp', undefined, YELLOW), t('(E)', YELLOW)], [s('n', 'th', undefined, WHITE)], YELLOW),
            t(' × 100%   (r_eq = 67%)', WHITE),
          ],
          [
            t('H₂SO₄ + Δθ   →   r = cst', MINT),
          ],
        ],
        lineLabels: ['معادلة الأسترة', 'كسر التفاعل', 'مردود الأسترة', 'التسخين والوسيط'],
        diagram: 'esterification',
        diagramLabel: 'n(E) , r%',
      };

    // -------------------------------------------------------------------------
    // 2AS — UNIT 01: Work & Kinetic/Elastic Potential Energy
    // -------------------------------------------------------------------------
    case '2as-u1-work-energy':
      return {
        key: boardKey,
        title: 'السنة 2AS · العمل والطاقة الحركية والطاقة الكامنة المرونية',
        badge: '2AS · الطاقة والميكانيك',
        lines: [
          [
            s('E', 'i', undefined, YELLOW),
            t(' + ', WHITE),
            s('W', 'm', undefined, MINT),
            t(' − |', WHITE),
            s('W', 'r', undefined, SKY),
            t('| = ', WHITE),
            s('E', 'f', undefined, YELLOW),
          ],
          [
            s('E', 'c', undefined, YELLOW),
            t(' = ', WHITE),
            f([t('1')], [t('2')], WHITE),
            t(' · m · v²   |   ', WHITE),
            s('E', 'pe', undefined, SKY),
            t(' = ', WHITE),
            f([t('1')], [t('2')], WHITE),
            t(' · k · x²', WHITE),
          ],
          [
            s('E', 'pp', undefined, MINT),
            t(' = m · g · z   |   W(', WHITE),
            v('f', undefined, undefined, YELLOW),
            t(') = −f · d', WHITE),
          ],
          [
            t('ΔE = Σ W(', WHITE),
            v('F', 'ext', undefined, YELLOW),
            t(')', WHITE),
          ],
        ],
        lineLabels: ['انحفاظ الطاقة', undefined, undefined, undefined],
        diagram: 'work_energy',
        diagramLabel: 'E_pe → E_c → E_pp',
      };

    // -------------------------------------------------------------------------
    // 2AS — UNIT 02: Conductimetry
    // -------------------------------------------------------------------------
    case '2as-u2-conductimetry':
      return {
        key: boardKey,
        title: 'السنة 2AS · تعيين كمية المادة عن طريق قياس الناقلية',
        badge: '2AS · قانون كولروش',
        lines: [
          [t('H₃O⁺ + Cl⁻ + (Na⁺ + HO⁻)  →  2 H₂O + Na⁺ + Cl⁻', YELLOW)],
          [
            t('σ = Σ ', WHITE),
            s('λ', 'i', undefined, YELLOW),
            t(' · [', WHITE),
            s('X', 'i', undefined, SKY),
            t(']   |   G = ', WHITE),
            f([t('1')], [t('R')], WHITE),
            t(' = ', WHITE),
            f([t('I')], [t('U')], WHITE),
          ],
          [
            t('G = K · σ   |   K = ', WHITE),
            f([t('S')], [t('L')], YELLOW),
            t('  [m]', WHITE),
          ],
          [
            s('C', 'a'),
            t(' · '),
            s('V', 'a'),
            t(' = '),
            s('C', 'b', undefined, YELLOW),
            t(' · '),
            s('V', 'bE', undefined, YELLOW),
          ],
        ],
        lineLabels: ['تفاعل المعايرة', 'قانون كولروش', 'ثابت الخلية', 'عند التكافؤ'],
        diagram: 'conductimetry_v',
        diagramLabel: 'G(V_b) , V_bE',
      };

    // -------------------------------------------------------------------------
    // 2AS — UNIT 03: Magnetic Field
    // -------------------------------------------------------------------------
    case '2as-u3-magnetic-field':
      return {
        key: boardKey,
        title: 'السنة 2AS · الحقل المغناطيسي المتولد عن تيار كهربائي',
        badge: '2AS · المغناطيسية',
        lines: [
          [
            t('B = μ₀ · ', WHITE),
            f([t('N')], [t('L')], YELLOW),
            t(' · I = μ₀ · n · I', WHITE),
          ],
          [
            t('μ₀ = 4π × 10⁻⁷ T·m/A   |   n = ', SKY),
            f([t('N')], [t('L')], SKY),
            t('  [m⁻¹]', SKY),
          ],
          [
            v('B', 'tot', undefined, YELLOW),
            t(' = ', WHITE),
            v('B', 'H', undefined, SKY),
            t(' + ', WHITE),
            v('B', 'bob', undefined, MINT),
            t('   ⇒   tan θ = ', WHITE),
            f([s('B', 'bob')], [s('B', 'H')], YELLOW),
          ],
          [
            v('B', undefined, undefined, YELLOW),
            t('  ⊥  (I , M)', WHITE),
          ],
        ],
        lineLabels: ['وشيعة طويلة', undefined, 'تركيب الحقول', 'قاعدة اليد اليمنى'],
        diagram: 'magnetic_solenoid',
        diagramLabel: 'B⃗ داخل الوشيعة',
      };

    // -------------------------------------------------------------------------
    // 1AS — UNIT 01: Curved Motion & Principle of Inertia (NO diff eqs!)
    // -------------------------------------------------------------------------
    case '1as-u1-curved-motion:t1':
      return {
        key: boardKey,
        title: 'السنة 1AS · الحركة الدائرية المنتظمة ومبدأ العطالة',
        badge: '1AS · التصوير المتعاقب',
        lines: [
          [
            s('v', 'i', undefined, YELLOW),
            t(' = ', WHITE),
            f([s('M', 'i−1'), s('M', 'i+1')], [t('2 · τ')], YELLOW),
          ],
          [
            v('v', 'i', 'Δ', YELLOW),
            t(' = ', WHITE),
            v('v', 'i+1', undefined, WHITE),
            t(' − ', WHITE),
            v('v', 'i−1', undefined, WHITE),
          ],
          [
            t('‖', WHITE),
            v('v', undefined, undefined, SKY),
            t('‖ = cst   |   ', WHITE),
            v('v', undefined, 'Δ', YELLOW),
            t('  ⊥  ', WHITE),
            v('v', undefined, undefined, SKY),
          ],
          [
            v('F', undefined, undefined, SKY),
            t('  ∥  ', WHITE),
            v('v', undefined, 'Δ', YELLOW),
            t('   (→ O)', MINT),
          ],
        ],
        lineLabels: ['السرعة اللحظية', 'تغير السرعة', undefined, 'القوة المركزية'],
        diagram: 'circular_motion',
        diagramLabel: 'v⃗ , Δv⃗ نحو O',
      };

    case '1as-u1-curved-motion':
    case '1as-u1-curved-motion:t0':
      return {
        key: boardKey,
        title: 'السنة 1AS · القوة والحركات المنحنية ومبدأ العطالة',
        badge: '1AS · التصوير المتعاقب (τ)',
        lines: [
          [
            s('v', 'i', undefined, YELLOW),
            t(' = ', WHITE),
            f([s('M', 'i−1'), s('M', 'i+1')], [t('2 · τ')], YELLOW),
          ],
          [
            v('v', 'i', 'Δ', YELLOW),
            t(' = ', WHITE),
            v('v', 'i+1', undefined, WHITE),
            t(' − ', WHITE),
            v('v', 'i−1', undefined, WHITE),
          ],
          [
            t('(Ox):  ', SKY),
            s('v', 'x', undefined, YELLOW),
            t(' = cst   |   x(t) = ', WHITE),
            s('v', 'x'),
            t(' · t', WHITE),
          ],
          [
            t('(Oy):  ', SKY),
            v('P', undefined, undefined, SKY),
            t(' = m·', WHITE),
            v('g', undefined, undefined, SKY),
            t('   |   ', WHITE),
            s('x', 'max', undefined, YELLOW),
          ],
        ],
        lineLabels: ['السرعة اللحظية', 'تغير السرعة', 'مبدأ العطالة', 'قوة الثقل والمدى'],
        diagram: 'projectile',
        diagramLabel: 'v⃗ , Δv⃗ , x_max',
      };

    // -------------------------------------------------------------------------
    // 1AS — UNIT 02: Refraction & Total Internal Reflection
    // -------------------------------------------------------------------------
    case '1as-u2-refraction':
    default:
      return {
        key: boardKey,
        title: 'السنة 1AS · انكسار الضوء وقانونا ديكارت والانعكاس الكلي',
        badge: '1AS · البصريات الهندسية',
        lines: [
          [
            s('n', '1', undefined, YELLOW),
            t(' · sin(', WHITE),
            s('i', '1', undefined, YELLOW),
            t(') = ', WHITE),
            s('n', '2', undefined, SKY),
            t(' · sin(', WHITE),
            s('i', '2', undefined, SKY),
            t(')', WHITE),
          ],
          [
            t('n = ', WHITE),
            f([t('c')], [t('v')], YELLOW),
            t(' ≥ 1   |   ', SKY),
            s('n', 'air'),
            t(' ≈ 1.00', SKY),
          ],
          [
            s('n', '1'),
            t(' > '),
            s('n', '2'),
            t('  ⇒  sin(', WHITE),
            s('i', 'lim', undefined, YELLOW),
            t(') = ', WHITE),
            f([s('n', '2')], [s('n', '1')], YELLOW),
          ],
          [
            s('i', '1', undefined, MINT),
            t(' > ', WHITE),
            s('i', 'lim', undefined, MINT),
          ],
        ],
        lineLabels: ['قانون ديكارت', 'قرينة الانكسار', 'الزاوية الحدية', 'انعكاس كلي'],
        diagram: 'refraction_snell',
        diagramLabel: 'i₁ , i₂ , الناظم',
      };
  }
}

const FONT_MAIN = 'bold 42px "DejaVu Sans", "Noto Sans", Arial, sans-serif';
const FONT_SUB = 'bold 27px "DejaVu Sans", "Noto Sans", Arial, sans-serif';

function measureTokens(
  ctx: CanvasRenderingContext2D,
  tokens: ChalkToken[],
  fontScale = 1,
): number {
  let width = 0;
  for (const tok of tokens) {
    if (tok.type === 'text') {
      ctx.font =
        fontScale === 1
          ? FONT_MAIN
          : `bold ${Math.round(42 * fontScale)}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
      width += ctx.measureText(tok.text).width;
    } else if (tok.type === 'sub') {
      const basePx = Math.round(42 * fontScale);
      const subPx = Math.round(27 * fontScale);
      let baseW = 0;
      if (tok.base) {
        ctx.font = `bold ${basePx}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
        baseW = ctx.measureText(tok.base).width;
      }
      ctx.font = `bold ${subPx}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
      const subW = tok.sub ? ctx.measureText(tok.sub).width : 0;
      const supW = tok.sup ? ctx.measureText(tok.sup).width : 0;
      width += baseW + Math.max(subW, supW) + 6;
    } else if (tok.type === 'vec') {
      const basePx = Math.round(42 * fontScale);
      const subPx = Math.round(25 * fontScale);
      ctx.font = `bold ${basePx}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
      const preW = tok.prefix ? ctx.measureText(tok.prefix).width : 0;
      const symW = ctx.measureText(tok.symbol).width;
      ctx.font = `bold ${subPx}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
      const subW = tok.sub ? ctx.measureText(tok.sub).width : 0;
      width += Math.max(preW + symW, 24) + (subW > 0 ? subW + 8 : 6);
    } else if (tok.type === 'frac') {
      const numW = measureTokens(ctx, tok.num, 0.8);
      const denW = measureTokens(ctx, tok.den, 0.8);
      width += Math.max(numW, denW) + 28;
    }
  }
  return width;
}

function drawArrowAbove(
  ctx: CanvasRenderingContext2D,
  xStart: number,
  xEnd: number,
  y: number,
  color: string,
) {
  const minEnd = Math.max(xEnd, xStart + 24);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(xStart, y);
  ctx.lineTo(minEnd - 3, y);
  ctx.stroke();

  // Crisp arrowhead pointing right
  ctx.beginPath();
  ctx.moveTo(minEnd, y);
  ctx.lineTo(minEnd - 9, y - 5.5);
  ctx.lineTo(minEnd - 9, y + 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawTokens(
  ctx: CanvasRenderingContext2D,
  tokens: ChalkToken[],
  startX: number,
  centerY: number,
  fontScale = 1,
): number {
  let x = startX;
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  for (const tok of tokens) {
    const color = tok.color ?? WHITE;

    if (tok.type === 'text') {
      ctx.font =
        fontScale === 1
          ? FONT_MAIN
          : `bold ${Math.round(42 * fontScale)}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(tok.text, x, centerY);
      x += ctx.measureText(tok.text).width;
    } else if (tok.type === 'sub') {
      const basePx = Math.round(42 * fontScale);
      const subPx = Math.round(27 * fontScale);
      if (tok.base) {
        ctx.font = `bold ${basePx}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
        ctx.fillStyle = color;
        ctx.fillText(tok.base, x, centerY);
        x += ctx.measureText(tok.base).width;
      }
      ctx.font = `bold ${subPx}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
      ctx.fillStyle = color;
      let extraW = 0;
      if (tok.sub) {
        ctx.fillText(tok.sub, x, centerY + 14 * fontScale);
        extraW = Math.max(extraW, ctx.measureText(tok.sub).width);
      }
      if (tok.sup) {
        ctx.fillText(tok.sup, x, centerY - 17 * fontScale);
        extraW = Math.max(extraW, ctx.measureText(tok.sup).width);
      }
      x += extraW + 6;
    } else if (tok.type === 'vec') {
      const basePx = Math.round(42 * fontScale);
      const subPx = Math.round(25 * fontScale);
      ctx.font = `bold ${basePx}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
      ctx.fillStyle = color;
      const bodyText = `${tok.prefix ?? ''}${tok.symbol}`;
      const bodyW = Math.max(ctx.measureText(bodyText).width, 22);
      ctx.fillText(bodyText, x, centerY);
      drawArrowAbove(
        ctx,
        x + 1,
        x + bodyW + 2,
        centerY - 28 * fontScale,
        color,
      );
      x += bodyW;
      if (tok.sub) {
        ctx.font = `bold ${subPx}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
        ctx.fillText(tok.sub, x + 2, centerY + 15 * fontScale);
        x += ctx.measureText(tok.sub).width + 8;
      } else {
        x += 6;
      }
    } else if (tok.type === 'frac') {
      const numW = measureTokens(ctx, tok.num, 0.8);
      const denW = measureTokens(ctx, tok.den, 0.8);
      const boxW = Math.max(numW, denW) + 20;

      // Numerator centered above bar
      drawTokens(
        ctx,
        tok.num,
        x + (boxW - numW) / 2,
        centerY - 28 * fontScale,
        0.8,
      );

      // Vinculum horizontal chalk bar
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 4, centerY);
      ctx.lineTo(x + boxW - 4, centerY);
      ctx.stroke();
      ctx.restore();

      // Denominator centered below bar
      drawTokens(
        ctx,
        tok.den,
        x + (boxW - denW) / 2,
        centerY + 30 * fontScale,
        0.8,
      );

      x += boxW + 8;
    }
  }
  return x;
}

function drawVectorStroke(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width = 5,
) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  const head = 16;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - head * Math.cos(angle - Math.PI / 6),
    y2 - head * Math.sin(angle - Math.PI / 6),
  );
  ctx.lineTo(
    x2 - head * Math.cos(angle + Math.PI / 6),
    y2 - head * Math.sin(angle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDiagram(
  ctx: CanvasRenderingContext2D,
  spec: ChalkboardSpec,
) {
  const bx = 1380;
  const by = 188;
  const bw = 586;
  const bh = 740;

  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.24)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(bx, by, bw, bh);

  ctx.direction = 'rtl';
  ctx.fillStyle = SKY;
  ctx.font = 'bold 34px "Cairo", "Noto Sans Arabic", "DejaVu Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.diagramLabel, bx + bw / 2, by + 40);
  ctx.direction = 'ltr';

  const ox = bx + 78;
  const oy = by + bh - 82;
  const axW = bw - 130;
  const axH = bh - 185;

  const drawAxes = (xLbl: string, yLbl: string) => {
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox, oy - axH);
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + axW, oy);
    ctx.stroke();
    ctx.fillStyle = WHITE;
    ctx.font = FONT_SUB;
    ctx.textAlign = 'left';
    ctx.fillText(yLbl, ox + 12, oy - axH + 8);
    ctx.textAlign = 'right';
    ctx.fillText(xLbl, ox + axW, oy + 32);
  };

  switch (spec.diagram) {
    case 'kinetics_up':
    case 'rc_charge':
    case 'rl_build':
    case 'esterification': {
      const yName =
        spec.diagram === 'rc_charge'
          ? 'u_C'
          : spec.diagram === 'rl_build'
            ? 'i(t)'
            : spec.diagram === 'esterification'
              ? 'n(E)'
              : 'x(t)';
      drawAxes('t', yName);
      const yMaxPx = oy - axH + 62;
      const yMidPx = (oy + yMaxPx) / 2;

      ctx.save();
      ctx.setLineDash([12, 10]);
      ctx.strokeStyle = YELLOW;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(ox, yMaxPx);
      ctx.lineTo(ox + axW - 20, yMaxPx);
      ctx.stroke();

      const tauX = ox + 135;
      if (spec.diagram === 'rc_charge' || spec.diagram === 'rl_build') {
        ctx.setLineDash([]);
        ctx.strokeStyle = SKY;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(tauX, yMaxPx);
        ctx.stroke();

        ctx.setLineDash([10, 8]);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.8)';
        ctx.beginPath();
        ctx.moveTo(tauX, yMaxPx);
        ctx.lineTo(tauX, oy);
        ctx.stroke();
        ctx.fillStyle = SKY;
        ctx.font = FONT_SUB;
        ctx.textAlign = 'center';
        ctx.fillText('τ', tauX, oy + 28);
      } else {
        const tHalfX = ox + 115;
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.8)';
        ctx.beginPath();
        ctx.moveTo(ox, yMidPx);
        ctx.lineTo(tHalfX, yMidPx);
        ctx.lineTo(tHalfX, oy);
        ctx.stroke();
        ctx.fillStyle = SKY;
        ctx.font = FONT_SUB;
        ctx.textAlign = 'center';
        ctx.fillText('t₁/₂', tHalfX, oy + 28);
      }
      ctx.restore();

      ctx.strokeStyle = MINT;
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let i = 0; i <= 50; i++) {
        const u = i / 50;
        const px = ox + u * (axW - 24);
        const py = oy - (oy - yMaxPx) * (1 - Math.exp(-u * 3.4));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      break;
    }

    case 'rc_discharge':
    case 'rl_decay':
    case 'nuclear_decay': {
      const yName =
        spec.diagram === 'nuclear_decay'
          ? 'N(t)'
          : spec.diagram === 'rl_decay'
            ? 'i(t)'
            : 'u_C(t)';
      drawAxes('t', yName);
      const yTop = oy - axH + 62;
      const tauX = ox + 135;

      ctx.strokeStyle = SKY;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ox, yTop);
      ctx.lineTo(tauX, oy);
      ctx.stroke();

      ctx.fillStyle = SKY;
      ctx.font = FONT_SUB;
      ctx.textAlign = 'center';
      ctx.fillText('τ', tauX, oy + 28);

      ctx.strokeStyle = YELLOW;
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let i = 0; i <= 50; i++) {
        const u = i / 50;
        const px = ox + u * (axW - 24);
        const py = oy - (oy - yTop) * Math.exp(-u * 3.4);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      break;
    }

    case 'ph_titration':
    case 'ph_titration_rev': {
      const isRev = spec.diagram === 'ph_titration_rev';
      drawAxes(isRev ? 'V_a' : 'V_b', 'pH');
      const vEqX = ox + axW * 0.52;
      const yEq = oy - axH * (isRev ? 0.36 : 0.62);

      ctx.strokeStyle = MINT;
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const u = i / 60;
        const px = ox + u * (axW - 20);
        const sig = 1 / (1 + Math.exp(-(u - 0.52) * 16));
        const val = isRev ? 0.8 - 0.65 * sig : 0.18 + 0.68 * sig;
        const py = oy - val * axH;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.fillStyle = YELLOW;
      ctx.beginPath();
      ctx.arc(vEqX, yEq, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = FONT_SUB;
      ctx.fillText('E', vEqX + 24, yEq);

      ctx.save();
      ctx.setLineDash([9, 8]);
      ctx.strokeStyle = YELLOW;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(vEqX, yEq);
      ctx.lineTo(vEqX, oy);
      ctx.stroke();
      ctx.restore();
      ctx.fillText(isRev ? 'V_aE' : 'V_bE', vEqX, oy + 28);
      break;
    }

    case 'conductimetry_v': {
      drawAxes('V_b', 'G');
      const vx = ox + axW * 0.48;
      const vy = oy - axH * 0.24;
      ctx.strokeStyle = YELLOW;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ox + 10, oy - axH * 0.85);
      ctx.lineTo(vx, vy);
      ctx.lineTo(ox + axW - 15, oy - axH * 0.72);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([8, 8]);
      ctx.strokeStyle = SKY;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      ctx.lineTo(vx, oy);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = SKY;
      ctx.font = FONT_SUB;
      ctx.textAlign = 'center';
      ctx.fillText('V_bE', vx, oy + 28);
      break;
    }

    case 'vertical_fall': {
      const cx = bx + bw / 2;
      const cy = by + bh / 2 + 10;
      ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      drawVectorStroke(ctx, cx, cy, cx, cy + 210, SKY, 5);
      drawVectorStroke(ctx, cx - 18, cy, cx - 18, cy - 110, MINT, 4.5);
      drawVectorStroke(ctx, cx + 18, cy, cx + 18, cy - 155, YELLOW, 4.5);

      ctx.font = FONT_SUB;
      ctx.fillStyle = SKY;
      ctx.fillText('P', cx + 22, cy + 165);
      ctx.fillStyle = MINT;
      ctx.fillText('Π', cx - 44, cy - 95);
      ctx.fillStyle = YELLOW;
      ctx.fillText('f', cx + 40, cy - 135);
      break;
    }

    case 'projectile': {
      drawAxes('x', 'y');
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      for (let i = 0; i <= 50; i++) {
        const u = i / 50;
        const px = ox + u * (axW - 30);
        const py = oy - 4 * u * (1 - u) * (axH - 80);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      const mx = ox + (axW - 30) * 0.3;
      const my = oy - 4 * 0.3 * 0.7 * (axH - 80);
      drawVectorStroke(ctx, mx, my, mx + 95, my - 58, YELLOW, 4.5);
      drawVectorStroke(ctx, mx, my, mx, my + 120, SKY, 4.5);
      ctx.fillStyle = YELLOW;
      ctx.font = FONT_SUB;
      ctx.fillText('v', mx + 98, my - 64);
      ctx.fillStyle = SKY;
      ctx.fillText('Δv', mx + 22, my + 95);
      break;
    }

    case 'inclined_plane': {
      const x1 = bx + 85;
      const y1 = by + bh - 110;
      const x2 = bx + bw - 75;
      const y2 = by + 230;
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y1);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2 - 22;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-Math.atan2(y1 - y2, x2 - x1));
      ctx.fillStyle = 'rgba(254, 240, 138, 0.24)';
      ctx.strokeStyle = YELLOW;
      ctx.lineWidth = 3.5;
      ctx.fillRect(-44, -28, 88, 56);
      ctx.strokeRect(-44, -28, 88, 56);
      ctx.restore();

      drawVectorStroke(ctx, cx, cy, cx, cy + 150, SKY, 4.5);
      drawVectorStroke(ctx, cx, cy, cx - 55, cy - 110, MINT, 4.5);
      ctx.fillStyle = SKY;
      ctx.font = FONT_SUB;
      ctx.fillText('P', cx + 22, cy + 125);
      ctx.fillStyle = MINT;
      ctx.fillText('R', cx - 72, cy - 105);
      break;
    }

    case 'work_energy': {
      drawAxes('t', 'E');
      const bars = [
        { x: ox + 70, h: axH * 0.78, color: SKY, lbl: 'E_pe' },
        { x: ox + 205, h: axH * 0.68, color: YELLOW, lbl: 'E_c' },
        { x: ox + 340, h: axH * 0.56, color: MINT, lbl: 'E_pp' },
      ];
      for (const b of bars) {
        ctx.fillStyle = b.color;
        ctx.fillRect(b.x, oy - b.h, 76, b.h);
        ctx.fillStyle = WHITE;
        ctx.font = FONT_SUB;
        ctx.textAlign = 'center';
        ctx.fillText(b.lbl, b.x + 38, oy - b.h - 22);
      }
      break;
    }

    case 'magnetic_solenoid': {
      const cx = bx + bw / 2;
      const cy = by + bh / 2 + 10;
      ctx.strokeStyle = YELLOW;
      ctx.lineWidth = 3.5;
      for (let i = -3; i <= 3; i++) {
        const px = cx + i * 56;
        ctx.beginPath();
        ctx.arc(px, cy - 115, 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(px, cy + 115, 16, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const dy of [-50, 0, 50]) {
        drawVectorStroke(ctx, cx - 210, cy + dy, cx + 210, cy + dy, MINT, 4);
      }
      ctx.fillStyle = MINT;
      ctx.font = FONT_SUB;
      ctx.textAlign = 'center';
      ctx.fillText('B = cst', cx, cy - 165);
      break;
    }

    case 'circular_motion': {
      const cx = bx + bw / 2;
      const cy = by + bh / 2 + 15;
      const r = 175;
      ctx.save();
      ctx.setLineDash([12, 10]);
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = FONT_SUB;
      ctx.fillText('O', cx + 22, cy + 12);

      const mx = cx + r * Math.cos(-Math.PI / 4);
      const my = cy + r * Math.sin(-Math.PI / 4);
      drawVectorStroke(ctx, mx, my, mx + 90, my + 90, YELLOW, 4.5);
      drawVectorStroke(ctx, mx, my, mx - 85, my + 85, SKY, 4.5);
      ctx.fillStyle = YELLOW;
      ctx.fillText('v', mx + 96, my + 96);
      ctx.fillStyle = SKY;
      ctx.fillText('Δv', mx - 95, my + 95);
      break;
    }

    case 'refraction_snell': {
      const cx = bx + bw / 2;
      const cy = by + bh / 2 + 15;
      ctx.strokeStyle = SKY;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(bx + 45, cy);
      ctx.lineTo(bx + bw - 45, cy);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([10, 8]);
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(cx, by + 95);
      ctx.lineTo(cx, by + bh - 65);
      ctx.stroke();
      ctx.restore();

      drawVectorStroke(ctx, cx - 175, cy - 185, cx, cy, '#fca5a5', 5);
      drawVectorStroke(ctx, cx, cy, cx + 115, cy + 205, YELLOW, 5);
      ctx.fillStyle = WHITE;
      ctx.font = FONT_SUB;
      ctx.fillText('i₁', cx - 55, cy - 95);
      ctx.fillStyle = YELLOW;
      ctx.fillText('i₂', cx + 38, cy + 105);
      ctx.fillStyle = SKY;
      ctx.fillText('n₁', bx + 75, cy - 30);
      ctx.fillText('n₂', bx + 75, cy + 36);
      break;
    }
  }

  ctx.restore();
}

/**
 * Renders the 2048x1024 high-resolution classic dark green chalkboard (#143628)
 * with crisp white (#f8fafc) and pastel yellow (#fef08a) mathematical/chemical equations.
 */
export function renderChalkboardCanvas(
  canvas: HTMLCanvasElement,
  boardKey: string,
): ChalkboardSpec {
  if (canvas.width !== 2048 || canvas.height !== 1024) {
    canvas.width = 2048;
    canvas.height = 1024;
  }
  const ctx = canvas.getContext('2d')!;
  const spec = getChalkboardSpec(boardKey);

  // Classic dark school chalkboard green (#143628)
  ctx.fillStyle = '#143628';
  ctx.fillRect(0, 0, 2048, 1024);

  // Subtle chalk-dust vignette & natural slate depth
  const dustGrad = ctx.createRadialGradient(1024, 512, 120, 1024, 512, 1120);
  dustGrad.addColorStop(0, 'rgba(236, 253, 245, 0.06)');
  dustGrad.addColorStop(0.65, 'rgba(20, 54, 40, 0.0)');
  dustGrad.addColorStop(1, 'rgba(7, 24, 17, 0.28)');
  ctx.fillStyle = dustGrad;
  ctx.fillRect(0, 0, 2048, 1024);

  // Faint horizontal chalkboard wipe strokes
  ctx.fillStyle = 'rgba(248, 250, 252, 0.018)';
  for (let i = 0; i < 14; i++) {
    ctx.fillRect(40 + (i % 3) * 80, 170 + i * 58, 1820, 18);
  }

  // Header bar: Arabic curriculum title on right (RTL), level badge on left (RTL)
  ctx.save();
  ctx.direction = 'rtl';
  ctx.fillStyle = YELLOW;
  ctx.font = 'bold 44px "Cairo", "Tajawal", "Noto Sans Arabic", "DejaVu Sans", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.title, 1966, 84);

  ctx.fillStyle = SKY;
  ctx.font = 'bold 31px "Cairo", "Noto Sans Arabic", "DejaVu Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(spec.badge, 76, 84);
  ctx.direction = 'ltr';

  // Crisp chalk divider line
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(68, 140);
  ctx.lineTo(1980, 140);
  ctx.stroke();
  ctx.restore();

  // Equation rows on left 2/3 of chalkboard (x = 76 .. 1340)
  const startY = 260;
  const rowStep = 178;
  for (let i = 0; i < spec.lines.length; i++) {
    const lineTokens = spec.lines[i];
    const arLabel = spec.lineLabels?.[i];
    const reservedLabelW = arLabel ? 260 : 0;
    const maxAllowed = 1265 - reservedLabelW;
    const lineWidth = measureTokens(ctx, lineTokens, 1);
    const scale = lineWidth > maxAllowed ? Math.max(0.84, maxAllowed / lineWidth) : 1;
    drawTokens(ctx, lineTokens, 76, startY + i * rowStep, scale);

    if (arLabel) {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.fillStyle = 'rgba(186, 230, 253, 0.88)';
      ctx.font = 'bold 28px "Cairo", "Noto Sans Arabic", "DejaVu Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(arLabel, 1340, startY + i * rowStep);
      ctx.restore();
    }
  }

  // Right-side chalk schematic curve / vector diagram
  drawDiagram(ctx, spec);

  return spec;
}
