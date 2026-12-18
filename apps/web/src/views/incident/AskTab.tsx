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
import { AskFactsContext, AskMetaContext, askLibrary } from './ask/library';
import { renderFailedFrom } from './ask/renderErrors';
import { sectionOf, sectionPath } from './ask/routing';

export const DEMO_QUESTIONS = ['What failed?', 'Is the stock safe?', 'What will it cost?', 'Can we close?'] as const;

/** The character counter appears once a question is this close to the limit. */
const COUNTER_FROM = ASK_QUESTION_MAX - 100;

const REPLAY_TEXT = 'Replay mode: a code-built screen, no model was called.';
const REASON_TEXT: Record<string, string> = {
  REPLAY_MODE: REPLAY_TEXT,
  MODEL_PROGRAM_INVALID: 'The model answer failed validation, so the code-built screen is shown instead.',
  PROVIDER_UNAVAILABLE: 'The model provider was unavailable, so the code-built screen is shown instead.',
};

interface Answered {
  question: string;
  res: AskResponse;
}

/** A placeholder shaped like the answer (hero, then a main and a side column) so nothing jumps when it lands. */
function AnswerSkeleton() {
  return (
    <div className="ask-skeleton" aria-hidden="true">
      <div className="sk sk-hero" />
      <div className="ask-columns">
        <div className="sk sk-block" />
        <div className="sk sk-block sk-side" />
      </div>
    </div>
  );
}

export function AskTab({ incidentId }: { incidentId: string }) {
  const { navigate } = useRouter();
  const [question, setQuestion] = useState('');
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [failed, setFailed] = useState<{ question: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [renderFailed, setRenderFailed] = useState(false);
  const seq = useRef(0);

  async function ask(q: string) {
    const text = q.trim();
    if (!text) {
      setFailed({ question: '', text: 'Type a question first.' });
      return;
    }
    const mine = ++seq.current;
    setBusy(true);
    setFailed(null);
    try {
      const res = await api.ask(incidentId, text);
      if (mine === seq.current) {
        setRenderFailed(false);
        setAnswered({ question: text, res });
      }
    } catch (e) {
      // The last good answer stays visible under the error; its hero names the question it answers.
      if (mine === seq.current) setFailed({ question: text, text: errorText(e).text });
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

  const answer = answered?.res ?? null;
  const modeText = answer
    ? answer.mode === 'live'
      ? 'The model chose the layout; every figure comes from code.'
      : (REASON_TEXT[answer.reason ?? 'REPLAY_MODE'] ?? REPLAY_TEXT)
    : '';

  return (
    <section className="panel ask" role="region" aria-label="Ask the cold room">
      <div className="ask-head">
        <h2>Ask the cold room</h2>
        <p className="muted">
          Ask about this incident in plain words. Code computes every temperature, time and amount; the answer only
          chooses which read-only cards to show. It never approves, pays, orders or changes anything.
        </p>
      </div>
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
          <button type="submit" className="btn btn-primary ask-submit" disabled={busy}>
            Ask
          </button>
        </div>
        <p id="ask-question-hint" className="muted small ask-hint">
          <span>At most {ASK_QUESTION_MAX} characters. Try one of these:</span>
          {question.length >= COUNTER_FROM ? (
            <span className="ask-counter">
              {question.length} of {ASK_QUESTION_MAX}
            </span>
          ) : null}
        </p>
        <div className="ask-chips" data-scroll-region>
          <ul className="ask-suggestions">
            {DEMO_QUESTIONS.map((q) => (
              <li key={q}>
                <button
                  type="button"
                  className="btn ask-chip"
                  disabled={busy}
                  aria-pressed={answered?.question === q}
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
        </div>
      </form>
      <section className="ask-result" role="region" aria-label="Answer" aria-live="polite" aria-busy={busy}>
        {busy ? (
          <>
            <p className="sr-only">Reading the incident…</p>
            <AnswerSkeleton />
          </>
        ) : null}
        {failed && !busy ? (
          <div className="notice notice-error ask-error" role="alert">
            <span>
              {failed.question ? <>Could not answer “{failed.question}”. </> : null}
              {failed.text}
            </span>
            {failed.question ? (
              <button type="button" className="btn" onClick={() => void ask(failed.question)}>
                Retry
              </button>
            ) : null}
          </div>
        ) : null}
        {!answer && !busy && !failed ? (
          <p className="ask-empty muted">
            Pick a question above. The answer shows the facts behind it: evidence, stock safety, cost or the closeout
            gate.
          </p>
        ) : null}
        {answer && answered && !busy ? (
          <div className="ask-answer-wrap">
            <AskMetaContext.Provider value={{ question: answered.question, mode: answer.mode, modeText }}>
              <AskFactsContext.Provider value={answer.facts}>
                <Renderer
                  response={answer.program}
                  library={askLibrary}
                  onAction={onAction}
                  onError={(errors) => setRenderFailed(renderFailedFrom(errors))}
                />
              </AskFactsContext.Provider>
            </AskMetaContext.Provider>
            {renderFailed ? (
              <p className="notice notice-error">
                Part of this answer could not be shown; the incident sections hold the facts.
              </p>
            ) : null}
            <details className="ask-source">
              <summary>View OpenUI Lang</summary>
              <pre>{answer.program}</pre>
              <p className="muted">
                Facts digest <Code>{answer.factsDigest}</Code>
              </p>
            </details>
          </div>
        ) : null}
      </section>
    </section>
  );
}
