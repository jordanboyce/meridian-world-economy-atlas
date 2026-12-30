import { WORLD_ECONOMY_DATA } from '../data/dataset';
import type {
  LivePriorSignal,
  MonteCarloOptions,
  ProbabilisticSimulationResult,
  SimulationConfig,
} from '../types/economy';
import { runLivePriorMonteCarlo, runProbabilisticSimulation } from './probabilistic';

export type ProbabilisticWorkerRequest =
  | {
      type: 'run_scenario';
      requestId: number;
      config: SimulationConfig;
      options: Partial<MonteCarloOptions>;
    }
  | {
      type: 'run_live_priors';
      requestId: number;
      signals: LivePriorSignal[];
      options: Partial<MonteCarloOptions>;
    };

export interface ProbabilisticWorkerResponse {
  requestId: number;
  result: ProbabilisticSimulationResult;
  expectedConfig?: SimulationConfig;
}

self.onmessage = (event: MessageEvent<ProbabilisticWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'run_scenario') {
    const result = runProbabilisticSimulation(WORLD_ECONOMY_DATA, msg.config, msg.options);
    const response: ProbabilisticWorkerResponse = {
      requestId: msg.requestId,
      result,
    };
    self.postMessage(response);
  } else if (msg.type === 'run_live_priors') {
    const { probabilistic, expectedConfig } = runLivePriorMonteCarlo(
      WORLD_ECONOMY_DATA,
      msg.signals,
      msg.options
    );
    const response: ProbabilisticWorkerResponse = {
      requestId: msg.requestId,
      result: probabilistic,
      expectedConfig,
    };
    self.postMessage(response);
  }
};
