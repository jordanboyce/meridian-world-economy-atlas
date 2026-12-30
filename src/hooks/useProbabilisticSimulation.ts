import { useEffect, useMemo, useRef, useState } from 'react';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import {
  DEFAULT_MC_OPTIONS,
  runLivePriorMonteCarlo,
  runProbabilisticSimulation,
} from '../engine/probabilistic';
import type {
  ProbabilisticWorkerRequest,
  ProbabilisticWorkerResponse,
} from '../engine/probabilistic.worker';
import { hasActiveShock } from '../engine/simulator';
import type {
  LivePriorSignal,
  MonteCarloOptions,
  ProbabilisticSimulationResult,
  SimulationConfig,
} from '../types/economy';

export function useProbabilisticSimulation(
  simConfig: SimulationConfig,
  mcOptions: MonteCarloOptions,
  livePriorSignals: LivePriorSignal[] | null
): {
  probabilistic: ProbabilisticSimulationResult;
  isComputing: boolean;
} {
  const shockActive = hasActiveShock(simConfig);

  const isActive = shockActive || Boolean(livePriorSignals && livePriorSignals.length > 0);

  const requestKey = useMemo(
    () =>
      isActive
        ? JSON.stringify({
            cp: simConfig.chokepointShocks,
            res: simConfig.resourceShocks,
            tech: simConfig.techShifts,
            cs: simConfig.countryShocks,
            ce: simConfig.customEvents,
            d: simConfig.durationMonths,
            mc: mcOptions,
            lp: livePriorSignals?.map((s) => `${s.id}:${s.probabilityPct}`),
          })
        : 'idle',
    [isActive, simConfig, mcOptions, livePriorSignals]
  );

  // Instant baseline data-confidence result when no shock is active
  const baselineResult = useMemo(
    () =>
      runProbabilisticSimulation(WORLD_ECONOMY_DATA, simConfig, {
        ...mcOptions,
        iterations: 40,
      }),
    // Only recompute baseline when inactive or regime changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isActive, mcOptions.uncertaintyRegime, mcOptions.enableReflexiveFeedback]
  );

  const [completed, setCompleted] = useState<{
    key: string;
    result: ProbabilisticSimulationResult;
  } | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  const pendingKeyRef = useRef<string>('idle');

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    try {
      const worker = new Worker(
        new URL('../engine/probabilistic.worker.ts', import.meta.url),
        { type: 'module' }
      );
      worker.onmessage = (e: MessageEvent<ProbabilisticWorkerResponse>) => {
        if (e.data.requestId === reqIdRef.current) {
          setCompleted({ key: pendingKeyRef.current, result: e.data.result });
        }
      };
      workerRef.current = worker;
      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      return undefined;
    }
  }, []);

  useEffect(() => {
    if (!isActive) return;

    const nextReqId = ++reqIdRef.current;
    pendingKeyRef.current = requestKey;

    // Small debounce keeps slider drags 60fps while preset clicks feel instant
    const timer = window.setTimeout(() => {
      const worker = workerRef.current;
      if (worker) {
        const msg: ProbabilisticWorkerRequest =
          livePriorSignals && livePriorSignals.length > 0
            ? {
                type: 'run_live_priors',
                requestId: nextReqId,
                signals: livePriorSignals,
                options: mcOptions,
              }
            : {
                type: 'run_scenario',
                requestId: nextReqId,
                config: simConfig,
                options: mcOptions,
              };
        worker.postMessage(msg);
      } else {
        const computed =
          livePriorSignals && livePriorSignals.length > 0
            ? runLivePriorMonteCarlo(WORLD_ECONOMY_DATA, livePriorSignals, mcOptions).probabilistic
            : runProbabilisticSimulation(WORLD_ECONOMY_DATA, simConfig, mcOptions);
        if (nextReqId === reqIdRef.current) {
          setCompleted({ key: requestKey, result: computed });
        }
      }
    }, 85);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isActive, requestKey, simConfig, mcOptions, livePriorSignals]);

  const effectiveResult = isActive ? (completed?.result ?? baselineResult) : baselineResult;
  const isComputing = isActive && completed?.key !== requestKey;

  return {
    probabilistic: effectiveResult,
    isComputing,
  };
}

export { DEFAULT_MC_OPTIONS };
