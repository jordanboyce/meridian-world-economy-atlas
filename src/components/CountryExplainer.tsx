import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CornerDownLeft, Sparkles, X } from 'lucide-react';
import {
  answerCountryQuestion,
  answerGlobalQuestion,
  buildDeterministicExplanation,
  buildDeterministicGlobalBrief,
  detectBrowserAi,
  detectBrowserFamily,
  getBrowserAiHint,
  getGlobalSuggestedQuestions,
  getSuggestedQuestions,
  type BrowserAiAvailability,
  type ExplainerLens,
} from '../ai/localExplainer';
import {
  countryNodeId,
  findContagionPaths,
  type GlobalGraphAnalytics,
  type SupplyGraph,
} from '../engine/graphAnalytics';
import { hasActiveShock } from '../engine/simulator';
import type {
  CountryProfile,
  CountrySimulationImpact,
  GlobalSimulationResult,
  SimulationConfig,
} from '../types/economy';

function buildSimContextKey(scope: string, simConfig: SimulationConfig): string {
  const cp = Object.entries(simConfig.chokepointShocks).join(',');
  const res = Object.entries(simConfig.resourceShocks).join(',');
  const tech = Object.entries(simConfig.techShifts ?? {}).join(',');
  const cs = simConfig.countryShocks.map((s) => `${s.iso3}:${s.type}:${s.severity}`).join(',');
  const cust = (simConfig.customEvents ?? []).map((e) => `${e.id}:${e.severity}`).join(',');
  return `${scope}|${simConfig.activePresetId ?? 'custom'}|${simConfig.durationMonths}|${cp}|${res}|${tech}|${cs}|${cust}`;
}

interface SharedExplainerShellProps {
  panelId: string;
  inputId: string;
  buttonId: string;
  answerBoxId: string;
  title: string;
  placeholder: string;
  contextKey: string;
  lens: ExplainerLens;
  onChangeLens: (lens: ExplainerLens) => void;
  brief: { headline: string; paragraphs: string[] };
  suggestedQuestions: string[];
  onAskQuestion: (params: {
    question: string;
    allowDownload: boolean;
    skipBrowserAi: boolean;
    signal: AbortSignal;
    onDownloadProgress: (pct: number) => void;
    onStreamChunk: (partial: string) => void;
  }) => Promise<{ text: string; engine: 'browser_ai' | 'deterministic' }>;
}

const SharedExplainerShell: React.FC<SharedExplainerShellProps> = ({
  panelId,
  inputId,
  buttonId,
  answerBoxId,
  title,
  placeholder,
  contextKey,
  lens,
  onChangeLens,
  brief,
  suggestedQuestions,
  onAskQuestion,
}) => {
  const [aiStatus, setAiStatus] = useState<BrowserAiAvailability>('unavailable');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<{
    contextKey: string;
    question: string;
    text: string;
    engine: 'browser_ai' | 'deterministic';
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const browserFamily = useMemo(() => detectBrowserFamily(), []);
  const visibleAnswer = answer && answer.contextKey === contextKey ? answer : null;

  useEffect(() => {
    let mounted = true;
    detectBrowserAi().then((status) => {
      if (mounted) setAiStatus(status);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, [contextKey]);

  const handleAsk = async (qText: string, allowDownload = false) => {
    const trimmed = qText.trim();
    if (!trimmed) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setQuestion('');
    setAnswer({
      contextKey,
      question: trimmed,
      text: '',
      engine: aiStatus === 'available' ? 'browser_ai' : 'deterministic',
    });

    const res = await onAskQuestion({
      question: trimmed,
      allowDownload,
      skipBrowserAi: aiStatus === 'unavailable' && !allowDownload,
      signal: controller.signal,
      onDownloadProgress: (pct) => setDownloadPct(pct),
      onStreamChunk: (partial) => {
        if (!controller.signal.aborted) {
          setAnswer({
            contextKey,
            question: trimmed,
            text: partial,
            engine: aiStatus === 'available' || allowDownload ? 'browser_ai' : 'deterministic',
          });
        }
      },
    });

    if (!controller.signal.aborted) {
      setAnswer({ contextKey, question: trimmed, text: res.text, engine: res.engine });
      setIsLoading(false);
      setDownloadPct(null);
      if (res.engine === 'browser_ai') setAiStatus('available');
    }
  };

  return (
    <div className="dock-section" id={panelId}>
      <div className="section-header" style={{ marginBottom: 8 }}>
        <h3 className="section-title">
          <BookOpen size={12} /> {title}
        </h3>
        <div className="explainer-lens-pills" role="tablist" aria-label="Explanation perspective">
          {(
            [
              ['plain', 'Plain'],
              ['socioeconomic', 'Households'],
              ['political', 'Politics'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              id={`${panelId}-lens-${id}`}
              type="button"
              role="tab"
              aria-selected={lens === id}
              className={`explainer-pill ${lens === id ? 'active' : ''}`}
              onClick={() => onChangeLens(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Concise Editorial Brief (Instant, Grounded in Live Numbers) */}
      <div className="explainer-brief">
        <div className="explainer-headline">{brief.headline}</div>
        {brief.paragraphs.map((p, i) => (
          <p key={i} className="explainer-copy">
            {p}
          </p>
        ))}
      </div>

      {/* Inline Single-Question Follow-up */}
      <form
        className="explainer-ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          void handleAsk(question);
        }}
      >
        <input
          id={inputId}
          type="text"
          className="explainer-input"
          placeholder={placeholder}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button
          type="submit"
          id={buttonId}
          className="explainer-send-btn"
          disabled={isLoading || !question.trim()}
          aria-label="Ask question"
        >
          <CornerDownLeft size={12} />
        </button>
      </form>

      {/* Subtle Suggested Prompts (only when no answer is open) */}
      {!visibleAnswer && (
        <div className="explainer-prompts">
          {suggestedQuestions.slice(0, 2).map((sq) => (
            <button
              key={sq}
              type="button"
              className="explainer-prompt-link"
              onClick={() => void handleAsk(sq)}
            >
              {sq}
            </button>
          ))}
        </div>
      )}

      {/* Grounded Answer Box */}
      {visibleAnswer && (
        <div className="explainer-answer-box" id={answerBoxId}>
          <div className="explainer-answer-head">
            <span>{visibleAnswer.question}</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <span
                className={`explainer-engine-tag ${
                  visibleAnswer.engine === 'browser_ai' ? 'ai' : ''
                }`}
              >
                {visibleAnswer.engine === 'browser_ai' ? 'Chrome AI' : 'Data brief'}
              </span>
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setAnswer(null);
                  setIsLoading(false);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  color: '#657c91',
                }}
                aria-label="Close explanation"
              >
                <X size={12} />
              </button>
            </div>
          </div>
          <p className="explainer-copy" style={{ marginBottom: 0 }}>
            {visibleAnswer.text ||
              (downloadPct !== null
                ? `Downloading Chrome on-device model (${downloadPct}%)…`
                : 'Analyzing live figures…')}
          </p>
        </div>
      )}

      {/* Honest, Understated Browser AI Status & Chrome Guidance */}
      <div className="explainer-footer">
        {aiStatus === 'available' ? (
          <span className="explainer-status-inline">
            <Sparkles size={10} color="#38c48d" /> {getBrowserAiHint('available', browserFamily)}
          </span>
        ) : aiStatus === 'downloadable' ? (
          <>
            <span>Instant data brief · </span>
            <button
              type="button"
              className="explainer-optin-btn"
              onClick={() => void handleAsk(suggestedQuestions[0], true)}
            >
              Enable Chrome on-device AI
            </button>
          </>
        ) : (
          <span>{getBrowserAiHint(aiStatus, browserFamily)}</span>
        )}
      </div>
    </div>
  );
};

interface CountryExplainerProps {
  country: CountryProfile;
  impact: CountrySimulationImpact | undefined;
  simConfig: SimulationConfig;
  simulation?: GlobalSimulationResult;
  probabilistic?: import('../types/economy').ProbabilisticSimulationResult;
  supplyGraph?: SupplyGraph;
  graphAnalytics?: GlobalGraphAnalytics;
}

export const CountryExplainer: React.FC<CountryExplainerProps> = ({
  country,
  impact,
  simConfig,
  simulation,
  probabilistic,
  supplyGraph,
  graphAnalytics,
}) => {
  const [lens, setLens] = useState<ExplainerLens>('plain');
  const shockActive = hasActiveShock(simConfig);
  const contextKey = buildSimContextKey(country.iso3, simConfig);

  const graphScore = graphAnalytics?.nodeScores[countryNodeId(country.iso3)];
  const contagionPaths = useMemo(
    () => (supplyGraph ? findContagionPaths(supplyGraph, countryNodeId(country.iso3), 3, 3) : []),
    [supplyGraph, country.iso3]
  );

  const brief = useMemo(
    () => buildDeterministicExplanation(country, impact, simConfig, lens, probabilistic),
    [country, impact, simConfig, lens, probabilistic]
  );

  const suggestedQuestions = useMemo(
    () => getSuggestedQuestions(country, shockActive),
    [country, shockActive]
  );

  return (
    <SharedExplainerShell
      panelId="understand-why-panel"
      inputId="explainer-question-input"
      buttonId="explainer-ask-btn"
      answerBoxId="explainer-answer-box"
      title="Understand Why"
      placeholder={`Ask why, tail risk, or compare (e.g. "${country.name} vs Germany")...`}
      contextKey={contextKey}
      lens={lens}
      onChangeLens={setLens}
      brief={brief}
      suggestedQuestions={suggestedQuestions}
      onAskQuestion={({
        question,
        allowDownload,
        skipBrowserAi,
        signal,
        onDownloadProgress,
        onStreamChunk,
      }) =>
        answerCountryQuestion({
          question,
          country,
          impact,
          simConfig,
          lens,
          context: {
            simulation,
            probabilistic,
            graphScore,
            contagionPaths,
            graphAnalytics,
          },
          allowDownload,
          skipBrowserAi,
          signal,
          onDownloadProgress,
          onStreamChunk,
        })
      }
    />
  );
};

interface GlobalExplainerProps {
  simulation: GlobalSimulationResult;
  probabilistic?: import('../types/economy').ProbabilisticSimulationResult;
  simConfig: SimulationConfig;
  graphAnalytics: GlobalGraphAnalytics;
}

export const GlobalExplainer: React.FC<GlobalExplainerProps> = ({
  simulation,
  probabilistic,
  simConfig,
  graphAnalytics,
}) => {
  const [lens, setLens] = useState<ExplainerLens>('plain');
  const shockActive = hasActiveShock(simConfig);
  const contextKey = buildSimContextKey('GLOBAL', simConfig);

  const brief = useMemo(
    () => buildDeterministicGlobalBrief(simulation, simConfig, graphAnalytics, lens, probabilistic),
    [simulation, simConfig, graphAnalytics, lens, probabilistic]
  );

  const suggestedQuestions = useMemo(
    () => getGlobalSuggestedQuestions(shockActive, simulation),
    [shockActive, simulation]
  );

  return (
    <SharedExplainerShell
      panelId="global-understand-why-panel"
      inputId="global-explainer-input"
      buttonId="global-explainer-btn"
      answerBoxId="global-explainer-answer-box"
      title={shockActive ? 'Understand Why · Global' : 'Understand the System'}
      placeholder='Ask tail risk, uncertainty, or compare (e.g. "Compare Japan and Germany")...'
      contextKey={contextKey}
      lens={lens}
      onChangeLens={setLens}
      brief={brief}
      suggestedQuestions={suggestedQuestions}
      onAskQuestion={({
        question,
        allowDownload,
        skipBrowserAi,
        signal,
        onDownloadProgress,
        onStreamChunk,
      }) =>
        answerGlobalQuestion({
          question,
          simulation,
          probabilistic,
          simConfig,
          graphAnalytics,
          lens,
          allowDownload,
          skipBrowserAi,
          signal,
          onDownloadProgress,
          onStreamChunk,
        })
      }
    />
  );
};
