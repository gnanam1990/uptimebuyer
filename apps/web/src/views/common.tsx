// Shared view pieces: loading/error/empty states that distinguish "nothing here" from "cannot be loaded" (UI-SPEC §11),
// and copyable identifiers.
import { Fragment, type ReactNode } from 'react';
import type { Resource } from '../api';

export function Loadable<T>({
  res,
  empty,
  children,
  what,
}: {
  res: Resource<T>;
  what: string;
  empty?: (d: T) => boolean;
  children: (d: T) => ReactNode;
}) {
  if (res.data === null && res.loading) return <p role="status">Loading {what}…</p>;
  if (res.data === null)
    return (
      <div className="notice notice-error" role="alert">
        <p>
          {what.charAt(0).toUpperCase() + what.slice(1)} cannot be loaded. {res.error}
        </p>
        <button type="button" className="btn btn-secondary" onClick={() => void res.reload()}>
          Retry loading {what}
        </button>
      </div>
    );
  return (
    <>
      {res.error ? (
        <p className="notice notice-warning" role="status">
          Showing the last loaded {what}; the latest refresh failed. {res.error}
        </p>
      ) : null}
      {empty && empty(res.data) ? <p className="empty">No {what} to show yet.</p> : children(res.data)}
    </>
  );
}

export const Code = ({ children }: { children: ReactNode }) => <code className="id">{children}</code>;

/** A reason code that may wrap after each underscore instead of between any two letters. */
export function Breakable({ text }: { text: string }) {
  const parts = text.split('_');
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 ? (
            <>
              _<wbr />
            </>
          ) : null}
        </Fragment>
      ))}
    </>
  );
}

/** A long identifier shortened in the middle for display; the full value stays in the accessible name and tooltip. */
export function ShortId({ id }: { id: string }) {
  const short = id.length > 20 ? `${id.slice(0, 12)}…${id.slice(-4)}` : id;
  return (
    <span className="id-text id-short" title={id}>
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{id}</span>
    </span>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
