import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CornerDownLeft, X } from 'lucide-react';
import {
  answerCountryQuestion,
  buildDeterministicExplanation,
  detectBrowserAi,
  getSuggestedQuestions,
  type BrowserAiAvailability,
  type ExplainerLens,
} from '../ai/localExplainer';
import { hasActiveShock } from '../engine/simulator';
import type {
  CountryProfile,
  CountrySimulationImpact,
  SimulationConfig,
} from '../types/economy';

interface CountryExplainerProps {
  country: CountryProfile;
  impact: CountrySimulationImpact | undefined;
  simConfig: SimulationConfig;
}

export const CountryExplainer: React.FC<CountryExplainerProps> = ({
  country,
  impact,
  simConfig,
}) => {
  const [lens, setLens] = useState<ExplainerLens>('plain');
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
  const shockActive = hasActiveShock(simConfig);
  const contextKey = `${country.iso3}|${simConfig.activePresetId ?? 'custom'}|${simConfig.durationMonths}|${Object.entries(simConfig.chokepointShocks).join(',')}|${Object.entries(simConfig.techShifts ?? {}).join(',')}`;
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

  const brief = useMemo(
    () => buildDeterministicExplanation(country, impact, simConfig, lens),
    [country, impact, simConfig, lens]
  );

  const suggestedQuestions = useMemo(
    () => getSuggestedQuestions(country, shockActive),
    [country, shockActive]
  );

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

    const res = await answerCountryQuestion({
      question: trimmed,
      country,
      impact,
      simConfig,
      lens,
      allowDownload,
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
    <div className="dock-section" id="understand-why-panel">
      <div className="section-header" style={{ marginBottom: 8 }}>
        <h3 className="section-title">
          <BookOpen size={12} /> Understand Why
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
              id={`explainer-lens-${id}`}
              type="button"
              role="tab"
              aria-selected={lens === id}
              className={`explainer-pill ${lens === id ? 'active' : ''}`}
              onClick={() => setLens(id)}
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
          id="explainer-question-input"
          type="text"
          className="explainer-input"
          placeholder="Ask why (e.g. groceries, jobs, politics)..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button
          type="submit"
          id="explainer-ask-btn"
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
        <div className="explainer-answer-box" id="explainer-answer-box">
          <div className="explainer-answer-head">
            <span>{visibleAnswer.question}</span>
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setAnswer(null);
                setIsLoading(false);
              }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: '#657c91' }}
              aria-label="Close explanation"
            >
              <X size={12} />
            </button>
          </div>
          <p className="explainer-copy" style={{ marginBottom: 0 }}>
            {visibleAnswer.text || (downloadPct !== null ? `Downloading local browser model (${downloadPct}%)…` : 'Analyzing live figures…')}
          </p>
        </div>
      )}

      {/* Quiet Provenance / On-Device AI Status */}
      <div className="explainer-footer">
        {aiStatus === 'available' ? (
          <span>On-device browser AI ready · private &amp; grounded in live data</span>
        ) : aiStatus === 'downloadable' ? (
          <>
            <span>Grounded brief · </span>
            <button
              type="button"
              className="explainer-optin-btn"
              onClick={() => void handleAsk(suggestedQuestions[0], true)}
            >
              Enable local browser Q&amp;A
            </button>
          </>
        ) : (
          <span>Grounded in live World Bank, IMF &amp; simulation figures</span>
        )}
      </div>
    </div>
  );
};
