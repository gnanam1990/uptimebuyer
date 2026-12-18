// "Ask the cold room" (Burn The Chat): a plain-language question about one incident becomes an OpenUI screen. The API
// builds every figure in code from the existing read models and returns a validated OpenUI Lang program that only
// picks and orders read-only components; this tab renders it with <Renderer>. Replay (a code-built screen, no model)
// is the default and is labelled as such. Nothing here approves, pays, orders, holds or changes a setting: the only
// action opens an existing incident section.
// Must load before react-lang: the library reads the devtools flag while its module evaluates.
import './ask/privateRenderer';
import { useRef, useState, type FormEvent } from 'react';
import { Renderer } from '@openuidev/react-lang';
import { ASK_QUESTION_MAX, type AskResponse } from '@uptimebuyer/api-client';
import { api, errorText } from '../../api';
import { useRouter } from '../../router';
import { Code } from '../common';
import { AskFactsContext, askLibrary } from './ask/library';
import { sectionOf, sectionPath } from './ask/routing';

export const DEMO_QUESTIONS = ['What failed?', 'Is the stock safe?', 'What will it cost?', 'Can we close?'] as const;

const REASON_TEXT: Record<string, string> = {
  REPLAY_MODE: 'Replay mode: a code-built screen, no model was called.',
  MODEL_PROGRAM_INVALID: 'The model answer failed validation, so the code-built screen is shown instead.',
  PROVIDER_UNAVAILABLE: 'The model provider was unavailable, so the code-built screen is shown instead.',
};

export function AskTab({ incidentId }: { incidentId: string }) {
  const { navigate } = useRouter();
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<string | null>(null);
  const [answer, setAnswer] = useState<AskResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renderFailed, setRenderFailed] = useState(false);
  const seq = useRef(0);

  async function ask(q: string) {
    const text = q.trim();
    if (!text) {
      setError('Type a question first.');
      return;
    }
    const mine = ++seq.current;
    setBusy(true);
    setError(null);
    setRenderFailed(false);
    setAsked(text);
    try {
      const res = await api.ask(incidentId, text);
      if (mine === seq.current) setAnswer(res);
    } catch (e) {
      if (mine === seq.current) {
        setAnswer(null);
        setError(errorText(e).text);
      }
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void ask(question);
  }

  function onAction(event: { type: string; params?: Record<string, unknown> }) {
    const section = sectionOf(event);
    if (section) navigate(sectionPath(incidentId, section));
  }

  return (
    <section className="panel ask" role="region" aria-label="Ask the cold room">
      <h2>Ask the cold room</h2>
      <p className="muted">
        Ask about this incident in plain words. Code computes every temperature, time and amount; the answer only
        chooses which read-only cards to show. It never approves, pays, orders or changes anything.
      </p>
      <form className="ask-form" onSubmit={onSubmit}>
        <label htmlFor="ask-question">Question about this incident</label>
        <div className="ask-row">
          <input
            id="ask-question"
            type="text"
            maxLength={ASK_QUESTION_MAX}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            autoComplete="off"
            aria-describedby="ask-question-hint"
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Ask
          </button>
        </div>
        <p id="ask-question-hint" className="muted">
          At most {ASK_QUESTION_MAX} characters. Try one of these:
        </p>
        <ul className="ask-suggestions">
          {DEMO_QUESTIONS.map((q) => (
            <li key={q}>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  setQuestion(q);
                  void ask(q);
                }}
              >
                {q}
              </button>
            </li>
          ))}
        </ul>
      </form>
      <section className="ask-result" role="region" aria-label="Answer" aria-live="polite" aria-busy={busy}>
        {busy ? <p className="muted">Reading the incident…</p> : null}
        {error ? <p className="notice notice-error">{error}</p> : null}
        {answer && !busy ? (
          <>
            <p className="muted">You asked: “{asked}”</p>
            <p className="ask-mode" role="status" aria-label="Answer mode" data-mode={answer.mode}>
              <strong>{answer.mode === 'live' ? 'LIVE' : 'REPLAY'}</strong>{' '}
              {answer.mode === 'live'
                ? 'The model chose the layout; every figure comes from code.'
                : (REASON_TEXT[answer.reason ?? 'REPLAY_MODE'] ?? REASON_TEXT.REPLAY_MODE)}
              {answer.facts.incident.simulated ? <span className="label-sim">SIMULATED</span> : null}
            </p>
            <AskFactsContext.Provider value={answer.facts}>
              <Renderer
                response={answer.program}
                library={askLibrary}
                onAction={onAction}
                onError={() => setRenderFailed(true)}
              />
              {renderFailed ? (
                <p className="notice notice-error">
                  Part of this answer could not be shown; the sections above hold the facts.
                </p>
              ) : null}
            </AskFactsContext.Provider>
            <details className="ask-source">
              <summary>View OpenUI Lang</summary>
              <pre>{answer.program}</pre>
              <p className="muted">
                Facts digest <Code>{answer.factsDigest}</Code>
              </p>
            </details>
          </>
        ) : null}
      </section>
    </section>
  );
}
