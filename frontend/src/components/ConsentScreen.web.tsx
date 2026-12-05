import { useState } from 'react';
import type { ConsentProps } from './consentTypes';

export default function ConsentScreen({
  intro,
  sections,
  footnote,
  onAccept,
  onReadPolicy,
  error,
  busy,
  onRetry,
}: ConsentProps) {
  const [agreed, setAgreed] = useState(false);
  const [accepting, setAccepting] = useState(false);
  return (
    <section className="dw-consent">
      <h1>Consent and privacy</h1>
      <p>{intro}</p>
      {error && (
        <p className="dw-feedback dw-error" role="alert">
          {error}
        </p>
      )}
      {error && onRetry && (
        <button className="dw-button" type="button" onClick={onRetry}>
          Retry loading account
        </button>
      )}
      <div className="dw-consent-layout">
        <div className="dw-consent-documents">
          {sections.map(section => (
            <details key={section.title}>
              <summary>{section.title}</summary>
              <p>{section.body}</p>
            </details>
          ))}
          {onReadPolicy && (
            <button className="dw-button" type="button" onClick={onReadPolicy}>
              Read the full privacy policy
            </button>
          )}
        </div>
        <div className="dw-consent-confirmation">
          <h2>Before you continue</h2>
          <p>{footnote}</p>
          <label>
            <input
              type="checkbox"
              checked={agreed}
              onChange={event => setAgreed(event.currentTarget.checked)}
            />
            I agree to the privacy and consent policy.
          </label>
          <button
            className="dw-button dw-primary"
            type="button"
            disabled={!agreed || busy || accepting}
            onClick={async () => {
              setAccepting(true);
              try {
                await onAccept();
              } finally {
                setAccepting(false);
              }
            }}
          >
            {accepting ? 'Saving…' : 'Accept and continue'}
          </button>
        </div>
      </div>
    </section>
  );
}
