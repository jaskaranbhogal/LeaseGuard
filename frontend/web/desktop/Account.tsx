import type { PropsWithChildren } from 'react';
import { INTRO, SECTIONS } from '../../src/screens/shared/PrivacyPolicyScreen';
import { Link } from './ui';

export default function Account({
  children,
  path,
  onboarding = false,
  onSignOut,
}: PropsWithChildren<{
  path: string;
  onboarding?: boolean;
  onSignOut?: () => void;
}>) {
  const accountPath =
    /^\/(?:register|reset|invite|privacy-policy)(?:\/|$)/.test(path)
      ? path
      : '/';
  const signIn = accountPath === '/' && !onboarding;
  return (
    <div
      className="dw-account-shell"
      data-page={onboarding ? 'role' : accountPath}
    >
      <header className="dw-account-header">
        {onboarding ? <strong>LeaseGuard</strong> : <Link href="/">LeaseGuard</Link>}
        {onSignOut && (
          <button className="dw-button" type="button" onClick={onSignOut}>
            Sign out
          </button>
        )}
        {!onboarding && (
          <Link button href={signIn ? '/register' : '/'}>
            {signIn ? 'Create account' : 'Back to sign in'}
          </Link>
        )}
      </header>
      <main className="dw-account-main">{children}</main>
      <footer className="dw-account-footer">
        <small>LeaseGuard</small>
        <nav aria-label="Help and privacy">
          <a href="mailto:leaseguard.testing@gmail.com">Help &amp; support</a>
          <Link
            href="/privacy-policy"
            target={accountPath === '/invite/accept' ? '_blank' : undefined}
            rel={accountPath === '/invite/accept' ? 'noopener' : undefined}
          >
            Privacy policy
          </Link>
        </nav>
      </footer>
    </div>
  );
}

export function AccountPrivacy() {
  return (
    <article className="dw-account-policy">
      <h1>Privacy policy</h1>
      <p>{INTRO}</p>
      {SECTIONS.map(section => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.paragraphs?.map(p => (
            <p key={p}>{p}</p>
          ))}
          {section.bullets?.length ? (
            <ul>
              {section.bullets.map(item => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </article>
  );
}
