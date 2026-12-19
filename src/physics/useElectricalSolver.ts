import { useMemo } from 'react';

export type ElectricalExpId =
  | 'exp_rc_lamps'
  | 'exp_rc_micro'
  | 'exp_rl_lamps'
  | 'exp_rl_magnetic'
  | 'exp_oscilloscope';

export type Unit3ExperimentMode = 'legacy_rc_rl' | ElectricalExpId;

export interface ElectricalMetaChoiceSpec {
  id: ElectricalExpId;
  title: string;
  shortTitle: string;
  subtitle: string;
  circuitType: 'rc' | 'rl';
}

export const ELECTRICAL_EXPERIMENTS_META: ElectricalMetaChoiceSpec[] = [
  {
    id: 'exp_rc_lamps',
    title: 'إبراز دور المكثفة بتجربة المصباحين',
    shortTitle: 'المكثفة والمصباحين',
    subtitle: 'توهج لحظي ثم انطفاء تدريجي في فرع المكثفة مقابل إضاءة دائمة في الفرع الأومي',
    circuitType: 'rc',
  },
  {
    id: 'exp_rc_micro',
    title: 'شحن وتفريغ المكثفة مع الشرح المجهري لانتقال الإلكترونات',
    shortTitle: 'الشحن/التفريغ المجهري',
    subtitle: 'حركة الإلكترونات عكس التيار، تراكم الشحنات +/− على اللبوسين، وتنامي الحقل الكهربائي E',
    circuitType: 'rc',
  },
  {
    id: 'exp_rl_lamps',
    title: 'إبراز دور الوشيعة بتجربة المصباحين',
    shortTitle: 'الوشيعة والمصباحين',
    subtitle: 'تأخر إضاءة المصباح التحريضي مع نواة حديدية منزلقة (تضاعف L) وتكافؤ الإنارة الدائمة',
    circuitType: 'rl',
  },
  {
    id: 'exp_rl_magnetic',
    title: 'ظهور وانقطاع التيار في الوشيعة مع إظهار تغيّر الحقل المغناطيسي',
    shortTitle: 'المجال المغناطيسي والصمام',
    subtitle: 'صمام التفريغ الحر (Diode)، شرارة القاطعة، إبرتا بوصلتين، وحلقات B(t) الحية',
    circuitType: 'rl',
  },
  {
    id: 'exp_oscilloscope',
    title: 'استعمال راسم الاهتزاز المهبطي',
    shortTitle: 'راسم الاهتزاز المهبطي',
    subtitle: 'قياس uC/uL و uR بهيكل مشترك (Common Ground) مع عكس القناة INV_CH2 وتحديد τ',
    circuitType: 'rc',
  },
];

export interface ElectricalSolverInput {
  expId: ElectricalExpId;
  simTimeSec: number;
  switchPos: 0 | 1 | 2;
  emf: number;
  R: number;
  rCoil: number;
  C_uF: number;
  L_H: number;
  R_L1?: number;
  R_L2?: number;
  ironCoreInserted: boolean;
  diodeConnected: boolean;
  scopeCircuitMode: 'rc' | 'rl';
  vDivCh1: number;
  vDivCh2: number;
  msDiv: number;
  posY1: number;
  posY2: number;
  invCh2: boolean;
  dualMode: boolean;
  holdRun: boolean;
  exaoMode?: boolean;
}

export interface ElectricalSolverOutput {
  expId: ElectricalExpId;
  tSec: number;
  tauSec: number;
  uMainV: number;
  uRV: number;
  iBranch1A: number;
  iMainA: number;
  l1Brightness: number;
  l2Brightness: number;
  plateChargeRatio: number; // 0..1 on cutaway Plate A (+), Plate B (-)
  electronSpeedNorm: number; // Signed; positive means conventional loop direction, negative opposite
  sparkIntensity: number; // 0..1 when coil switch opens without freewheeling diode
  bFieldNorm: number; // 0..1
  compassDeflectionRad: number;
  ammeterNorm: number; // 0..1 or -1..+1 when signed
  voltmeterNorm: number; // 0..1
  maxDisplayTimeSec: number;
  ch1Samples: number[]; // Volts across t in [0, 10 * msDiv / 1000]
  ch2Samples: number[]; // Volts (signed) across t in [0, 10 * msDiv / 1000]
  maxSteadyCurrentA: number;
}

export function computeElectricalExperimentState(
  inp: ElectricalSolverInput,
): ElectricalSolverOutput {
  const E = Math.max(0.5, inp.emf);
  const t = Math.max(0, inp.simTimeSec);
  const kClosed = inp.switchPos !== 0;

  if (inp.expId === 'exp_rc_lamps') {
    const C_F = Math.max(1e-5, inp.C_uF * 1e-6);
    const rL1 = Math.max(1.0, inp.R_L1 ?? 12.0);
    const rL2 = Math.max(1.0, inp.R_L2 ?? 12.0);
    const tau = rL2 * C_F; // e.g., 12 * 4700e-6 = 0.0564 s (or stretched cleanly via C_uF slider)
    const expTerm = Math.exp(-t / Math.max(1e-4, tau));
    const i1 = kClosed ? E / rL1 : 0;
    const i2 = kClosed ? (E / rL2) * expTerm : 0;
    const uC = kClosed ? E * (1 - expTerm) : 0;
    const iMax = Math.max(0.01, E / Math.min(rL1, rL2));

    return {
      expId: inp.expId,
      tSec: t,
      tauSec: tau,
      uMainV: uC,
      uRV: i2 * rL2,
      iBranch1A: i1,
      iMainA: i2,
      l1Brightness: kClosed ? Math.min(1, (i1 / iMax) ** 1.3) : 0,
      l2Brightness: kClosed ? Math.min(1, (i2 / iMax) ** 1.3) : 0,
      plateChargeRatio: uC / E,
      electronSpeedNorm: kClosed ? -(i2 / iMax) : 0,
      sparkIntensity: 0,
      bFieldNorm: 0,
      compassDeflectionRad: 0,
      ammeterNorm: Math.min(1, Math.abs(i2) / 1.0),
      voltmeterNorm: Math.min(1, uC / 10.0),
      maxDisplayTimeSec: Math.max(0.25, 6 * tau),
      ch1Samples: [],
      ch2Samples: [],
      maxSteadyCurrentA: iMax,
    };
  }

  if (inp.expId === 'exp_rc_micro') {
    const C_F = Math.max(1e-6, inp.C_uF * 1e-6);
    const R = Math.max(1.0, inp.R);
    const tau = R * C_F;
    const iMax = E / R;
    let uC = 0;
    let i = 0;
    if (inp.switchPos === 1) {
      const e = Math.exp(-t / Math.max(1e-5, tau));
      uC = E * (1 - e);
      i = iMax * e;
    } else if (inp.switchPos === 2) {
      const e = Math.exp(-t / Math.max(1e-5, tau));
      uC = E * e;
      i = -iMax * e;
    } else {
      uC = E * 0.5;
      i = 0;
    }
    return {
      expId: inp.expId,
      tSec: t,
      tauSec: tau,
      uMainV: uC,
      uRV: i * R,
      iBranch1A: i,
      iMainA: i,
      l1Brightness: 0,
      l2Brightness: 0,
      plateChargeRatio: Math.max(0, Math.min(1, uC / E)),
      // Strictly opposite conventional current direction!
      electronSpeedNorm: -(i / Math.max(1e-5, iMax)),
      sparkIntensity: 0,
      bFieldNorm: 0,
      compassDeflectionRad: 0,
      ammeterNorm: Math.max(-1, Math.min(1, i / Math.max(0.05, iMax))),
      voltmeterNorm: Math.min(1, uC / Math.max(10, E)),
      maxDisplayTimeSec: Math.max(0.05, 6 * tau),
      ch1Samples: [],
      ch2Samples: [],
      maxSteadyCurrentA: iMax,
    };
  }

  if (inp.expId === 'exp_rl_lamps') {
    const L_eff = inp.ironCoreInserted ? Math.max(0.2, inp.L_H) : Math.max(0.05, inp.L_H * 0.25);
    const r = Math.max(1.0, inp.rCoil);
    const R = Math.max(1.0, inp.R);
    const rL1 = Math.max(1.0, inp.R_L1 ?? 12.0);
    const rL2 = Math.max(1.0, inp.R_L2 ?? 12.0);
    const tau = L_eff / (rL2 + r);
    const i1Steady = E / (rL1 + R);
    const i2Steady = E / (rL2 + r);
    const e = Math.exp(-t / Math.max(1e-4, tau));
    const i1 = kClosed ? i1Steady : 0;
    const i2 = kClosed ? i2Steady * (1 - e) : 0;
    const uL = kClosed ? r * i2 + (E - (rL2 + r) * i2) : 0;
    const refMax = Math.max(0.01, Math.max(i1Steady, i2Steady));

    return {
      expId: inp.expId,
      tSec: t,
      tauSec: tau,
      uMainV: uL,
      uRV: i1 * R,
      iBranch1A: i1,
      iMainA: i2,
      l1Brightness: kClosed ? Math.min(1, (i1 / refMax) ** 1.15) : 0,
      l2Brightness: kClosed ? Math.min(1, (i2 / refMax) ** 1.15) : 0,
      plateChargeRatio: 0,
      electronSpeedNorm: kClosed ? -(i2 / refMax) : 0,
      sparkIntensity: 0,
      bFieldNorm: kClosed ? i2 / refMax : 0,
      compassDeflectionRad: kClosed ? 0.85 * (i2 / refMax) : 0,
      ammeterNorm: Math.min(1, i2 / 1.0),
      voltmeterNorm: Math.min(1, Math.abs(uL) / 10.0),
      maxDisplayTimeSec: Math.max(0.3, 6 * tau),
      ch1Samples: [],
      ch2Samples: [],
      maxSteadyCurrentA: i2Steady,
    };
  }

  if (inp.expId === 'exp_rl_magnetic') {
    const L_eff = inp.ironCoreInserted ? Math.max(0.2, inp.L_H) : Math.max(0.05, inp.L_H * 0.25);
    const r = Math.max(1.0, inp.rCoil);
    const R = Math.max(5.0, inp.R);
    const I0 = E / (R + r);
    const tauOn = L_eff / (R + r);
    const tauOff = inp.diodeConnected ? L_eff / r : L_eff / (r + 1800.0);

    let i = 0;
    let spark = 0;
    if (inp.switchPos === 1) {
      i = I0 * (1 - Math.exp(-t / Math.max(1e-4, tauOn)));
    } else {
      i = I0 * Math.exp(-t / Math.max(1e-5, tauOff));
      if (!inp.diodeConnected && t < 0.14) {
        spark = Math.max(0, 1 - t / 0.14);
      }
    }
    const bNorm = Math.min(1, Math.max(0, i / Math.max(1e-5, I0)));
    return {
      expId: inp.expId,
      tSec: t,
      tauSec: inp.switchPos === 1 ? tauOn : tauOff,
      uMainV: inp.switchPos === 1 ? E - i * R : -i * r,
      uRV: i * R,
      iBranch1A: i,
      iMainA: i,
      l1Brightness: 0,
      l2Brightness: 0,
      plateChargeRatio: 0,
      electronSpeedNorm: -bNorm,
      sparkIntensity: spark,
      bFieldNorm: bNorm,
      compassDeflectionRad: bNorm * 1.15,
      ammeterNorm: bNorm,
      voltmeterNorm: 0,
      maxDisplayTimeSec: Math.max(0.18, 6 * (inp.switchPos === 1 ? tauOn : tauOff)),
      ch1Samples: [],
      ch2Samples: [],
      maxSteadyCurrentA: I0,
    };
  }

  // exp_oscilloscope (10-division sweep window at `10 * msDiv ms`)
  const isRL = inp.scopeCircuitMode === 'rl';
  const R = Math.max(1.0, inp.R);
  const r = Math.max(0.5, inp.rCoil);
  const C_F = Math.max(1e-6, inp.C_uF * 1e-6);
  const L_eff = inp.ironCoreInserted ? Math.max(0.05, inp.L_H) : Math.max(0.02, inp.L_H * 0.25);
  const tau = isRL ? L_eff / (R + r) : R * C_F;
  const sweepSec = Math.max(0.002, 10 * (inp.msDiv / 1000.0));
  const N = 160;
  const ch1Samples: number[] = [];
  const ch2Samples: number[] = [];

  const evalAt = (tx: number) => {
    const e = Math.exp(-tx / Math.max(1e-5, tau));
    let u1 = 0;
    let uR = 0;
    if (!isRL) {
      if (inp.switchPos === 1) {
        u1 = E * (1 - e);
        uR = E * e;
      } else if (inp.switchPos === 2) {
        u1 = E * e;
        uR = -E * e;
      }
    } else {
      const iMax = E / (R + r);
      if (inp.switchPos === 1) {
        const iVal = iMax * (1 - e);
        uR = iVal * R;
        u1 = E - uR; // uL = E - uR
      } else if (inp.switchPos === 2) {
        const iVal = iMax * e;
        uR = iVal * R;
        u1 = -uR;
      }
    }
    // Common-ground topology: CH2 wire reads -u_R relative to common junction M; INV_CH2 restores +u_R
    const u2Signed = inp.invCh2 ? uR : -uR;
    return { u1, u2Signed, iVal: uR / R };
  };

  for (let s = 0; s < N; s++) {
    const tx = (s / (N - 1)) * sweepSec;
    const val = evalAt(tx);
    ch1Samples.push(val.u1);
    ch2Samples.push(val.u2Signed);
  }
  const cur = evalAt(t);

  return {
    expId: inp.expId,
    tSec: t,
    tauSec: tau,
    uMainV: cur.u1,
    uRV: cur.u2Signed,
    iBranch1A: cur.iVal,
    iMainA: cur.iVal,
    l1Brightness: 0,
    l2Brightness: 0,
    plateChargeRatio: !isRL ? Math.max(0, Math.min(1, cur.u1 / E)) : 0,
    electronSpeedNorm: -(cur.iVal / Math.max(0.01, E / R)),
    sparkIntensity: 0,
    bFieldNorm: isRL ? Math.min(1, Math.abs(cur.iVal) / Math.max(0.01, E / (R + r))) : 0,
    compassDeflectionRad: 0,
    ammeterNorm: 0,
    voltmeterNorm: 0,
    maxDisplayTimeSec: sweepSec,
    ch1Samples,
    ch2Samples,
    maxSteadyCurrentA: E / (R + (isRL ? r : 0)),
  };
}

export function useElectricalSolver(input: ElectricalSolverInput): ElectricalSolverOutput {
  return useMemo(
    () => computeElectricalExperimentState(input),
    [
      input.expId,
      input.simTimeSec,
      input.switchPos,
      input.emf,
      input.R,
      input.rCoil,
      input.C_uF,
      input.L_H,
      input.R_L1,
      input.R_L2,
      input.ironCoreInserted,
      input.diodeConnected,
      input.scopeCircuitMode,
      input.vDivCh1,
      input.vDivCh2,
      input.msDiv,
      input.posY1,
      input.posY2,
      input.invCh2,
      input.dualMode,
      input.holdRun,
    ],
  );
}
