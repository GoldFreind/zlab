/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * المختبر الافتراضي للعلوم الفيزيائية — الطور الثانوي الجزائري (2026–2027)
 * Pure React + TypeScript + Vite + Three.js Unified 3D Entrypoint (Floating-Dock UI).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  StepForward,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  SlidersHorizontal,
  Tag,
  X,
  Beaker,
  FlaskConical,
  Snowflake,
  Droplets,
  BookmarkCheck,
  Zap,
  SkipForward,
  ThermometerSnowflake,
  ClipboardList,
  Compass,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { labAudio } from './utils/labAudio';
import {
  CURRICULUM_TREE,
  LabMode,
  LevelCode,
  PRECISION_CONFIG,
  PrecisionTier,
  SpeedMultiplier,
  UNITS_MAP,
  UnitId,
  getDefaultParams,
} from './data/curriculum';
import {
  StreamId,
  TP_CARDS,
  TpCardSpec,
  getDefaultStreamForLevel,
  getProgressionUnitsForLevelAndStream,
  getStreamsForLevel,
  getTpCardsForLevelAndStream,
} from './data/curriculumLabs';
import { TpGuideDrawer } from './components/TpGuideDrawer';
import { computeSimulation } from './physics/simulationEngine';
import {
  INITIAL_TITRATION_WORKFLOW,
  TitrationWorkflowState,
  UNIT1_SAMPLE_COUNT,
  Unit1CurveKey,
  Unit1Method,
  buildAll10RecordedPoints,
  computeTitrationMetricsFromVe,
  computeUnit1Simulation,
} from './physics/unit1Kinetics';
import {
  BURETTE_ZERO_TOTAL_SEC,
  CUP_TO_FLASK_SEC,
  CUP_TO_ICE_SEC,
  DISCARD_TO_SINK_SEC,
  SINGLE_DROP_SEC,
  STARCH_ADD_SEC,
  computeIceCoolingState,
  computePipetteDistributionState,
} from './physics/titrationAnimation';
import {
  UNIT2_BODY_PRESETS,
  Unit2BodyType,
  Unit2CurveKey,
  Unit2SubSim,
  computeUnit2Simulation,
  getDefaultCurveForUnit2SubSim,
  getDefaultUnit2Params,
} from './physics/unit2Mechanics';
import {
  Unit3CircuitType,
  Unit3CurveKey,
  Unit3SwitchPos,
  computeUnit3Simulation,
  getDefaultUnit3Params,
} from './physics/unit3Electric';
import {
  ELECTRICAL_EXPERIMENTS_META,
  ElectricalExpId,
  Unit3ExperimentMode,
  useElectricalSolver,
} from './physics/useElectricalSolver';
import {
  Unit4CurveKey,
  Unit4IndicatorKey,
  Unit4TitrationMode,
  computeUnit4Simulation,
  getDefaultUnit4Params,
} from './physics/unit4AcidsBases';
import {
  Unit5CurveKey,
  Unit5DecayMode,
  computeUnit5Simulation,
  getDefaultUnit5Params,
} from './physics/unit5Nuclear';
import { LabViewport3D } from './components/LabViewport3D';
import {
  CorridorEnterPayload,
  LabCorridor3D,
  ROOM_DOORS,
  RoomDoorSpec,
} from './components/LabCorridor3D';
import { LabRoom3D } from './components/LabRoom3D';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  ResultsPanel,
  ResultsTab,
  Unit1PanelBridge,
  Unit2PanelBridge,
  Unit3PanelBridge,
  Unit4PanelBridge,
  Unit5PanelBridge,
} from './components/ResultsPanel';

const LEVEL_UNITS: {
  code: LevelCode;
  title: string;
  unitIds: UnitId[];
}[] = CURRICULUM_TREE.map((lvl) => ({
  code: lvl.code,
  title: lvl.title,
  unitIds: lvl.streams.flatMap((s) => s.trimesters.flatMap((t) => t.unitIds)),
}));

function getMergedDefaultParams(unitId: UnitId): Record<string, number> {
  return {
    ...getDefaultParams(unitId),
    ...(unitId === '3as-u2-mechanics' ? getDefaultUnit2Params() : {}),
    ...(unitId === '3as-u3-rc-rl' ? getDefaultUnit3Params() : {}),
    ...(unitId === '3as-u4-acids-bases' ? getDefaultUnit4Params() : {}),
    ...(unitId === '3as-u5-nuclear' ? getDefaultUnit5Params() : {}),
  };
}

function getInitialRoute(): {
  startInCorridor: boolean;
  unitId: UnitId;
  method: Unit1Method;
  unit2Sub: Unit2SubSim;
  unit3Circuit: Unit3CircuitType;
  unit4Mode: Unit4TitrationMode;
  unit5Decay: Unit5DecayMode;
} {
  if (typeof window === 'undefined') {
    return {
      startInCorridor: true,
      unitId: '3as-u1-kinetics',
      method: 'titration',
      unit2Sub: 'vertical_fall',
      unit3Circuit: 'rc',
      unit4Mode: 'acid_by_base',
      unit5Decay: 'alpha',
    };
  }
  const search = new URLSearchParams(window.location.search);
  const unitParam = search.get('unit') as UnitId | null;
  const methodParam = search.get('method') as Unit1Method | null;
  const viewParam = search.get('view');
  const subParam = search.get('sub') as Unit2SubSim | null;
  const u3Param = search.get('u3') as Unit3CircuitType | null;
  const u4Param = search.get('u4') as Unit4TitrationMode | null;
  const u5Param = search.get('u5') as Unit5DecayMode | null;

  return {
    startInCorridor: !unitParam && !methodParam && viewParam !== 'lab',
    unitId: unitParam && unitParam in UNITS_MAP ? unitParam : '3as-u1-kinetics',
    method:
      methodParam === 'conductimetry' ||
      methodParam === 'pressure' ||
      methodParam === 'gas_volume'
        ? methodParam
        : 'titration',
    unit2Sub:
      subParam === 'projectile' || subParam === 'inclined_plane'
        ? subParam
        : 'vertical_fall',
    unit3Circuit: u3Param === 'rl' ? 'rl' : 'rc',
    unit4Mode: u4Param === 'base_by_acid' ? 'base_by_acid' : 'acid_by_base',
    unit5Decay:
      u5Param === 'beta_minus' || u5Param === 'beta_plus' ? u5Param : 'alpha',
  };
}

export default function App() {
  const initial = useMemo(() => getInitialRoute(), []);

  const [viewMode, setViewMode] = useState<'corridor' | 'room' | 'lab'>(
    initial.startInCorridor ? 'corridor' : 'lab',
  );
  const [activeRoom, setActiveRoom] = useState<RoomDoorSpec>(
    () => ROOM_DOORS.find((d) => d.unitId === initial.unitId) ?? ROOM_DOORS[0],
  );
  const [activeUnitId, setActiveUnitId] = useState<UnitId>(initial.unitId);
  const [params, setParams] = useState<Record<string, number>>(() =>
    getMergedDefaultParams(initial.unitId),
  );

  // Unit 1 multi-method state (Colorimetric Titration, Conductimetry, Pressure, Gas Volume)
  const [unit1Method, setUnit1Method] = useState<Unit1Method>(initial.method);
  const [unit1CurveKey, setUnit1CurveKey] = useState<Unit1CurveKey>(
    initial.method === 'conductimetry'
      ? 'sigma'
      : initial.method === 'pressure'
        ? 'P'
        : initial.method === 'gas_volume'
          ? 'Vgaz'
          : 'x',
  );
  const [titrationWorkflow, setTitrationWorkflow] =
    useState<TitrationWorkflowState>(INITIAL_TITRATION_WORKFLOW);

  // Unit 2 multi-subsimulator state
  const [unit2SubSim, setUnit2SubSim] = useState<Unit2SubSim>(initial.unit2Sub);
  const [unit2CurveKey, setUnit2CurveKey] = useState<Unit2CurveKey>(
    getDefaultCurveForUnit2SubSim(initial.unit2Sub),
  );

  // Unit 3 Electric Dipoles
  const [unit3Circuit, setUnit3Circuit] = useState<Unit3CircuitType>(
    initial.unit3Circuit,
  );
  const [unit3SwitchPos, setUnit3SwitchPos] = useState<Unit3SwitchPos>(1);
  const [unit3CurveKey, setUnit3CurveKey] = useState<Unit3CurveKey>(
    initial.unit3Circuit === 'rl' ? 'i' : 'uMain',
  );
  const [elecWireMask, setElecWireMask] = useState<number>(15);
  const [unit3ExpMode, setUnit3ExpMode] = useState<Unit3ExperimentMode>('exp_rc_lamps');
  const [elecIronCore, setElecIronCore] = useState<boolean>(true);
  const [elecDiode, setElecDiode] = useState<boolean>(true);
  const [scopeVDiv1, setScopeVDiv1] = useState<number>(5);
  const [scopeVDiv2, setScopeVDiv2] = useState<number>(5);
  const [scopeMsDiv, setScopeMsDiv] = useState<number>(20);
  const [scopeInvCh2, setScopeInvCh2] = useState<boolean>(true);
  const [scopeDual, setScopeDual] = useState<boolean>(true);
  const [scopeHoldRun, setScopeHoldRun] = useState<boolean>(true);

  // Unit 4 Acid-Base pH Titration
  const [unit4Mode, setUnit4Mode] = useState<Unit4TitrationMode>(
    initial.unit4Mode,
  );
  const [unit4Indicator, setUnit4Indicator] = useState<Unit4IndicatorKey>(
    initial.unit4Mode === 'base_by_acid' ? 'methyl_orange' : 'phenolphthalein',
  );
  const [unit4CurveKey, setUnit4CurveKey] = useState<Unit4CurveKey>('ph');
  const [phCal, setPhCal] = useState<{
    cal7: boolean;
    cal4: boolean;
    immersed: boolean;
    calStep: 0 | 1 | 2;
  }>({ cal7: false, cal4: false, immersed: true, calStep: 0 });

  // Unit 5 Nuclear Decay
  const [unit5Decay, setUnit5Decay] = useState<Unit5DecayMode>(
    initial.unit5Decay,
  );
  const [unit5CurveKey, setUnit5CurveKey] = useState<Unit5CurveKey>('N');

  // Fullscreen 3D Lab Shell state (clean minimalist defaults: Free Mode, labels on hover, loupe on drip/click)
  const [labMode, setLabMode] = useState<LabMode>('pro');
  const [speed, setSpeed] = useState<SpeedMultiplier>(1);
  const [precisionTier, setPrecisionTier] =
    useState<PrecisionTier>('laboratory');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [simTime, setSimTime] = useState<number>(0);
  const [guidedStepIndex, setGuidedStepIndex] = useState<number>(0);
  const [loupeEnabled, setLoupeEnabled] = useState<boolean>(false);
  const [showLabels, setShowLabels] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => labAudio.isEnabled());
  const [dockExpanded, setDockExpanded] = useState<boolean>(true);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [tpDrawerOpen, setTpDrawerOpen] = useState<boolean>(false);
  const [resultsTab, setResultsTab] = useState<ResultsTab>('measurements');

  const [selectedStream, setSelectedStream] = useState<StreamId>(() =>
    getDefaultStreamForLevel(UNITS_MAP[initial.unitId].levelCode),
  );
  const [selectedTpId, setSelectedTpId] = useState<string>(() => {
    const initLvl = UNITS_MAP[initial.unitId].levelCode;
    const initStream = getDefaultStreamForLevel(initLvl);
    const list = getTpCardsForLevelAndStream(initLvl, initStream);
    return (
      list.find((t) => t.mappedUnitId === initial.unitId && t.simulationMatch === 'exact')
        ?.id ??
      list.find((t) => t.mappedUnitId === initial.unitId)?.id ??
      list[0]?.id ??
      TP_CARDS[0].id
    );
  });

  const unit = UNITS_MAP[activeUnitId];
  const isUnit1 = activeUnitId === '3as-u1-kinetics';
  const isUnit2 = activeUnitId === '3as-u2-mechanics';
  const isUnit3 = activeUnitId === '3as-u3-rc-rl';
  const isUnit4 = activeUnitId === '3as-u4-acids-bases';
  const isUnit5 = activeUnitId === '3as-u5-nuclear';

  const currentLevelUnits = useMemo(
    () =>
      LEVEL_UNITS.find((l) => l.code === unit.levelCode)?.unitIds ??
      LEVEL_UNITS[0].unitIds,
    [unit.levelCode],
  );

  const availableStreams = useMemo(
    () => getStreamsForLevel(unit.levelCode),
    [unit.levelCode],
  );

  const availableTpCards = useMemo(
    () => getTpCardsForLevelAndStream(unit.levelCode, selectedStream),
    [unit.levelCode, selectedStream],
  );

  const progressionUnits = useMemo(
    () => getProgressionUnitsForLevelAndStream(unit.levelCode, selectedStream),
    [unit.levelCode, selectedStream],
  );

  const activeTpCard = useMemo(
    () =>
      availableTpCards.find((t) => t.id === selectedTpId) ??
      availableTpCards[0] ??
      TP_CARDS[0],
    [availableTpCards, selectedTpId],
  );

  // Compute deterministic simulation snapshots for Units 1..5 dedicated solvers
  const unit1Snapshot = useMemo(() => {
    if (!isUnit1) return null;
    return computeUnit1Simulation(
      unit1Method,
      params,
      simTime,
      precisionTier,
      unit1CurveKey,
      titrationWorkflow,
    );
  }, [
    isUnit1,
    unit1Method,
    params,
    simTime,
    precisionTier,
    unit1CurveKey,
    titrationWorkflow,
  ]);

  const unit2Snapshot = useMemo(() => {
    if (!isUnit2) return null;
    return computeUnit2Simulation(
      unit2SubSim,
      params,
      simTime,
      precisionTier,
      unit2CurveKey,
    );
  }, [isUnit2, unit2SubSim, params, simTime, precisionTier, unit2CurveKey]);

  const unit3Snapshot = useMemo(() => {
    if (!isUnit3) return null;
    return computeUnit3Simulation(
      unit3Circuit,
      unit3SwitchPos,
      params,
      simTime,
      precisionTier,
      unit3CurveKey,
    );
  }, [
    isUnit3,
    unit3Circuit,
    unit3SwitchPos,
    params,
    simTime,
    precisionTier,
    unit3CurveKey,
  ]);

  const unit4Snapshot = useMemo(() => {
    if (!isUnit4) return null;
    return computeUnit4Simulation(
      unit4Mode,
      unit4Indicator,
      params,
      simTime,
      precisionTier,
      unit4CurveKey,
    );
  }, [
    isUnit4,
    unit4Mode,
    unit4Indicator,
    params,
    simTime,
    precisionTier,
    unit4CurveKey,
  ]);

  const unit5Snapshot = useMemo(() => {
    if (!isUnit5) return null;
    return computeUnit5Simulation(
      unit5Decay,
      params,
      simTime,
      precisionTier,
      unit5CurveKey,
    );
  }, [isUnit5, unit5Decay, params, simTime, precisionTier, unit5CurveKey]);

  const activeMaxTime =
    unit2Snapshot?.maxSimTime ??
    unit3Snapshot?.maxSimTimeMs ??
    unit4Snapshot?.maxVolumeMl ??
    unit5Snapshot?.maxSimTime ??
    unit.maxTime;

  // Simulation time loop
  const lastTickRef = useRef<number | null>(null);
  const freezeTitrationClock =
    isUnit1 &&
    unit1Method === 'titration' &&
    (Boolean(titrationWorkflow.pipetteDistributing) ||
      Boolean(titrationWorkflow.sampleToIceAnim) ||
      titrationWorkflow.sampleInIceBath ||
      Boolean(titrationWorkflow.transferToFlaskAnim) ||
      Boolean(titrationWorkflow.starchAddingAnim) ||
      Boolean(titrationWorkflow.discardToSinkAnim) ||
      titrationWorkflow.sampleInFlask);

  useEffect(() => {
    if (!isPlaying || freezeTitrationClock) {
      lastTickRef.current = null;
      return;
    }

    const timer = window.setInterval(() => {
      const now = performance.now();
      const dtSec =
        lastTickRef.current !== null ? (now - lastTickRef.current) / 1000 : 0.05;
      lastTickRef.current = now;

      // Unit 1 takes ~45 real seconds at 1x speed so students can observe color progression and perform manual steps calmly
      const realDurationAt1xSec = isUnit1 ? 45 : 10;
      const unitRate = activeMaxTime / realDurationAt1xSec;
      setSimTime((prev) => {
        const next = prev + dtSec * unitRate * speed;
        if (next >= activeMaxTime) {
          if (labMode === 'demo' && !(isUnit1 && unit1Method === 'titration')) {
            return 0;
          }
          if (!(isUnit1 && unit1Method === 'titration' && labMode === 'demo')) {
            setIsPlaying(false);
          }
          return activeMaxTime;
        }
        return next;
      });
    }, 55);

    return () => window.clearInterval(timer);
  }, [
    isPlaying,
    speed,
    activeMaxTime,
    labMode,
    freezeTitrationClock,
    isUnit1,
    unit1Method,
  ]);

  // Continuous burette drip timer (pauses cleanly near equivalence for starch paste addition)
  useEffect(() => {
    if (
      !isUnit1 ||
      unit1Method !== 'titration' ||
      !titrationWorkflow.continuousDrip ||
      !titrationWorkflow.sampleInFlask ||
      titrationWorkflow.transferToFlaskAnim ||
      titrationWorkflow.starchAddingAnim
    ) {
      return;
    }

    const dripTimer = window.setInterval(() => {
      const trueVeMl = demoStateRef.current.trueVeMl;
      const nearEqMl = trueVeMl > 0.25 ? +(trueVeMl * 0.82).toFixed(2) : 0;
      labAudio.playDropClick(1.0);
      setTitrationWorkflow((prev) => {
        const nextVol = Math.min(50, +(prev.buretteVolumeAddedMl + 0.05).toFixed(2));
        if (
          !prev.starchAdded &&
          nearEqMl > 0.15 &&
          prev.buretteVolumeAddedMl < nearEqMl &&
          nextVol >= nearEqMl
        ) {
          return {
            ...prev,
            buretteVolumeAddedMl: nearEqMl,
            continuousDrip: false,
            singleDropPulse: false,
          };
        }
        if (nextVol >= 50) {
          return { ...prev, buretteVolumeAddedMl: 50, continuousDrip: false };
        }
        return { ...prev, buretteVolumeAddedMl: nextVol };
      });
    }, 210);

    return () => window.clearInterval(dripTimer);
  }, [
    isUnit1,
    unit1Method,
    titrationWorkflow.continuousDrip,
    titrationWorkflow.sampleInFlask,
    titrationWorkflow.transferToFlaskAnim,
    titrationWorkflow.starchAddingAnim,
  ]);

  // If ice-bath quenching was bypassed/forgotten, the reaction continues inside the warm flask
  useEffect(() => {
    if (
      !isUnit1 ||
      unit1Method !== 'titration' ||
      !titrationWorkflow.sampleInFlask ||
      !titrationWorkflow.quenchBypassed
    ) {
      return;
    }
    const driftTimer = window.setInterval(() => {
      setTitrationWorkflow((prev) => {
        if (!prev.quenchBypassed || !prev.sampleInFlask) return prev;
        return {
          ...prev,
          unquenchedElapsedMin: +(
            (prev.unquenchedElapsedMin ?? 0) + 0.18
          ).toFixed(2),
        };
      });
    }, 300);
    return () => window.clearInterval(driftTimer);
  }, [
    isUnit1,
    unit1Method,
    titrationWorkflow.sampleInFlask,
    titrationWorkflow.quenchBypassed,
  ]);

  // 10 Hz lifecycle controller for Unit 1 3D animations (burette zeroing, pipette distribution, cup-to-ice, 2.5s cooling, cup-to-flask, starch dropper)
  const hasUnit1ActiveAnim =
    isUnit1 &&
    unit1Method === 'titration' &&
    (titrationWorkflow.buretteZeroingAnim ||
      Boolean(titrationWorkflow.preMixReacting) ||
      Boolean(titrationWorkflow.pipetteDistributing) ||
      Boolean(titrationWorkflow.sampleToIceAnim) ||
      Boolean(titrationWorkflow.isCoolingInIceBath) ||
      Boolean(titrationWorkflow.transferToFlaskAnim) ||
      Boolean(titrationWorkflow.starchAddingAnim) ||
      Boolean(titrationWorkflow.discardToSinkAnim));

  useEffect(() => {
    if (!hasUnit1ActiveAnim) return;

    const animTimer = window.setInterval(() => {
      const now = Date.now();
      setTitrationWorkflow((prev) => {
        let changed = false;
        const next: TitrationWorkflowState = { ...prev };

        if (prev.buretteZeroingAnim && prev.buretteZeroStartEpochMs) {
          if ((now - prev.buretteZeroStartEpochMs) / 1000 >= BURETTE_ZERO_TOTAL_SEC) {
            next.buretteZeroingAnim = false;
            changed = true;
          }
        }

        if (prev.preMixReacting && prev.preMixStartEpochMs) {
          if ((now - prev.preMixStartEpochMs) / 1000 >= 2.8) {
            next.preMixReacting = false;
            next.pouringIntoCupsAnim = true;
            next.pipetteDistributing = true;
            next.pipetteDistributedCount = 0;
            next.pipetteStartEpochMs = now;
            changed = true;
          }
        }

        if (prev.pipetteDistributing && prev.pipetteStartEpochMs) {
          const pState = computePipetteDistributionState(
            (now - prev.pipetteStartEpochMs) / 1000,
          );
          if (pState.isDone) {
            next.pipetteDistributing = false;
            next.pouringIntoCupsAnim = false;
            next.pipetteDistributedCount = UNIT1_SAMPLE_COUNT;
            changed = true;
          } else if (pState.distributedCount !== prev.pipetteDistributedCount) {
            next.pipetteDistributedCount = pState.distributedCount;
            changed = true;
          }
        }

        if (prev.sampleToIceAnim && prev.sampleToIceStartEpochMs) {
          if ((now - prev.sampleToIceStartEpochMs) / 1000 >= CUP_TO_ICE_SEC) {
            next.sampleToIceAnim = false;
            next.sampleInIceBath = true;
            next.isCoolingInIceBath = true;
            next.iceCoolingStartEpochMs = now;
            next.iceBathTempC = 25.0;
            changed = true;
          }
        }

        if (prev.isCoolingInIceBath && prev.iceCoolingStartEpochMs) {
          const cState = computeIceCoolingState(
            (now - prev.iceCoolingStartEpochMs) / 1000,
          );
          if (cState.isDone) {
            next.isCoolingInIceBath = false;
            next.iceBathTempC = 0.0;
            changed = true;
          } else {
            const roundedTemp = +cState.tempC.toFixed(1);
            if (roundedTemp !== prev.iceBathTempC) {
              next.iceBathTempC = roundedTemp;
              changed = true;
            }
          }
        }

        if (prev.transferToFlaskAnim && prev.transferToFlaskStartEpochMs) {
          if ((now - prev.transferToFlaskStartEpochMs) / 1000 >= CUP_TO_FLASK_SEC) {
            next.transferToFlaskAnim = false;
            changed = true;
          }
        }

        if (prev.starchAddingAnim && prev.starchAnimStartEpochMs) {
          if ((now - prev.starchAnimStartEpochMs) / 1000 >= STARCH_ADD_SEC) {
            next.starchAddingAnim = false;
            changed = true;
          }
        }

        if (prev.discardToSinkAnim && prev.discardToSinkStartEpochMs) {
          if ((now - prev.discardToSinkStartEpochMs) / 1000 >= DISCARD_TO_SINK_SEC) {
            next.discardToSinkAnim = false;
            changed = true;
          }
        }

        return changed ? next : prev;
      });
    }, 95);

    return () => window.clearInterval(animTimer);
  }, [hasUnit1ActiveAnim]);

  // Automated Demo choreography for Unit 1 Colorimetric Titration
  const demoStateRef = useRef({
    simTime: 0,
    workflow: INITIAL_TITRATION_WORKFLOW,
    trueVeMl: 0,
    flaskHex: 0xe0f2fe,
  });
  demoStateRef.current = {
    simTime,
    workflow: titrationWorkflow,
    trueVeMl: unit1Snapshot?.currentSampleTrueVeMl ?? 0,
    flaskHex: unit1Snapshot?.flaskColor.hex ?? 0xe0f2fe,
  };

  useEffect(() => {
    if (
      !isPlaying ||
      labMode !== 'demo' ||
      !isUnit1 ||
      unit1Method !== 'titration'
    ) {
      return;
    }

    const stepTimer = window.setInterval(() => {
      const { simTime: curT, workflow: wf, trueVeMl } = demoStateRef.current;

      // Wait cleanly while any 3D transfer, pre-mix, pipette, cooling, or starch animation is in progress
      if (
        wf.buretteZeroingAnim ||
        wf.preMixReacting ||
        wf.pipetteDistributing ||
        wf.sampleToIceAnim ||
        wf.isCoolingInIceBath ||
        wf.transferToFlaskAnim ||
        wf.starchAddingAnim ||
        wf.discardToSinkAnim
      ) {
        return;
      }

      if (!wf.buretteFilledAndZeroed) {
        setTitrationWorkflow((prev) => ({
          ...prev,
          buretteFilledAndZeroed: true,
          buretteZeroingAnim: true,
          buretteZeroStartEpochMs: Date.now(),
          buretteVolumeAddedMl: 0,
        }));
        return;
      }

      if (!wf.reactantsMixed) {
        setSimTime(0);
        setTitrationWorkflow((prev) => ({
          ...prev,
          titrationR1Added: true,
          titrationR2Added: true,
          reactantsMixed: true,
          preMixReacting: true,
          preMixStartEpochMs: Date.now(),
          pouringIntoCupsAnim: false,
          pipetteDistributing: false,
          pipetteDistributedCount: 0,
        }));
        setIsPlaying(true);
        return;
      }

      // Never pick or cool Sample 1 until all 10 cups have been distributed
      if ((wf.pipetteDistributedCount ?? 0) < UNIT1_SAMPLE_COUNT) {
        return;
      }

      if (!wf.sampleInIceBath && !wf.sampleInFlask) {
        if (wf.recordedPoints.length >= UNIT1_SAMPLE_COUNT) {
          setSimTime(0);
          setTitrationWorkflow({
            ...INITIAL_TITRATION_WORKFLOW,
            buretteFilledAndZeroed: true,
            reactantsMixed: true,
            pipetteDistributedCount: UNIT1_SAMPLE_COUNT,
          });
          return;
        }
        const titratedSet = new Set(wf.recordedPoints.map((pt) => pt.sampleIndex));
        const nextIdx = Array.from(
          { length: UNIT1_SAMPLE_COUNT },
          (_, i) => i,
        ).find((i) => !titratedSet.has(i));
        if (nextIdx === undefined) return;
        const targetT = Math.min(30, (nextIdx + 1) * 3);
        if (curT + 0.05 >= targetT) {
          setTitrationWorkflow((prev) => ({
            ...prev,
            activeSampleIndex: nextIdx,
            sampleToIceAnim: true,
            sampleToIceStartEpochMs: Date.now(),
            sampleInIceBath: false,
            isCoolingInIceBath: false,
            iceBathTempC: 25.0,
            sampleInFlask: false,
            sampleTimeMin: targetT,
            buretteVolumeAddedMl: 0,
            starchAdded: false,
            continuousDrip: false,
          }));
        }
        return;
      }

      if (wf.sampleInIceBath && !wf.sampleInFlask) {
        setTitrationWorkflow((prev) => ({
          ...prev,
          sampleInFlask: true,
          transferToFlaskAnim: true,
          transferToFlaskStartEpochMs: Date.now(),
          buretteVolumeAddedMl: 0,
          starchAdded: false,
        }));
        return;
      }

      if (wf.sampleInFlask) {
        const nearEqMl = trueVeMl > 0.2 ? +(trueVeMl * 0.8).toFixed(2) : 0;
        if (nearEqMl > 0.1 && !wf.starchAdded && wf.buretteVolumeAddedMl < nearEqMl - 0.02) {
          const stepMl = Math.max(0.25, +(nearEqMl * 0.34).toFixed(2));
          const nextVol = Math.min(nearEqMl, +(wf.buretteVolumeAddedMl + stepMl).toFixed(2));
          const reachedNearEq = nextVol >= nearEqMl - 0.02;
          setTitrationWorkflow((prev) => ({
            ...prev,
            continuousDrip: false,
            singleDropPulse: !reachedNearEq,
            buretteVolumeAddedMl: nextVol,
          }));
          return;
        }
        if (trueVeMl > 0.1 && !wf.starchAdded) {
          if (wf.singleDropPulse || wf.continuousDrip) {
            // Visibly pause dripping before adding starch paste
            setTitrationWorkflow((prev) => ({
              ...prev,
              continuousDrip: false,
              singleDropPulse: false,
            }));
            return;
          }
          setLoupeEnabled(true);
          setTitrationWorkflow((prev) => ({
            ...prev,
            continuousDrip: false,
            singleDropPulse: false,
            starchAdded: true,
            starchAddingAnim: true,
            starchAnimStartEpochMs: Date.now(),
          }));
          return;
        }
        if (trueVeMl > 0.05 && wf.buretteVolumeAddedMl < trueVeMl - 0.02) {
          const rem = trueVeMl - wf.buretteVolumeAddedMl;
          const stepMl = rem <= 0.3 ? rem : Math.max(0.15, +(rem * 0.42).toFixed(2));
          setTitrationWorkflow((prev) => ({
            ...prev,
            singleDropPulse: true,
            buretteVolumeAddedMl: Math.min(
              +trueVeMl.toFixed(2),
              +(prev.buretteVolumeAddedMl + stepMl).toFixed(2),
            ),
          }));
          return;
        }
        const veRec = +wf.buretteVolumeAddedMl.toFixed(2);
        const { nI2SampleMmol, xMmol, i2ConcMmolL } =
          computeTitrationMetricsFromVe(veRec);
        setTitrationWorkflow((prev) => {
          const idx = prev.activeSampleIndex ?? prev.recordedPoints.length;
          const filtered = prev.recordedPoints.filter(
            (pt) => pt.sampleIndex !== idx,
          );
          return {
            ...prev,
            activeSampleIndex: null,
            sampleInIceBath: false,
            sampleInFlask: false,
            buretteVolumeAddedMl: 0,
            continuousDrip: false,
            singleDropPulse: false,
            starchAdded: false,
            starchAddingAnim: false,
            discardColorHex: demoStateRef.current.flaskHex,
            discardToSinkAnim: true,
            discardToSinkStartEpochMs: Date.now(),
            recordedPoints: [
              ...filtered,
              {
                sampleIndex: idx,
                timeMin: prev.sampleTimeMin,
                veRecordedMl: veRec,
                veTrueMl: trueVeMl,
                nI2SampleMmol,
                i2ConcMmolL,
                xMmol,
              },
            ].sort((a, b) => a.timeMin - b.timeMin),
          };
        });
      }
    }, 850);

    return () => window.clearInterval(stepTimer);
  }, [isPlaying, labMode, isUnit1, unit1Method]);

  const singleDropTimerRef = useRef<number | null>(null);
  const pourTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (singleDropTimerRef.current !== null) {
        window.clearTimeout(singleDropTimerRef.current);
      }
      if (pourTimerRef.current !== null) {
        window.clearTimeout(pourTimerRef.current);
      }
    };
  }, []);

  const unit3ExpIdx =
    unit3ExpMode === 'legacy_rc_rl'
      ? 0
      : unit3ExpMode === 'exp_rc_lamps'
        ? 1
        : unit3ExpMode === 'exp_rc_micro'
          ? 2
          : unit3ExpMode === 'exp_rl_lamps'
            ? 3
            : unit3ExpMode === 'exp_rl_magnetic'
              ? 4
              : 5;

  const activeElecExpId: ElectricalExpId =
    unit3ExpMode === 'legacy_rc_rl' ? 'exp_oscilloscope' : unit3ExpMode;

  const electricalSolverState = useElectricalSolver({
    expId: activeElecExpId,
    simTimeSec: (simTime / Math.max(1, unit3Snapshot?.maxSimTimeMs ?? 100)) * 0.25,
    switchPos: unit3SwitchPos,
    emf: params.u3_emf ?? 12,
    R: params.u3_R ?? (unit3Circuit === 'rl' ? 100 : 200),
    rCoil: params.u3_r ?? 10,
    C_uF: activeElecExpId === 'exp_rc_lamps' ? Math.max(500, (params.u3_C ?? 100) * 35) : (params.u3_C ?? 100),
    L_H: params.u3_L ?? 1.2,
    ironCoreInserted: elecIronCore,
    diodeConnected: elecDiode,
    scopeCircuitMode: unit3Circuit,
    vDivCh1: scopeVDiv1,
    vDivCh2: scopeVDiv2,
    msDiv: scopeMsDiv,
    posY1: -1.5,
    posY2: 1.5,
    invCh2: scopeInvCh2,
    dualMode: scopeDual,
    holdRun: scopeHoldRun,
  });

  const snapshot = useMemo(() => {
    if (unit1Snapshot) return unit1Snapshot;
    if (unit2Snapshot) return unit2Snapshot;
    if (unit3Snapshot) {
      return {
        ...unit3Snapshot,
        visualState: {
          ...unit3Snapshot.visualState,
          wireMask: elecWireMask,
          unit3ExpIdx,
          simTimeSec: electricalSolverState.tSec,
          cVal: activeElecExpId === 'exp_rc_lamps' ? Math.max(500, (params.u3_C ?? 100) * 35) : (params.u3_C ?? 100),
          lVal: params.u3_L ?? 1.2,
          rIntVal: params.u3_r ?? 10,
          ironCoreInserted: elecIronCore ? 1 : 0,
          diodeConnected: elecDiode ? 1 : 0,
          vDivCh1: scopeVDiv1,
          vDivCh2: scopeVDiv2,
          msDiv: scopeMsDiv,
          invCh2: scopeInvCh2 ? 1 : 0,
          dualMode: scopeDual ? 1 : 0,
          holdRun: scopeHoldRun ? 1 : 0,
        },
      };
    }
    if (unit4Snapshot) {
      return {
        ...unit4Snapshot,
        visualState: {
          ...unit4Snapshot.visualState,
          phCal7Done: phCal.cal7 ? 1 : 0,
          phCal4Done: phCal.cal4 ? 1 : 0,
          phProbeImmersed: phCal.immersed ? 1 : 0,
          phCalStep: phCal.calStep,
          indicatorIdx:
            unit4Indicator === 'bbt'
              ? 0
              : unit4Indicator === 'phenolphthalein'
                ? 1
                : 2,
        },
      };
    }
    if (unit5Snapshot) return unit5Snapshot;
    return computeSimulation(activeUnitId, params, simTime, precisionTier);
  }, [
    unit1Snapshot,
    unit2Snapshot,
    unit3Snapshot,
    unit4Snapshot,
    unit5Snapshot,
    elecWireMask,
    unit3ExpIdx,
    activeElecExpId,
    electricalSolverState,
    elecIronCore,
    elecDiode,
    scopeVDiv1,
    scopeVDiv2,
    scopeMsDiv,
    scopeInvCh2,
    scopeDual,
    scopeHoldRun,
    phCal,
    unit4Indicator,
    activeUnitId,
    params,
    simTime,
    precisionTier,
  ]);

  // Procedural Web Audio loops for magnetic stirrer hum and H2 gas bubble fizz
  useEffect(() => {
    if (!soundEnabled || viewMode !== 'lab' || !isUnit1) {
      labAudio.stopLoops();
      return () => labAudio.stopLoops();
    }
    const stirringActive =
      (unit1Method === 'titration' && titrationWorkflow.sampleInFlask) ||
      (unit1Method === 'conductimetry' && isPlaying) ||
      (unit1Method === 'pressure' && isPlaying);
    labAudio.setStirrerHum(stirringActive, speed);

    const bubblingActive =
      (unit1Method === 'pressure' || unit1Method === 'gas_volume') &&
      isPlaying &&
      (snapshot.visualState.bubbleIntensity ?? 0) > 0.05;
    labAudio.setFizzBubbles(
      bubblingActive,
      snapshot.visualState.bubbleIntensity ?? 0,
    );

    return () => labAudio.stopLoops();
  }, [
    soundEnabled,
    viewMode,
    isUnit1,
    unit1Method,
    isPlaying,
    speed,
    titrationWorkflow.sampleInFlask,
    snapshot.visualState.bubbleIntensity,
  ]);

  const applyTpPreset = (tp: TpCardSpec) => {
    const nextUnitId = tp.mappedUnitId;
    const baseParams = getMergedDefaultParams(nextUnitId);
    const mergedParams = tp.preset?.paramsPatch
      ? { ...baseParams, ...tp.preset.paramsPatch }
      : baseParams;

    setActiveUnitId(nextUnitId);
    setParams(mergedParams);
    setSimTime(0);
    setIsPlaying(false);
    setGuidedStepIndex(0);
    setTitrationWorkflow(INITIAL_TITRATION_WORKFLOW);
    setLoupeEnabled(false);

    if (tp.preset?.unit1Method) {
      const m = tp.preset.unit1Method;
      setUnit1Method(m);
      setUnit1CurveKey(
        m === 'conductimetry'
          ? 'sigma'
          : m === 'pressure'
            ? 'P'
            : m === 'gas_volume'
              ? 'Vgaz'
              : 'x',
      );
    }
    if (tp.preset?.unit2SubSim) {
      setUnit2SubSim(tp.preset.unit2SubSim);
      setUnit2CurveKey(getDefaultCurveForUnit2SubSim(tp.preset.unit2SubSim));
    }
    if (tp.preset?.unit3Circuit) {
      setUnit3Circuit(tp.preset.unit3Circuit);
      setUnit3CurveKey(tp.preset.unit3Circuit === 'rl' ? 'i' : 'uMain');
    }
    if (tp.preset?.unit3SwitchPos !== undefined) {
      setUnit3SwitchPos(tp.preset.unit3SwitchPos);
    }
    if (tp.preset?.unit4Mode) {
      setUnit4Mode(tp.preset.unit4Mode);
    }
    if (tp.preset?.unit4CurveKey) {
      setUnit4CurveKey(tp.preset.unit4CurveKey);
    }
    if (tp.preset?.unit4Indicator) {
      setUnit4Indicator(tp.preset.unit4Indicator);
    }
    if (tp.preset?.unit5Decay) {
      setUnit5Decay(tp.preset.unit5Decay);
    }
  };

  const handleSelectTp = (tp: TpCardSpec, syncSimulator = true) => {
    setSelectedTpId(tp.id);
    if (syncSimulator) {
      applyTpPreset(tp);
    }
  };

  const handleSelectUnit = (nextUnitId: UnitId) => {
    const nextLvl = UNITS_MAP[nextUnitId].levelCode;
    const streamForLvl = availableStreams.some((s) => s.id === selectedStream)
      ? selectedStream
      : getDefaultStreamForLevel(nextLvl);
    const tps = getTpCardsForLevelAndStream(nextLvl, streamForLvl);
    const matchedTp =
      tps.find((t) => t.mappedUnitId === nextUnitId && t.simulationMatch === 'exact') ??
      tps.find((t) => t.mappedUnitId === nextUnitId) ??
      tps[0];

    setActiveUnitId(nextUnitId);
    setParams(getMergedDefaultParams(nextUnitId));
    setSimTime(0);
    setIsPlaying(false);
    setGuidedStepIndex(0);
    setTitrationWorkflow(INITIAL_TITRATION_WORKFLOW);
    setLoupeEnabled(false);
    if (matchedTp) {
      setSelectedTpId(matchedTp.id);
    }
  };

  const handleSelectLevel = (nextLevel: LevelCode) => {
    const nextStream = getDefaultStreamForLevel(nextLevel);
    setSelectedStream(nextStream);
    const firstUnit = LEVEL_UNITS.find((l) => l.code === nextLevel)?.unitIds[0];
    const tps = getTpCardsForLevelAndStream(nextLevel, nextStream);
    const matchedTp = firstUnit
      ? (tps.find((t) => t.mappedUnitId === firstUnit && t.simulationMatch === 'exact') ??
         tps.find((t) => t.mappedUnitId === firstUnit) ??
         tps[0])
      : tps[0];

    if (firstUnit) {
      setActiveUnitId(firstUnit);
      setParams(getMergedDefaultParams(firstUnit));
      setSimTime(0);
      setIsPlaying(false);
      setGuidedStepIndex(0);
      setTitrationWorkflow(INITIAL_TITRATION_WORKFLOW);
      setLoupeEnabled(false);
    }
    if (matchedTp) {
      setSelectedTpId(matchedTp.id);
    }
  };

  const handleSelectStream = (nextStream: StreamId) => {
    setSelectedStream(nextStream);
    const filtered = getTpCardsForLevelAndStream(unit.levelCode, nextStream);
    const stillValid = filtered.find((t) => t.id === selectedTpId);
    if (!stillValid && filtered[0]) {
      setSelectedTpId(filtered[0].id);
      applyTpPreset(filtered[0]);
    }
  };

  const handleUnit1MethodChange = (nextMethod: Unit1Method) => {
    setUnit1Method(nextMethod);
    setUnit1CurveKey(
      nextMethod === 'conductimetry'
        ? 'sigma'
        : nextMethod === 'pressure'
          ? 'P'
          : nextMethod === 'gas_volume'
            ? 'Vgaz'
            : 'x',
    );
    setSimTime(0);
    setIsPlaying(false);
    setTitrationWorkflow(INITIAL_TITRATION_WORKFLOW);
    setLoupeEnabled(false);
  };

  const handleUnit2SubSimChange = (nextSub: Unit2SubSim) => {
    setUnit2SubSim(nextSub);
    setUnit2CurveKey(getDefaultCurveForUnit2SubSim(nextSub));
    setSimTime(0);
    setIsPlaying(false);
  };

  const handleModeChange = (nextMode: LabMode) => {
    setLabMode(nextMode);
    if (nextMode === 'demo') {
      if (isUnit1 && unit1Method === 'titration') {
        setSimTime(0);
        setTitrationWorkflow(INITIAL_TITRATION_WORKFLOW);
      }
      setIsPlaying(true);
      setSpeed(isUnit1 ? 2 : 5);
    } else if (nextMode === 'guided') {
      setGuidedStepIndex(0);
      setIsPlaying(false);
    }
  };

  const handleParamChange = (key: string, value: number) => {
    if (key === 'u2_bodyType') {
      const bKey = (Math.min(2, Math.max(0, Math.round(value))) as Unit2BodyType);
      const preset = UNIT2_BODY_PRESETS[bKey];
      setParams((prev) => ({ ...prev, ...preset.params }));
      setSimTime(0);
      setIsPlaying(false);
      return;
    }
    if (key === 'u2_dragMode') {
      setParams((prev) => ({
        ...prev,
        u2_dragMode: value,
        ...(Math.round(value) === 0 ? { u2_archimedes: 0 } : {}),
      }));
      return;
    }
    setParams((prev) => ({ ...prev, [key]: value }));
    if (activeUnitId === '1as-u2-refraction' && key === 'i1Deg') {
      setSimTime(0);
      setIsPlaying(false);
    }
  };

  const handleReset = () => {
    setSimTime(0);
    setIsPlaying(false);
    if (isUnit1) {
      setTitrationWorkflow(INITIAL_TITRATION_WORKFLOW);
    }
  };

  const isUnit1ClockUnlocked =
    !isUnit1 ||
    labMode === 'demo' ||
    (unit1Method === 'titration'
      ? titrationWorkflow.reactantsMixed
      : unit1Method === 'conductimetry'
        ? Boolean(titrationWorkflow.conductReactionStarted)
        : unit1Method === 'pressure'
          ? Boolean(titrationWorkflow.pressureSealedAndStarted)
          : Boolean(titrationWorkflow.gasSealedAndStarted));

  const nextUnit1SampleIdx = useMemo(() => {
    if (!isUnit1) return undefined;
    const titratedSet = new Set(
      titrationWorkflow.recordedPoints.map((pt) => pt.sampleIndex),
    );
    return Array.from({ length: UNIT1_SAMPLE_COUNT }, (_, i) => i).find(
      (i) => !titratedSet.has(i),
    );
  }, [isUnit1, titrationWorkflow.recordedPoints]);

  const handleStep = () => {
    setIsPlaying(false);
    if (!isUnit1ClockUnlocked) return;
    setSimTime((prev) => Math.min(activeMaxTime, prev + activeMaxTime * 0.08));
  };

  // Interactive Unit 1 Protocol Actions (10-Sample Titration + Conductimetry + Pressure + Gas Volume)
  const unit1Actions = unit1Snapshot
    ? {
        onZeroBurette: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            buretteFilledAndZeroed: true,
            buretteZeroingAnim: true,
            buretteZeroStartEpochMs: Date.now(),
            buretteVolumeAddedMl: 0,
            continuousDrip: false,
          }));
        },
        onTitrationAddR1: () => {
          let shouldStartMixing = false;
          setTitrationWorkflow((prev) => {
            const nextR1 = true;
            const bothReady = nextR1 && Boolean(prev.titrationR2Added);
            shouldStartMixing = bothReady && !prev.reactantsMixed;
            if (shouldStartMixing) {
              return {
                ...prev,
                titrationR1Added: true,
                titrationR2Added: true,
                buretteFilledAndZeroed: true,
                buretteZeroingAnim: false,
                reactantsMixed: true,
                preMixReacting: true,
                preMixStartEpochMs: Date.now(),
                pouringIntoCupsAnim: false,
                pipetteDistributing: false,
                pipetteDistributedCount: 0,
              };
            }
            return { ...prev, titrationR1Added: true };
          });
          if (shouldStartMixing) {
            setSimTime(0);
            setIsPlaying(true);
          }
        },
        onTitrationAddR2: () => {
          let shouldStartMixing = false;
          setTitrationWorkflow((prev) => {
            const nextR2 = true;
            const bothReady = Boolean(prev.titrationR1Added) && nextR2;
            shouldStartMixing = bothReady && !prev.reactantsMixed;
            if (shouldStartMixing) {
              return {
                ...prev,
                titrationR1Added: true,
                titrationR2Added: true,
                buretteFilledAndZeroed: true,
                buretteZeroingAnim: false,
                reactantsMixed: true,
                preMixReacting: true,
                preMixStartEpochMs: Date.now(),
                pouringIntoCupsAnim: false,
                pipetteDistributing: false,
                pipetteDistributedCount: 0,
              };
            }
            return { ...prev, titrationR2Added: true };
          });
          if (shouldStartMixing) {
            setSimTime(0);
            setIsPlaying(true);
          }
        },
        onMixAndStart: () => {
          if (pourTimerRef.current !== null) {
            window.clearTimeout(pourTimerRef.current);
          }
          setSimTime(0);
          setTitrationWorkflow((prev) => ({
            ...prev,
            titrationR1Added: true,
            titrationR2Added: true,
            buretteFilledAndZeroed: true,
            buretteZeroingAnim: false,
            reactantsMixed: true,
            preMixReacting: true,
            preMixStartEpochMs: Date.now(),
            pouringIntoCupsAnim: false,
            pipetteDistributing: false,
            pipetteDistributedCount: 0,
          }));
          setIsPlaying(true);
        },
        onSkipDistribution: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            preMixReacting: false,
            pipetteDistributing: false,
            pouringIntoCupsAnim: false,
            pipetteDistributedCount: UNIT1_SAMPLE_COUNT,
          }));
          setIsPlaying(true);
        },
        onSampleToIceBath: (requestedIdx?: number) => {
          if (
            !titrationWorkflow.reactantsMixed ||
            titrationWorkflow.preMixReacting ||
            titrationWorkflow.pipetteDistributing ||
            (titrationWorkflow.pipetteDistributedCount ?? 0) < UNIT1_SAMPLE_COUNT ||
            titrationWorkflow.sampleToIceAnim ||
            titrationWorkflow.isCoolingInIceBath ||
            titrationWorkflow.transferToFlaskAnim ||
            titrationWorkflow.sampleInIceBath ||
            titrationWorkflow.sampleInFlask
          ) {
            return;
          }
          const titratedSet = new Set(
            titrationWorkflow.recordedPoints.map((pt) => pt.sampleIndex),
          );
          let chosenIdx: number | undefined;
          if (typeof requestedIdx === 'number') {
            if (
              requestedIdx >= 0 &&
              requestedIdx < UNIT1_SAMPLE_COUNT &&
              !titratedSet.has(requestedIdx)
            ) {
              chosenIdx = requestedIdx;
            }
          } else {
            chosenIdx = Array.from(
              { length: UNIT1_SAMPLE_COUNT },
              (_, i) => i,
            ).find((i) => !titratedSet.has(i));
          }
          if (chosenIdx === undefined) return;

          setIsPlaying(false);
          setTitrationWorkflow((prev) => ({
            ...prev,
            activeSampleIndex: chosenIdx!,
            sampleToIceAnim: true,
            sampleToIceStartEpochMs: Date.now(),
            sampleInIceBath: false,
            isCoolingInIceBath: false,
            iceBathTempC: 25.0,
            sampleInFlask: false,
            sampleTimeMin: simTime,
            buretteVolumeAddedMl: 0,
            starchAdded: false,
            continuousDrip: false,
          }));
        },
        onTransferToFlask: () => {
          if (
            !titrationWorkflow.sampleInIceBath ||
            titrationWorkflow.isCoolingInIceBath ||
            titrationWorkflow.transferToFlaskAnim ||
            titrationWorkflow.sampleInFlask
          ) {
            return;
          }
          setTitrationWorkflow((prev) => ({
            ...prev,
            sampleInFlask: true,
            quenchBypassed: false,
            unquenchedElapsedMin: 0,
            transferToFlaskAnim: true,
            transferToFlaskStartEpochMs: Date.now(),
            buretteVolumeAddedMl: 0,
            starchAdded: false,
            continuousDrip: false,
          }));
        },
        onBypassQuenchAndTransfer: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            isCoolingInIceBath: false,
            sampleInIceBath: true,
            sampleInFlask: true,
            quenchBypassed: true,
            unquenchedElapsedMin: 0,
            transferToFlaskAnim: true,
            transferToFlaskStartEpochMs: Date.now(),
            buretteVolumeAddedMl: 0,
            starchAdded: false,
            continuousDrip: false,
          }));
        },
        onRetryCurrentSample: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            buretteVolumeAddedMl: 0,
            continuousDrip: false,
            singleDropPulse: false,
            starchAdded: false,
          }));
        },
        onToggleStopperLoose: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            gasStopperLoose: !prev.gasStopperLoose,
          }));
        },
        onToggleContinuousDrip: () => {
          if (titrationWorkflow.starchAddingAnim) return;
          const turningOn = !titrationWorkflow.continuousDrip;
          setTitrationWorkflow((prev) => ({
            ...prev,
            continuousDrip: !prev.continuousDrip,
          }));
          if (turningOn) {
            setLoupeEnabled(true);
          }
        },
        onAddDrop: (deltaMl: number) => {
          if (titrationWorkflow.starchAddingAnim) return;
          labAudio.playDropClick(deltaMl <= 0.06 ? 1.18 : 0.92);
          if (singleDropTimerRef.current !== null) {
            window.clearTimeout(singleDropTimerRef.current);
          }
          setLoupeEnabled(true);
          const trueVeMl = demoStateRef.current.trueVeMl;
          const nearEqMl = trueVeMl > 0.25 ? +(trueVeMl * 0.82).toFixed(2) : 0;
          setTitrationWorkflow((prev) => {
            const rawNext = Math.min(50, +(prev.buretteVolumeAddedMl + deltaMl).toFixed(2));
            const shouldPauseForStarch =
              !prev.starchAdded &&
              nearEqMl > 0.15 &&
              prev.buretteVolumeAddedMl < nearEqMl &&
              rawNext >= nearEqMl;
            return {
              ...prev,
              continuousDrip: false,
              singleDropPulse: !shouldPauseForStarch,
              buretteVolumeAddedMl: shouldPauseForStarch ? nearEqMl : rawNext,
            };
          });
          singleDropTimerRef.current = window.setTimeout(() => {
            setTitrationWorkflow((prev) => ({
              ...prev,
              singleDropPulse: false,
            }));
          }, SINGLE_DROP_SEC * 1000);
        },
        onAddStarch: () => {
          setLoupeEnabled(true);
          labAudio.playDropClick(0.82);
          setTitrationWorkflow((prev) => ({
            ...prev,
            continuousDrip: false,
            starchAdded: true,
            starchAddingAnim: true,
            starchAnimStartEpochMs: Date.now(),
          }));
        },
        onRecordEquivalence: () => {
          const veRec = titrationWorkflow.buretteVolumeAddedMl;
          const { nI2SampleMmol, xMmol, i2ConcMmolL } =
            computeTitrationMetricsFromVe(veRec);
          labAudio.playStopwatchBeep();

          setTitrationWorkflow((prev) => {
            const idx = prev.activeSampleIndex ?? prev.recordedPoints.length;
            const filtered = prev.recordedPoints.filter(
              (pt) => pt.sampleIndex !== idx,
            );
            return {
              ...prev,
              activeSampleIndex: null,
              sampleInIceBath: false,
              sampleInFlask: false,
              quenchBypassed: false,
              unquenchedElapsedMin: 0,
              buretteVolumeAddedMl: 0,
              continuousDrip: false,
              singleDropPulse: false,
              starchAdded: false,
              discardColorHex: demoStateRef.current.flaskHex,
              discardToSinkAnim: true,
              discardToSinkStartEpochMs: Date.now(),
              recordedPoints: [
                ...filtered,
                {
                  sampleIndex: idx,
                  timeMin: prev.sampleTimeMin,
                  veRecordedMl: veRec,
                  veTrueMl: unit1Snapshot.currentSampleTrueVeMl,
                  nI2SampleMmol,
                  i2ConcMmolL,
                  xMmol,
                },
              ].sort((a, b) => a.timeMin - b.timeMin),
            };
          });
          setLoupeEnabled(false);
          if (simTime < 30) {
            setIsPlaying(true);
          }
        },
        onInstantResults: () => {
          const all10 = buildAll10RecordedPoints(params);
          setIsPlaying(false);
          setSimTime(30);
          setTitrationWorkflow({
            ...INITIAL_TITRATION_WORKFLOW,
            buretteFilledAndZeroed: true,
            reactantsMixed: true,
            recordedPoints: all10,
          });
          setResultsTab('measurements');
          setDrawerOpen(true);
        },
        onConductRinseProbe: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            conductProbeRinsed: true,
          }));
        },
        onConductAddSolvent: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            conductSolventAdded: true,
          }));
        },
        onConductImmerseProbe: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            conductProbeRinsed: true,
            conductSolventAdded: true,
            conductProbeImmersed: true,
          }));
        },
        onConductStartReaction: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            conductSolventAdded: true,
            conductProbeRinsed: true,
            conductProbeImmersed: true,
            conductReactionStarted: true,
          }));
          setIsPlaying(true);
        },
        onPressureAddAcid: () => {
          setTitrationWorkflow((prev) => {
            const nextAcid = true;
            const bothReady = nextAcid && Boolean(prev.pressureMgAdded);
            return {
              ...prev,
              pressureAcidAdded: true,
              pressureReactantsAdded: prev.pressureReactantsAdded || bothReady,
            };
          });
        },
        onPressureAddMg: () => {
          setTitrationWorkflow((prev) => {
            const nextMg = true;
            const bothReady = Boolean(prev.pressureAcidAdded) && nextMg;
            return {
              ...prev,
              pressureMgAdded: true,
              pressureReactantsAdded: prev.pressureReactantsAdded || bothReady,
            };
          });
        },
        onPressureAddReactants: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            pressureAcidAdded: true,
            pressureMgAdded: true,
            pressureReactantsAdded: true,
          }));
        },
        onPressureSealAndStart: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            pressureAcidAdded: true,
            pressureMgAdded: true,
            pressureReactantsAdded: true,
            pressureSealedAndStarted: true,
          }));
          setIsPlaying(true);
        },
        onGasZeroCylinder: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            gasCylFilledZeroed: true,
          }));
        },
        onGasAddAcid: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            gasAcidAdded: true,
          }));
        },
        onGasAddMg: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            gasMgAdded: true,
          }));
        },
        onGasSealAndStart: () => {
          setTitrationWorkflow((prev) => ({
            ...prev,
            gasCylFilledZeroed: true,
            gasAcidAdded: true,
            gasMgAdded: true,
            gasSealedAndStarted: true,
          }));
          setIsPlaying(true);
        },
      }
    : undefined;

  const unit1Bridge: Unit1PanelBridge | undefined =
    isUnit1 && unit1Snapshot && unit1Actions
      ? {
          method: unit1Method,
          onMethodChange: handleUnit1MethodChange,
          curveKey: unit1CurveKey,
          onCurveChange: setUnit1CurveKey,
          snapshot: unit1Snapshot,
          workflow: titrationWorkflow,
          actions: unit1Actions,
        }
      : undefined;

  const unit2Bridge: Unit2PanelBridge | undefined =
    isUnit2 && unit2Snapshot
      ? {
          subSim: unit2SubSim,
          onSubSimChange: handleUnit2SubSimChange,
          curveKey: unit2CurveKey,
          onCurveChange: setUnit2CurveKey,
          snapshot: unit2Snapshot,
        }
      : undefined;

  const unit3Bridge: Unit3PanelBridge | undefined =
    isUnit3 && unit3Snapshot
      ? {
          circuitType: unit3Circuit,
          onCircuitTypeChange: (nextCircuit) => {
            setUnit3Circuit(nextCircuit);
            setUnit3CurveKey(nextCircuit === 'rl' ? 'i' : 'uMain');
            setSimTime(0);
            setIsPlaying(false);
          },
          switchPos: unit3SwitchPos,
          onSwitchPosChange: (pos) => {
            setUnit3SwitchPos(pos);
            setSimTime(0);
            setIsPlaying(false);
          },
          curveKey: unit3CurveKey,
          onCurveChange: setUnit3CurveKey,
          snapshot: unit3Snapshot,
          wireMask: elecWireMask,
          onChangeWireMask: setElecWireMask,
        }
      : undefined;

  const unit4Bridge: Unit4PanelBridge | undefined =
    isUnit4 && unit4Snapshot
      ? {
          mode: unit4Mode,
          onModeChange: (nextMode) => {
            setUnit4Mode(nextMode);
            setUnit4Indicator(
              nextMode === 'base_by_acid' ? 'methyl_orange' : 'phenolphthalein',
            );
            setSimTime(0);
            setIsPlaying(false);
          },
          indicatorKey: unit4Indicator,
          onIndicatorChange: setUnit4Indicator,
          curveKey: unit4CurveKey,
          onCurveChange: setUnit4CurveKey,
          snapshot: unit4Snapshot,
          phCal,
          onPhCalAction: (step) => {
            if (step === 'cal7') {
              setPhCal((p) => ({ ...p, cal7: true, calStep: 1, immersed: false }));
            } else if (step === 'cal4') {
              setPhCal((p) => ({ ...p, cal7: true, cal4: true, calStep: 2, immersed: false }));
            } else if (step === 'immerse') {
              setPhCal((p) => ({ ...p, calStep: 0, immersed: true }));
            } else {
              setPhCal({ cal7: false, cal4: false, immersed: false, calStep: 0 });
            }
          },
        }
      : undefined;

  const unit5Bridge: Unit5PanelBridge | undefined =
    isUnit5 && unit5Snapshot
      ? {
          decayMode: unit5Decay,
          onDecayModeChange: (nextDecay) => {
            setUnit5Decay(nextDecay);
            setSimTime(0);
            setIsPlaying(false);
          },
          curveKey: unit5CurveKey,
          onCurveChange: setUnit5CurveKey,
          snapshot: unit5Snapshot,
        }
      : undefined;

  const currentGuidedStep =
    unit.guidedSteps[Math.min(guidedStepIndex, unit.guidedSteps.length - 1)];

  const loupeFocusLabel = isUnit1
    ? unit1Method === 'titration'
      ? 'العدسة اللونية للدورق (قانون بير-لامبرت)'
      : unit1Method === 'conductimetry'
        ? 'صفيحتا خلية الناقلية في المحلول'
        : unit1Method === 'gas_volume'
          ? 'إزاحة الماء داخل المخبار المدرّج المنكوس'
          : 'شريط Mg وتصاعد فقاعات H₂'
    : isUnit2
      ? unit2SubSim === 'vertical_fall'
        ? 'تحليل القوى P⃗ و Π⃗ و f⃗ أثناء السقوط في الهواء'
        : unit2SubSim === 'projectile'
          ? 'تحليل شعاع السرعة v إلى vₓ و vᵧ'
          : 'أشعة القوى P و Rₙ و f على العربة'
      : isUnit3
        ? unit3Circuit === 'rc'
          ? 'شاشة راسم الاهتزاز المهبطي وتراكم الشحنات'
          : 'خطوط الحقل المغناطيسي داخل الوشيعة (L, r)'
        : isUnit4
          ? 'مسبار الـ pH-متر وتغير لون الكاشف الملون'
          : isUnit5
            ? 'النواة المشعة وانبعاث جسيمات الإشعاع النووي'
            : unit.loupeFocusLabel;

  const cameraResetKey = isUnit1
    ? `u1-${unit1Method}`
    : isUnit2
      ? `u2-${unit2SubSim}`
      : isUnit3
        ? `u3-${unit3Circuit}-${unit3ExpMode}`
        : isUnit4
          ? `u4-${unit4Mode}`
          : isUnit5
            ? `u5-${unit5Decay}`
            : activeUnitId;

  const loupeColorName =
    isUnit1 && unit1Method === 'titration' && unit1Snapshot
      ? unit1Snapshot.flaskColor.arabicName
      : isUnit4 && unit4Snapshot
        ? unit4Snapshot.indicatorColor.arabicName
        : undefined;
  const loupeColorHex =
    isUnit1 && unit1Method === 'titration' && unit1Snapshot
      ? unit1Snapshot.flaskColor.cssHex
      : isUnit4 && unit4Snapshot
        ? unit4Snapshot.indicatorColor.cssHex
        : undefined;
  const loupeVolumeMl =
    isUnit1 && unit1Method === 'titration'
      ? titrationWorkflow.buretteVolumeAddedMl
      : isUnit4 && unit4Snapshot
        ? (unit4Snapshot.visualState.vAddedMl ?? 0)
        : undefined;

  const activeTitrationStep = useMemo(() => {
    if (!isUnit1 || unit1Method !== 'titration') return null;
    if (titrationWorkflow.buretteZeroingAnim) return 'zeroing';
    if (!titrationWorkflow.buretteFilledAndZeroed) return 'zero';
    if (!titrationWorkflow.reactantsMixed) return 'mix';
    if (titrationWorkflow.preMixReacting) return 'pre_mixing';
    if (titrationWorkflow.pipetteDistributing) return 'distributing';
    if (titrationWorkflow.sampleToIceAnim) return 'moving_to_ice';
    if (titrationWorkflow.sampleInIceBath && !titrationWorkflow.sampleInFlask) {
      return titrationWorkflow.isCoolingInIceBath ? 'cooling' : 'transfer';
    }
    if (titrationWorkflow.transferToFlaskAnim) return 'pouring_to_flask';
    if (titrationWorkflow.discardToSinkAnim) return 'discarding_to_sink';
    if (titrationWorkflow.sampleInFlask) {
      if (titrationWorkflow.starchAddingAnim) return 'adding_starch';
      const ve = unit1Snapshot?.currentSampleTrueVeMl ?? 0;
      const vb = titrationWorkflow.buretteVolumeAddedMl;
      const reachedEq = ve <= 0.05 || vb >= ve - 0.05;
      if (reachedEq) return 'record';
      if (
        !titrationWorkflow.starchAdded &&
        ((ve > 0.25 && vb >= ve * 0.78) ||
          (vb > 0.05 && Boolean(unit1Snapshot?.flaskColor.starchRecommended)))
      ) {
        return 'starch';
      }
      return 'drip';
    }
    return 'ice';
  }, [isUnit1, unit1Method, titrationWorkflow, unit1Snapshot]);

  const handleEnterFromCorridor = (payload: CorridorEnterPayload) => {
    handleSelectUnit(payload.unitId);
    const ch = payload.choice;
    if (ch?.unit1Method) {
      handleUnit1MethodChange(ch.unit1Method);
    }
    if (ch?.unit2Sub) {
      setUnit2SubSim(ch.unit2Sub);
      setUnit2CurveKey(getDefaultCurveForUnit2SubSim(ch.unit2Sub));
    }
    if (ch?.unit3Circuit) {
      setUnit3Circuit(ch.unit3Circuit);
      setUnit3CurveKey(ch.unit3Circuit === 'rl' ? 'i' : 'uMain');
    }
    if (ch?.unit3ExpId) {
      setUnit3ExpMode(ch.unit3ExpId);
    }
    if (ch?.unit4Mode) {
      setUnit4Mode(ch.unit4Mode);
      setUnit4Indicator(
        ch.unit4Mode === 'base_by_acid' ? 'methyl_orange' : 'phenolphthalein',
      );
    }
    if (ch?.unit5Decay) {
      setUnit5Decay(ch.unit5Decay);
    }
    setViewMode('lab');
  };

  if (viewMode === 'corridor') {
    return (
      <ErrorBoundary fallbackTitle="تعذر تشغيل رواق المخابر ثلاثي الأبعاد">
        <LabCorridor3D
          activeUnitId={activeUnitId}
          onEnterRoom={(room) => {
            handleSelectUnit(room.unitId);
            setActiveRoom(room);
            setViewMode('room');
          }}
          onCloseToLab={() => setViewMode('lab')}
        />
      </ErrorBoundary>
    );
  }

  if (viewMode === 'room') {
    return (
      <ErrorBoundary fallbackTitle="تعذر تشغيل قاعة المخبر ثلاثية الأبعاد">
        <LabRoom3D
          room={activeRoom}
          roomParams={params}
          onChangeRoomParam={(k, v) => setParams((prev) => ({ ...prev, [k]: v }))}
          recordedTitrationPoints={titrationWorkflow.recordedPoints}
          activeUnit1Method={unit1Method}
          onSelectBench={(choice) =>
            handleEnterFromCorridor({
              unitId: activeRoom.unitId,
              choice,
            })
          }
          onBackToCorridor={() => setViewMode('corridor')}
        />
      </ErrorBoundary>
    );
  }

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col bg-[#f8fafc] text-[#0f172a]"
      data-view="lab"
      data-unit={activeUnitId}
      data-mode={labMode}
    >
      {/* Slim 48px Pure White Top Header */}
      <header className="h-12 shrink-0 z-30 bg-white border-b-[1.5px] border-[#64748b] px-3 sm:px-4 flex items-center justify-between gap-2">
        {/* Title + Level, Stream, Experiment & TP Dropdowns */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            data-testid="back-to-corridor-btn"
            onClick={() => {
              setIsPlaying(false);
              setViewMode('corridor');
            }}
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-bold rounded-lg bg-slate-900 hover:bg-slate-800 text-sky-300 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span>الرواق 3D</span>
          </button>

          <button
            type="button"
            data-testid="back-to-room-btn"
            onClick={() => {
              setIsPlaying(false);
              const matchedRoom =
                ROOM_DOORS.find((d) => d.unitId === activeUnitId) ?? activeRoom;
              setActiveRoom(matchedRoom);
              setViewMode('room');
            }}
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-bold rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-400 transition-colors whitespace-nowrap shrink-0"
          >
            <FlaskConical className="w-3.5 h-3.5 shrink-0 text-sky-600" />
            <span>طاولات المخبر</span>
          </button>

          <div className="hidden lg:flex items-center gap-1.5 shrink-0">
            <img
              src="/icon-192.png"
              alt="شعار زاد الأستاذ"
              className="w-6 h-6 rounded-md object-contain shrink-0"
            />
            <h1 className="text-sm font-extrabold tracking-tight text-[#0f172a] whitespace-nowrap">
              المختبر الافتراضي
            </h1>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 min-w-0">
            <select
              aria-label="اختيار المستوى الدراسي"
              data-testid="level-select"
              value={unit.levelCode}
              onChange={(e) => handleSelectLevel(e.target.value as LevelCode)}
              className="h-8 px-2 text-xs font-semibold text-[#0f172a] bg-white hover:bg-[#e2e8f0] border-[1.5px] border-[#64748b] rounded-lg focus:outline-none focus:border-[#0284c7] cursor-pointer"
            >
              {LEVEL_UNITS.map((lvl) => (
                <option key={lvl.code} value={lvl.code}>
                  {lvl.code}
                </option>
              ))}
            </select>

            <select
              aria-label="اختيار الشعبة الدراسية"
              data-testid="stream-select"
              value={selectedStream}
              onChange={(e) => handleSelectStream(e.target.value as StreamId)}
              className="hidden md:block h-8 max-w-[145px] px-2 text-xs font-semibold text-[#0f172a] bg-white hover:bg-[#e2e8f0] border-[1.5px] border-[#64748b] rounded-lg focus:outline-none focus:border-[#0284c7] truncate cursor-pointer"
            >
              {availableStreams.map((stream) => (
                <option key={stream.id} value={stream.id}>
                  {stream.shortLabel}
                </option>
              ))}
            </select>

            <select
              aria-label="اختيار التجربة المخبرية"
              data-testid="unit-select"
              value={activeUnitId}
              onChange={(e) => handleSelectUnit(e.target.value as UnitId)}
              className="h-8 max-w-[165px] lg:max-w-[205px] px-2 text-xs font-semibold text-[#0f172a] bg-white hover:bg-[#e2e8f0] border-[1.5px] border-[#64748b] rounded-lg focus:outline-none focus:border-[#0284c7] truncate cursor-pointer"
            >
              {currentLevelUnits.map((uid) => (
                <option key={uid} value={uid}>
                  {UNITS_MAP[uid].title}
                </option>
              ))}
            </select>

            <select
              aria-label="اختيار بطاقة العمل المخبري TP"
              data-testid="tp-select"
              value={activeTpCard.id}
              onChange={(e) => {
                const found = availableTpCards.find((t) => t.id === e.target.value);
                if (found) handleSelectTp(found, true);
              }}
              className="hidden xl:block h-8 max-w-[215px] px-2 text-xs font-semibold text-sky-900 bg-sky-50 hover:bg-sky-100 border-[1.5px] border-sky-500 rounded-lg focus:outline-none focus:border-[#0284c7] truncate cursor-pointer"
            >
              {availableTpCards.map((tp) => (
                <option key={tp.id} value={tp.id}>
                  {`TP #${tp.tpNumber} — ${tp.shortTitle}`}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Compact Right Controls: TP Guide · Labels · Guided Mode · Demo · Results */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="toggle-tp-drawer-btn"
            onClick={() => {
              setTpDrawerOpen((v) => {
                const next = !v;
                if (next) setDrawerOpen(false);
                return next;
              });
            }}
            aria-expanded={tpDrawerOpen}
            className={`inline-flex items-center gap-1 h-8 px-2.5 text-xs rounded-lg border-[1.5px] transition-colors whitespace-nowrap ${
              tpDrawerOpen
                ? 'bg-[#0369a1] text-white border-[#0369a1] font-bold shadow-sm'
                : 'bg-sky-50 text-sky-900 border-sky-600 hover:bg-sky-100 font-bold'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            <span>دليل العمل المخبري (TP)</span>
          </button>

          <button
            type="button"
            data-testid="toggle-labels-btn"
            onClick={() => setShowLabels((v) => !v)}
            aria-pressed={showLabels}
            className={`inline-flex items-center gap-1 h-8 px-2.5 text-xs rounded-lg border-[1.5px] transition-colors whitespace-nowrap ${
              showLabels
                ? 'bg-[#0284c7] text-white border-[#0284c7] font-bold shadow-sm'
                : 'bg-white text-[#0f172a] border-[#64748b] hover:bg-[#e2e8f0] font-semibold'
            }`}
          >
            <Tag
              className={`w-3.5 h-3.5 shrink-0 ${
                showLabels ? 'text-white' : 'text-[#0284c7]'
              }`}
            />
            <span className="hidden md:inline">
              {showLabels ? 'إخفاء التسميات' : 'إظهار التسميات'}
            </span>
          </button>

          <button
            type="button"
            data-testid="toggle-sound-btn"
            onClick={() => {
              const next = !soundEnabled;
              labAudio.setEnabled(next);
              setSoundEnabled(next);
              if (next) labAudio.playBalanceBeep(true);
            }}
            aria-pressed={soundEnabled}
            title={soundEnabled ? 'كتم المؤثرات الصوتية' : 'تشغيل المؤثرات الصوتية'}
            className={`inline-flex items-center gap-1 h-8 px-2 text-xs rounded-lg border-[1.5px] transition-colors whitespace-nowrap ${
              soundEnabled
                ? 'bg-[#0284c7] text-white border-[#0284c7] font-bold shadow-sm'
                : 'bg-white text-[#0f172a] border-[#64748b] hover:bg-[#e2e8f0] font-semibold'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 shrink-0 text-white" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 shrink-0 text-slate-600" />
            )}
            <span className="hidden xl:inline">{soundEnabled ? 'الصوت' : 'كتم'}</span>
          </button>

          <button
            type="button"
            data-testid="toggle-guided-btn"
            onClick={() =>
              handleModeChange(labMode === 'guided' ? 'pro' : 'guided')
            }
            aria-pressed={labMode === 'guided'}
            className={`hidden md:inline-flex items-center gap-1 h-8 px-2.5 text-xs rounded-lg border-[1.5px] transition-colors whitespace-nowrap ${
              labMode === 'guided'
                ? 'bg-[#0284c7] text-white border-[#0284c7] font-bold shadow-sm'
                : 'bg-white text-[#0f172a] border-[#64748b] hover:bg-[#e2e8f0] font-semibold'
            }`}
          >
            <BookOpen
              className={`w-3.5 h-3.5 shrink-0 ${
                labMode === 'guided' ? 'text-white' : 'text-[#0284c7]'
              }`}
            />
            <span>الوضع التعليمي</span>
          </button>

          <button
            type="button"
            data-testid="toggle-demo-btn"
            onClick={() =>
              handleModeChange(labMode === 'demo' ? 'pro' : 'demo')
            }
            aria-pressed={labMode === 'demo'}
            className={`hidden lg:inline-flex items-center gap-1 h-8 px-2.5 text-xs rounded-lg border-[1.5px] transition-colors whitespace-nowrap ${
              labMode === 'demo'
                ? 'bg-[#0284c7] text-white border-[#0284c7] font-bold shadow-sm'
                : 'bg-white text-[#0f172a] border-[#64748b] hover:bg-[#e2e8f0] font-semibold'
            }`}
          >
            <Sparkles
              className={`w-3.5 h-3.5 shrink-0 ${
                labMode === 'demo' ? 'text-white' : 'text-[#0284c7]'
              }`}
            />
            <span>العرض التلقائي</span>
          </button>

          <button
            type="button"
            data-testid="toggle-drawer-btn"
            onClick={() => {
              setDrawerOpen((v) => {
                const next = !v;
                if (next) setTpDrawerOpen(false);
                return next;
              });
            }}
            aria-expanded={drawerOpen}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-bold bg-[#059669] hover:bg-[#047857] text-white border-[1.5px] border-[#059669] rounded-lg shadow-sm transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>النتائج والمنحنيات</span>
          </button>
        </div>
      </header>

      {/* Fullscreen 3D Laboratory Stage */}
      <main className="relative flex-1 min-h-0 bg-[#1e293b]">
        <ErrorBoundary fallbackTitle="تعذر تشغيل مشهد المختبر ثلاثي الأبعاد">
          <LabViewport3D
            unitId={activeUnitId}
            visualState={snapshot.visualState}
            isPlaying={
              isPlaying ||
              (isUnit1 &&
                unit1Method === 'titration' &&
                (titrationWorkflow.continuousDrip ||
                  titrationWorkflow.buretteZeroingAnim ||
                  Boolean(titrationWorkflow.pipetteDistributing) ||
                  Boolean(titrationWorkflow.sampleToIceAnim) ||
                  Boolean(titrationWorkflow.isCoolingInIceBath) ||
                  Boolean(titrationWorkflow.transferToFlaskAnim) ||
                  Boolean(titrationWorkflow.starchAddingAnim) ||
                  Boolean(titrationWorkflow.pouringIntoCupsAnim) ||
                  Boolean(titrationWorkflow.discardToSinkAnim) ||
                  Boolean(titrationWorkflow.singleDropPulse)))
            }
            loupeEnabled={loupeEnabled}
            loupeFocusLabel={loupeFocusLabel}
            loupeColorName={loupeColorName}
            loupeColorHex={loupeColorHex}
            loupeVolumeMl={loupeVolumeMl}
            onToggleLoupe={() => setLoupeEnabled((v) => !v)}
            onSelectSampleCup={unit1Actions?.onSampleToIceBath}
            onSceneDragAction={(action, index) => {
              if (action === 'setLaserAngle' && typeof index === 'number') {
                setParams((prev) => ({ ...prev, i1Deg: index }));
                return;
              }
              if (action === 'setSpringCompression' && typeof index === 'number') {
                setParams((prev) => ({ ...prev, x0: index }));
                setSimTime(0);
                setIsPlaying(false);
                return;
              }
              if (action === 'wireCircuitLink' && typeof index === 'number') {
                setElecWireMask((m) => m | (1 << index));
                return;
              }
              if (action === 'toggleSwitchPos') {
                setUnit3SwitchPos((p) => (p === 1 ? 2 : p === 2 ? 0 : 1));
                setSimTime(0);
                return;
              }
              if (action === 'calProbePh7') {
                setPhCal((p) => ({ ...p, cal7: true, calStep: 1, immersed: false }));
                return;
              }
              if (action === 'calProbePh4') {
                setPhCal((p) => ({ ...p, cal7: true, cal4: true, calStep: 2, immersed: false }));
                return;
              }
              if (action === 'immersePhProbe') {
                setPhCal((p) => ({ ...p, calStep: 0, immersed: true }));
                return;
              }
              if (action === 'applyPhIndicator' && typeof index === 'number') {
                const map: Unit4IndicatorKey[] = ['bbt', 'phenolphthalein', 'methyl_orange'];
                if (map[index]) setUnit4Indicator(map[index]);
                return;
              }
              if (action === 'togglePhDrip') {
                setIsPlaying((v) => !v);
                return;
              }

              if (!unit1Actions) return;
              if (action === 'mixTitrationR1') unit1Actions.onTitrationAddR1?.();
              else if (action === 'mixTitrationR2') unit1Actions.onTitrationAddR2?.();
              else if (action === 'sampleToIce') unit1Actions.onSampleToIceBath(index);
              else if (action === 'iceToFlask') unit1Actions.onTransferToFlask();
              else if (action === 'addStarch') unit1Actions.onAddStarch();
              else if (action === 'toggleDrip') {
                if (!titrationWorkflow.buretteFilledAndZeroed) {
                  unit1Actions.onZeroBurette();
                } else if (titrationWorkflow.sampleInFlask) {
                  unit1Actions.onToggleContinuousDrip();
                }
              } else if (action === 'mixConductSolvent') {
                unit1Actions.onConductAddSolvent?.();
              } else if (action === 'mixConductReactant') {
                unit1Actions.onConductStartReaction();
              } else if (action === 'immerseProbe') {
                unit1Actions.onConductImmerseProbe();
              } else if (action === 'addPressureAcid') {
                unit1Actions.onPressureAddAcid?.();
              } else if (action === 'addPressureMg') {
                unit1Actions.onPressureAddMg?.();
              } else if (action === 'sealPressure') {
                unit1Actions.onPressureSealAndStart();
              } else if (action === 'addGasAcid') {
                unit1Actions.onGasAddAcid?.();
              } else if (action === 'addGasMg') {
                unit1Actions.onGasAddMg?.();
              } else if (action === 'sealGas') {
                unit1Actions.onGasSealAndStart();
              }
            }}
            showLabels={showLabels}
            cameraResetKey={cameraResetKey}
          />
        </ErrorBoundary>

        {/* Thin Single-Line Top Guidance Strip (Visible ONLY when "الوضع التعليمي" is active) */}
        {labMode === 'guided' && currentGuidedStep && !drawerOpen && (
          <div
            className="pointer-events-auto absolute top-3 left-1/2 -translate-x-1/2 z-20 hidden lg:flex items-center justify-between gap-2 h-9 rounded-full border-[1.5px] border-[#64748b] bg-white/95 px-3 shadow-md max-w-[min(640px,calc(100%-340px))]"
            data-testid="guided-step-banner"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-bold text-[#0284c7] whitespace-nowrap shrink-0">
                {currentGuidedStep.title}
              </span>
              <span className="text-slate-400 shrink-0" aria-hidden="true">
                ·
              </span>
              <p className="text-xs font-semibold text-[#0f172a] truncate">
                {currentGuidedStep.instruction}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0 border-r border-slate-300 pr-2 mr-1">
              <button
                type="button"
                disabled={guidedStepIndex === 0}
                onClick={() => setGuidedStepIndex((i) => Math.max(0, i - 1))}
                aria-label="الخطوة السابقة"
                className="p-0.5 rounded bg-white hover:bg-[#e2e8f0] disabled:opacity-40 text-[#0f172a] border border-slate-300"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
              <span
                dir="ltr"
                className="text-[11px] font-mono tabular-nums font-bold text-[#0f172a] px-0.5"
              >
                {guidedStepIndex + 1}/{unit.guidedSteps.length}
              </span>
              <button
                type="button"
                disabled={guidedStepIndex >= unit.guidedSteps.length - 1}
                onClick={() =>
                  setGuidedStepIndex((i) =>
                    Math.min(unit.guidedSteps.length - 1, i + 1),
                  )
                }
                aria-label="الخطوة التالية"
                className="p-0.5 rounded bg-white hover:bg-[#e2e8f0] disabled:opacity-40 text-[#0f172a] border border-slate-300"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* Slim Context-Aware Bottom Toolbar */}
        <div className="pointer-events-none absolute bottom-2.5 inset-x-0 z-20 flex flex-col items-center px-3">
          <button
            type="button"
            onClick={() => setDockExpanded((v) => !v)}
            aria-expanded={dockExpanded}
            className="pointer-events-auto inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold text-[#0f172a] bg-white hover:bg-[#e2e8f0] border-[1.5px] border-[#64748b] border-b-0 rounded-t-lg shadow-sm transition-colors"
          >
            {dockExpanded ? (
              <>
                <ChevronDown className="w-3 h-3 text-[#0284c7]" />
                <span>إخفاء الشريط</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3 h-3 text-[#0284c7]" />
                <span>أدوات التجربة</span>
              </>
            )}
          </button>

          {dockExpanded && (
            <div
              className="pointer-events-auto w-full max-w-5xl rounded-2xl border-[1.5px] border-[#64748b] bg-white/95 px-3 py-1.5 shadow-xl flex flex-col gap-1.5"
              data-testid="lab-control-dock"
            >
              {/* Unit-Specific Context-Aware Single Action Strip */}
              {isUnit1 && unit1Actions && (
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-200/80">
                  <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    {(
                      [
                        { id: 'titration', label: 'المعايرة اللونية' },
                        { id: 'conductimetry', label: 'الناقلية' },
                        { id: 'pressure', label: 'الضغط' },
                        { id: 'gas_volume', label: 'حجم الغاز' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        data-testid={`dock-method-${m.id}`}
                        onClick={() => handleUnit1MethodChange(m.id)}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                          unit1Method === m.id
                            ? 'bg-sky-600 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {unit1Method === 'titration' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeTitrationStep === 'zeroing' && (
                        <span
                          data-testid="burette-zeroing-status"
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg bg-sky-50 text-sky-900 border border-sky-300 whitespace-nowrap"
                        >
                          <Beaker className="w-3.5 h-3.5 text-sky-600" />
                          <span>جاري ملء وتصفير السحاحة...</span>
                        </span>
                      )}

                      {activeTitrationStep === 'zero' && (
                        <button
                          type="button"
                          data-testid="step-btn-zero"
                          data-step-active="true"
                          onClick={unit1Actions.onZeroBurette}
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          <Beaker className="w-3.5 h-3.5" />
                          <span>1. ملء السحاحة (V₀ = 0)</span>
                        </button>
                      )}

                      {activeTitrationStep === 'mix' && (
                        <button
                          type="button"
                          data-testid="step-btn-mix"
                          data-step-active="true"
                          onClick={unit1Actions.onMixAndStart}
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          <FlaskConical className="w-3.5 h-3.5" />
                          <span>2. تحضير وتقسيم المزيج (t = 0)</span>
                        </button>
                      )}

                      {(activeTitrationStep === 'pre_mixing' || activeTitrationStep === 'distributing') && (
                        <>
                          <span
                            data-testid="pipette-counter"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap"
                          >
                            <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
                            <span>
                              {activeTitrationStep === 'pre_mixing'
                                ? 'تفاعل المزيج وتغيّر لونه إلى الكهرماني قبل التقسيم...'
                                : (titrationWorkflow.pipetteDistributedCount ?? 0) >= UNIT1_SAMPLE_COUNT
                                  ? '✓ تم تقسيم 10 / 10 عينات — ابدأ بسقي ومعايرة العينة 1'
                                  : `تم تقسيم ${titrationWorkflow.pipetteDistributedCount ?? 0} / 10 عينات`}
                            </span>
                          </span>
                          {(titrationWorkflow.pipetteDistributedCount ?? 0) < UNIT1_SAMPLE_COUNT && (
                            <button
                              type="button"
                              data-testid="skip-distribution-btn"
                              onClick={unit1Actions.onSkipDistribution}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-amber-500 hover:bg-amber-400 text-white border border-amber-600 shadow-sm whitespace-nowrap"
                            >
                              <SkipForward className="w-3.5 h-3.5" />
                              <span>تخطي التوزيع</span>
                            </button>
                          )}
                        </>
                      )}

                      {activeTitrationStep === 'moving_to_ice' && (
                        <span
                          data-testid="moving-to-ice-status"
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg bg-sky-50 text-sky-900 border border-sky-300 whitespace-nowrap"
                        >
                          <Snowflake className="w-3.5 h-3.5 text-sky-600" />
                          <span>
                            {`جاري نقل الكأس ${(titrationWorkflow.activeSampleIndex ?? 0) + 1} للحمام الجليدي...`}
                          </span>
                        </span>
                      )}

                      {activeTitrationStep === 'ice' && (
                        nextUnit1SampleIdx !== undefined ? (
                          <button
                            type="button"
                            data-testid="step-btn-ice"
                            data-step-active="true"
                            onClick={() => unit1Actions.onSampleToIceBath()}
                            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                          >
                            <Snowflake className="w-3.5 h-3.5" />
                            <span>
                              {nextUnit1SampleIdx === 0
                                ? '3. ابدأ بسقي ومعايرة العينة 1'
                                : `3. الكأس ${nextUnit1SampleIdx + 1} للحمام الجليدي`}
                            </span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-[#d1fae5] text-[#065f46] border border-[#059669] whitespace-nowrap">
                            ✓ تمّت معايرة العينات العشر
                          </span>
                        )
                      )}

                      {activeTitrationStep === 'cooling' && (
                        <>
                          <span
                            data-testid="ice-cooling-status"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg bg-cyan-50 text-cyan-950 border border-cyan-300 whitespace-nowrap"
                          >
                            <ThermometerSnowflake className="w-3.5 h-3.5 text-cyan-600" />
                            <span>جاري التبريد لتوقيف التفاعل...</span>
                            <span dir="ltr" className="font-mono tabular-nums text-cyan-800">
                              {(titrationWorkflow.iceBathTempC ?? 25).toFixed(1)}°C ·{' '}
                              {(titrationWorkflow.iceCoolingStartEpochMs
                                ? computeIceCoolingState(
                                    (Date.now() - titrationWorkflow.iceCoolingStartEpochMs) /
                                      1000,
                                  ).remainingSec
                                : 2.5
                              ).toFixed(1)}s
                            </span>
                          </span>
                          <button
                            type="button"
                            data-testid="step-btn-transfer"
                            disabled
                            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-lg border-[1.5px] bg-slate-200 text-slate-500 border-slate-300 font-bold opacity-65 cursor-not-allowed whitespace-nowrap"
                          >
                            <FlaskConical className="w-3.5 h-3.5" />
                            <span>4. إفراغ الكأس في الدورق</span>
                          </button>
                        </>
                      )}

                      {activeTitrationStep === 'transfer' && (
                        <button
                          type="button"
                          data-testid="step-btn-transfer"
                          data-step-active="true"
                          onClick={unit1Actions.onTransferToFlask}
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          <FlaskConical className="w-3.5 h-3.5" />
                          <span>4. إفراغ الكأس في الدورق</span>
                        </button>
                      )}

                      {activeTitrationStep === 'pouring_to_flask' && (
                        <span
                          data-testid="pouring-to-flask-status"
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap"
                        >
                          <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
                          <span>جاري إفراغ العينة في الدورق...</span>
                        </span>
                      )}

                      {activeTitrationStep === 'discarding_to_sink' && (
                        <span
                          data-testid="discarding-to-sink-status"
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg bg-sky-50 text-sky-900 border border-sky-300 whitespace-nowrap"
                        >
                          <Droplets className="w-3.5 h-3.5 text-sky-600" />
                          <span>جاري رمي العينة المعايرة في حوض الطاولة...</span>
                        </span>
                      )}

                      {activeTitrationStep === 'drip' && (
                        <>
                          <button
                            type="button"
                            data-testid="step-btn-drip"
                            data-step-active="true"
                            onClick={unit1Actions.onToggleContinuousDrip}
                            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                          >
                            <Droplets className="w-3.5 h-3.5" />
                            <span>
                              {titrationWorkflow.continuousDrip
                                ? 'إيقاف التنقيط'
                                : titrationWorkflow.starchAdded
                                  ? '5. مواصلة التقطير الدقيق'
                                  : '5. تنقيط من السحاحة'}
                            </span>
                          </button>
                          <button
                            type="button"
                            data-testid="step-btn-drop"
                            onClick={() => unit1Actions.onAddDrop(0.05)}
                            className="px-2 py-1 text-xs font-mono tabular-nums font-bold rounded-lg bg-white hover:bg-[#e2e8f0] text-[#0284c7] border-[1.5px] border-[#0284c7] whitespace-nowrap"
                          >
                            +0.05
                          </button>
                        </>
                      )}

                      {activeTitrationStep === 'adding_starch' && (
                        <span
                          data-testid="adding-starch-status"
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg bg-indigo-50 text-indigo-900 border border-indigo-300 whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                          <span>تم إيقاف التقطير — جاري إضافة صمغ النشاء...</span>
                        </span>
                      )}

                      {activeTitrationStep === 'starch' && (
                        <>
                          <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap">
                            قرب التكافؤ: أوقفنا التقطير لإضافة النشاء
                          </span>
                          <button
                            type="button"
                            data-testid="step-btn-starch"
                            data-step-active="true"
                            onClick={unit1Actions.onAddStarch}
                            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>6. إضافة صمغ النشاء</span>
                          </button>
                        </>
                      )}

                      {activeTitrationStep === 'record' && (
                        <button
                          type="button"
                          data-testid="step-btn-record"
                          data-step-active="true"
                          onClick={unit1Actions.onRecordEquivalence}
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#059669] hover:bg-[#047857] text-white border-[#059669] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          <BookmarkCheck className="w-3.5 h-3.5" />
                          <span>7. تسجيل V_E ورمي العينة في الحوض</span>
                        </button>
                      )}

                      <span
                        dir="ltr"
                        className="px-2 py-0.5 text-[11px] font-mono tabular-nums font-bold rounded-md bg-emerald-50 text-emerald-800 border border-emerald-300"
                        title="عدد العينات المعايرة"
                      >
                        {titrationWorkflow.recordedPoints.length}/10
                      </span>

                      <button
                        type="button"
                        data-testid="dock-instant-results-btn"
                        onClick={unit1Actions.onInstantResults}
                        title="النتائج الفورية للعينات العشر"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded-lg bg-white hover:bg-emerald-50 text-[#059669] border-[1.5px] border-[#059669] whitespace-nowrap"
                      >
                        <Zap className="w-3 h-3" />
                        <span>نتائج فورية</span>
                      </button>
                    </div>
                  )}

                  {unit1Method === 'conductimetry' && (
                    <div className="flex items-center gap-1.5">
                      {!titrationWorkflow.conductProbeRinsed ? (
                        <button
                          type="button"
                          data-testid="dock-conduct-rinse"
                          onClick={unit1Actions.onConductRinseProbe}
                          className="px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          1. شطف المسبار بالماء المقطر
                        </button>
                      ) : !titrationWorkflow.conductProbeImmersed ? (
                        <button
                          type="button"
                          data-testid="dock-conduct-immerse"
                          onClick={unit1Actions.onConductImmerseProbe}
                          className="px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          2. غمر خلية الناقلية
                        </button>
                      ) : !titrationWorkflow.conductReactionStarted ? (
                        <button
                          type="button"
                          data-testid="dock-conduct-start"
                          onClick={unit1Actions.onConductStartReaction}
                          className="px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          3. سكب المتفاعل (t = 0)
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 text-xs font-bold rounded-lg bg-[#d1fae5] text-[#065f46] border border-[#059669] whitespace-nowrap">
                          ✓ القياس الآلي للناقلية σ(t) جارٍ
                        </span>
                      )}
                    </div>
                  )}

                  {unit1Method === 'pressure' && (
                    <div className="flex items-center gap-1.5">
                      {!titrationWorkflow.pressureReactantsAdded ? (
                        <button
                          type="button"
                          data-testid="dock-pressure-add"
                          onClick={unit1Actions.onPressureAddReactants}
                          className="px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          1. إدخال Mg و HCl
                        </button>
                      ) : !titrationWorkflow.pressureSealedAndStarted ? (
                        <button
                          type="button"
                          data-testid="dock-pressure-seal"
                          onClick={unit1Actions.onPressureSealAndStart}
                          className="px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          2. إحكام السدادة والبدء
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 text-xs font-bold rounded-lg bg-[#d1fae5] text-[#065f46] border border-[#059669] whitespace-nowrap">
                          ✓ تتبع ضغط الغاز P(t) جارٍ
                        </span>
                      )}
                    </div>
                  )}

                  {unit1Method === 'gas_volume' && (
                    <div className="flex items-center gap-1.5">
                      {!titrationWorkflow.gasCylFilledZeroed ? (
                        <button
                          type="button"
                          data-testid="dock-gas-zero"
                          onClick={unit1Actions.onGasZeroCylinder}
                          className="px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          1. ملء المخبار وتصفيره (V₀ = 0)
                        </button>
                      ) : !titrationWorkflow.gasSealedAndStarted ? (
                        <button
                          type="button"
                          data-testid="dock-gas-seal"
                          onClick={unit1Actions.onGasSealAndStart}
                          className="px-3 py-1 text-xs rounded-lg border-[1.5px] bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold shadow-md lab-step-pulse whitespace-nowrap"
                        >
                          2. إحكام السدادة والبدء
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 text-xs font-bold rounded-lg bg-[#d1fae5] text-[#065f46] border border-[#059669] whitespace-nowrap">
                          ✓ جمع غاز H₂ في المخبار جارٍ
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {isUnit2 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                  <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    {(
                      [
                        { id: 'vertical_fall', label: 'السقوط الشاقولي' },
                        { id: 'projectile', label: 'حركة القذيفة' },
                        { id: 'inclined_plane', label: 'المستوي المائل والأفقي' },
                      ] as const
                    ).map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleUnit2SubSimChange(sub.id)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                          unit2SubSim === sub.id
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>

                  {unit2SubSim === 'vertical_fall' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div
                        role="group"
                        aria-label="اختيار الجسم الساقط في الهواء"
                        className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200"
                      >
                        {([0, 1, 2] as const).map((bId) => {
                          const preset = UNIT2_BODY_PRESETS[bId];
                          const active = Math.round(params.u2_bodyType ?? 0) === bId;
                          return (
                            <button
                              key={bId}
                              type="button"
                              data-testid={`unit2-body-${bId}`}
                              onClick={() => handleParamChange('u2_bodyType', bId)}
                              className={`px-2 py-1 text-[10.5px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-amber-500 text-white shadow-sm'
                                  : 'text-slate-700 hover:bg-white'
                              }`}
                            >
                              {preset.shortLabel}
                            </button>
                          );
                        })}
                      </div>

                      {Math.round(params.u2_dragMode ?? 1) !== 0 && (
                        <button
                          type="button"
                          data-testid="unit2-archimedes-toggle"
                          onClick={() =>
                            handleParamChange(
                              'u2_archimedes',
                              Math.round(params.u2_archimedes ?? 1) === 1 ? 0 : 1,
                            )
                          }
                          aria-pressed={Math.round(params.u2_archimedes ?? 1) === 1}
                          className={`px-2 py-1 text-[10.5px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                            Math.round(params.u2_archimedes ?? 1) === 1
                              ? 'bg-sky-50 text-sky-900 border-sky-300'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {Math.round(params.u2_archimedes ?? 1) === 1
                            ? 'دافعة أرخميدس: مُفعّلة'
                            : 'دافعة أرخميدس: مُهملة'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {isUnit3 && (
                <div className="flex flex-col gap-1.5 pb-1.5 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    {ELECTRICAL_EXPERIMENTS_META.map((expMeta) => {
                      const act = unit3ExpMode === expMeta.id;
                      return (
                        <button
                          key={expMeta.id}
                          type="button"
                          data-testid={`u3-exp-tab-${expMeta.id}`}
                          onClick={() => {
                            setUnit3ExpMode(expMeta.id);
                            setUnit3Circuit(expMeta.circuitType);
                            setUnit3CurveKey(expMeta.circuitType === 'rl' ? 'i' : 'uMain');
                            setSimTime(0);
                            setIsPlaying(false);
                          }}
                          className={`px-2 py-1 text-[10.5px] font-bold rounded-md transition-colors whitespace-nowrap ${
                            act
                              ? 'bg-violet-600 text-white shadow-xs'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          {expMeta.shortTitle}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      data-testid="u3-exp-tab-legacy"
                      onClick={() => {
                        setUnit3ExpMode('legacy_rc_rl');
                        setSimTime(0);
                      }}
                      className={`px-2 py-1 text-[10.5px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        unit3ExpMode === 'legacy_rc_rl'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      التركيب الحر (Pin-Snap)
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                        {(['rc', 'rl'] as const).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              setUnit3Circuit(c);
                              setUnit3CurveKey(c === 'rl' ? 'i' : 'uMain');
                              setSimTime(0);
                              setIsPlaying(false);
                            }}
                            className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                              unit3Circuit === c
                                ? 'bg-sky-600 text-white'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            {c === 'rc' ? 'RC' : 'RL'}
                          </button>
                        ))}
                      </div>

                      <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                        {([1, 0, 2] as const).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => {
                              setUnit3SwitchPos(pos);
                              setSimTime(0);
                              setIsPlaying(false);
                            }}
                            className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                              unit3SwitchPos === pos
                                ? pos === 1
                                  ? 'bg-emerald-600 text-white'
                                  : pos === 2
                                    ? 'bg-amber-500 text-white'
                                    : 'bg-slate-600 text-white'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            {pos === 1
                              ? unit3Circuit === 'rc'
                                ? 'K=1 (شحن)'
                                : 'K=1 (إقامة)'
                              : pos === 2
                                ? unit3Circuit === 'rc'
                                  ? 'K=2 (تفريغ)'
                                  : 'K=2 (انقطاع)'
                                : 'K=0 (مفتوحة)'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {(unit3ExpMode === 'exp_rl_lamps' ||
                        unit3ExpMode === 'exp_rl_magnetic' ||
                        unit3ExpMode === 'exp_oscilloscope') && (
                        <button
                          type="button"
                          onClick={() => setElecIronCore((v) => !v)}
                          className={`px-2 py-0.5 text-[10.5px] font-bold rounded-md border ${
                            elecIronCore
                              ? 'bg-indigo-600 text-white border-indigo-700'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          النواة الحديدية: {elecIronCore ? 'مدخلة ✓' : 'مخرجة'}
                        </button>
                      )}

                      {unit3ExpMode === 'exp_rl_magnetic' && (
                        <button
                          type="button"
                          onClick={() => setElecDiode((v) => !v)}
                          className={`px-2 py-0.5 text-[10.5px] font-bold rounded-md border ${
                            elecDiode
                              ? 'bg-emerald-600 text-white border-emerald-700'
                              : 'bg-rose-600 text-white border-rose-700'
                          }`}
                        >
                          صمام التفريغ: {elecDiode ? 'متصل ✓' : 'منزوع (شرارة!)'}
                        </button>
                      )}

                      {unit3ExpMode === 'exp_oscilloscope' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setScopeInvCh2((v) => !v)}
                            className={`px-2 py-0.5 text-[10.5px] font-bold rounded-md border ${
                              scopeInvCh2
                                ? 'bg-rose-600 text-white border-rose-700'
                                : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            INV CH2
                          </button>
                          <button
                            type="button"
                            onClick={() => setScopeDual((v) => !v)}
                            className={`px-2 py-0.5 text-[10.5px] font-bold rounded-md border ${
                              scopeDual
                                ? 'bg-sky-600 text-white border-sky-700'
                                : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            DUAL
                          </button>
                          <button
                            type="button"
                            onClick={() => setScopeHoldRun((v) => !v)}
                            className={`px-2 py-0.5 text-[10.5px] font-bold rounded-md border ${
                              scopeHoldRun
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : 'bg-amber-500 text-white border-amber-600'
                            }`}
                          >
                            {scopeHoldRun ? 'RUN' : 'HOLD'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setScopeVDiv1((v) => (v === 2 ? 5 : v === 5 ? 10 : 2))}
                            className="px-1.5 py-0.5 text-[10.5px] font-mono font-bold rounded-md border border-slate-300 bg-white text-slate-800"
                          >
                            V1:{scopeVDiv1}V
                          </button>
                          <button
                            type="button"
                            onClick={() => setScopeMsDiv((v) => (v === 10 ? 20 : v === 20 ? 50 : 10))}
                            className="px-1.5 py-0.5 text-[10.5px] font-mono font-bold rounded-md border border-slate-300 bg-white text-slate-800"
                          >
                            {scopeMsDiv}ms/d
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Slim Playback Controls + Timeline Slider + Speed Multiplier */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!isUnit1ClockUnlocked}
                    onClick={() => {
                      if (!isUnit1ClockUnlocked) return;
                      if (simTime >= activeMaxTime) setSimTime(0);
                      setIsPlaying((p) => !p);
                    }}
                    title={
                      !isUnit1ClockUnlocked
                        ? 'أتمم خطوة التحضير المخبرية أولاً'
                        : undefined
                    }
                    aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل المحاكاة'}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg border-[1.5px] transition-colors whitespace-nowrap ${
                      !isUnit1ClockUnlocked
                        ? 'bg-[#e2e8f0] text-[#475569] border-[#cbd5e1] cursor-not-allowed'
                        : 'bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] shadow-sm'
                    }`}
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>إيقاف</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>تشغيل</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!isUnit1ClockUnlocked}
                    onClick={handleStep}
                    aria-label="تقديم خطوة زمنية"
                    className={`p-1 rounded-lg border-[1.5px] transition-colors ${
                      !isUnit1ClockUnlocked
                        ? 'bg-[#f1f5f9] text-[#94a3b8] border-[#cbd5e1] cursor-not-allowed'
                        : 'bg-white hover:bg-[#e2e8f0] text-[#0f172a] border-[#64748b]'
                    }`}
                  >
                    <StepForward className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleReset}
                    aria-label="إعادة التهيئة"
                    className="p-1 rounded-lg bg-white hover:bg-[#e2e8f0] text-[#0f172a] border-[1.5px] border-[#64748b] transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Timeline Scrubber */}
                <div className="flex-1 min-w-[140px] flex items-center gap-2">
                  <input
                    type="range"
                    aria-label={`شريط تقدم ${unit.xAxisLabel}`}
                    min={0}
                    max={activeMaxTime}
                    step={activeMaxTime / 120}
                    disabled={!isUnit1ClockUnlocked}
                    value={Math.min(simTime, activeMaxTime)}
                    onChange={(e) => {
                      if (!isUnit1ClockUnlocked) return;
                      setIsPlaying(false);
                      setSimTime(parseFloat(e.target.value));
                    }}
                    className="w-full lab-slider disabled:opacity-50"
                  />
                  <span
                    dir="ltr"
                    className="text-xs font-mono tabular-nums font-semibold text-sky-700 whitespace-nowrap w-20 text-left"
                  >
                    {Math.min(simTime, activeMaxTime).toFixed(2)} {unit.xAxisUnit}
                  </span>
                </div>

                {/* Speed Multiplier */}
                <div
                  role="group"
                  aria-label="مضاعف سرعة الزمن"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-200"
                >
                  {([1, 2, 5] as SpeedMultiplier[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSpeed(s)}
                      aria-pressed={speed === s}
                      className={`px-2 py-0.5 text-[11px] font-mono tabular-nums font-semibold rounded-md transition-colors ${
                        speed === s
                          ? 'bg-amber-500 text-white'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Slide-Over Results, Parameters & Charts Drawer (Closed by Default) */}
        {drawerOpen && (
          <div
            className="fixed top-12 bottom-0 left-0 z-40 w-full sm:w-[460px] bg-white border-r border-slate-200 shadow-2xl flex flex-col"
            data-testid="results-drawer"
          >
            {/* Drawer Header */}
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  {unit.title}
                </h2>
                <div className="flex items-center gap-1 mt-1">
                  {(['educational', 'laboratory', 'exam'] as PrecisionTier[]).map(
                    (tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setPrecisionTier(tier)}
                        aria-pressed={precisionTier === tier}
                        className={`px-2 py-0.5 text-[10.5px] font-medium rounded border transition-colors ${
                          precisionTier === tier
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {PRECISION_CONFIG[tier].label}
                      </button>
                    ),
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="إغلاق لوحة النتائج"
                className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Results & Controls Content */}
            <div className="flex-1 min-h-0 overflow-hidden">
              <ResultsPanel
                unit={unit}
                params={params}
                snapshot={snapshot}
                precisionTier={precisionTier}
                labMode={labMode}
                activeTab={resultsTab}
                onTabChange={setResultsTab}
                onParamChange={handleParamChange}
                unit1Bridge={unit1Bridge}
                unit2Bridge={unit2Bridge}
                unit3Bridge={unit3Bridge}
                unit4Bridge={unit4Bridge}
                unit5Bridge={unit5Bridge}
              />
            </div>
          </div>
        )}

        {/* Slide-Over TP Guide & Curriculum Progression Drawer */}
        <TpGuideDrawer
          open={tpDrawerOpen}
          onClose={() => setTpDrawerOpen(false)}
          levelCode={unit.levelCode}
          streamId={selectedStream}
          availableTpCards={availableTpCards}
          progressionUnits={progressionUnits}
          selectedTp={activeTpCard}
          onSelectTp={handleSelectTp}
          onLaunchTpSimulation={(tp) => {
            handleSelectTp(tp, true);
            setTpDrawerOpen(false);
          }}
        />
      </main>
    </div>
  );
}
