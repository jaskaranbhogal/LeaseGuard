import { useState } from 'react';
import { useAuth } from '../../src/context/AuthContext';
import { AccountPrivacy } from './Account';
import {
  Badge,
  Button,
  Confirm,
  Feedback,
  Link,
  Title,
  label,
  useAction,
} from './ui';
import './settings.css';

const notificationOptions = [
  ['Inspection reminders', 'Upcoming inspections and deadline reminders.'],
  ['Maintenance updates', 'Changes to the status of a maintenance request.'],
  ['AI / severity alerts', 'Updates when a photo comparison needs review.'],
];

export function Settings({
  role,
  route,
}: {
  role: 'landlord' | 'tenant';
  route: string;
}) {
  const { user, signOut } = useAuth();
  const action = useAction();
  const [confirming, setConfirming] = useState(false);
  const section = route === '/settings' ? 'profile' : route.split('/').at(-1);
  const base = `/${role}/settings`;
  const links = [
    ['profile', role === 'tenant' ? 'Profile & account' : 'Profile', base],
    ['notifications', 'Notifications', `${base}/notifications`],
    ['security', 'Privacy & security', `${base}/security`],
    ['help', 'Help & support', `${base}/help`],
  ];
  return (
    <>
      <Title
        title="Settings"
        description="Manage your LeaseGuard account and find support."
      />
      <div className={`dw-settings dw-settings-${role}`}>
        <nav className="dw-settings-nav" aria-label="Settings sections">
          {links.map(([key, name, href]) => (
            <Link
              href={href}
              key={key}
              aria-current={
                key === (section === 'privacy' ? 'security' : section)
                  ? 'page'
                  : undefined
              }
            >
              {name}
            </Link>
          ))}
        </nav>
        <div className="dw-settings-content">
          <Feedback error={action.error} />
          {section === 'profile' ? (
            <section className="dw-panel">
              <h2>Profile</h2>
              <p className="dw-muted">
                These are your current account details. Profile editing is
                currently unavailable.
              </p>
              <div className="dw-profile-fields">
                <label>
                  Full name
                  <input readOnly value={user?.name || 'Not set'} />
                </label>
                <label>
                  Email
                  <input readOnly value={user?.email || 'Not set'} />
                </label>
                <p className="dw-setting-row">
                  <span>Role</span>
                  <Badge value={role} />
                </p>
              </div>
            </section>
          ) : section === 'privacy' ? (
            <section className="dw-panel">
              <Link href={`${base}/security`}>
                Back to privacy &amp; security
              </Link>
              <AccountPrivacy />
            </section>
          ) : section === 'security' ? (
            <section className="dw-panel">
              <h2>Privacy &amp; security</h2>
              <dl className="dw-settings-details">
                <dt>Photo evidence</dt>
                <dd>
                  Evidence is stored privately for authorized unit tenants,
                  property managers and application services.
                </dd>
                <dt>Consent and data handling</dt>
                <dd>
                  LeaseGuard records your acknowledgment of the privacy policy
                  and preserves inspection evidence for historical review.
                </dd>
                <dt>Camera permissions</dt>
                <dd>
                  To manage access, open the site permissions in your browser’s
                  address bar.
                </dd>
              </dl>
              <Link button href={`${base}/privacy`}>
                Read privacy policy
              </Link>
            </section>
          ) : section === 'help' ? (
            <section className="dw-panel">
              <h2>Help &amp; support</h2>
              <div className="dw-help">
                <details>
                  <summary>Where are my account details?</summary>
                  <p>
                    Open <Link href={`${base}/profile`}>Profile</Link> to see
                    your name, email, and role.
                  </p>
                </details>
                <details>
                  <summary>Why do notification preferences reset?</summary>
                  <p>
                    Notification preferences are a preview. They reset when you
                    leave Settings.
                  </p>
                </details>
                <details>
                  <summary>How do I manage camera access?</summary>
                  <p>
                    Use the site permissions menu next to your browser’s address
                    bar.
                  </p>
                </details>
              </div>
              <a
                className="dw-button"
                href="mailto:leaseguard.testing@gmail.com"
              >
                Email support
              </a>
            </section>
          ) : (
            <section className="dw-panel">
              <h2>Notification preferences</h2>
              <p className="dw-muted">
                This is a preview. Preferences reset when you leave Settings.
                Email and push notifications aren’t available.
              </p>
              {notificationOptions.map(([name, description]) => (
                <label className="dw-setting-row" key={name}>
                  <span>
                    <strong>{name}</strong>
                    <small>{description}</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label={name}
                    defaultChecked
                  />
                </label>
              ))}
            </section>
          )}
        </div>
        <aside className="dw-panel dw-settings-session">
          <div>
            <h2>Privacy &amp; security</h2>
            <p className="dw-muted">
              Review how LeaseGuard handles rental records and inspection
              photos.
            </p>
          </div>
          <Link button href={`${base}/privacy`}>
            Privacy policy
          </Link>
          <div className="dw-session-details">
            <h3>Session</h3>
            <p className="dw-muted">
              Signed in as {user?.email || label(role)}.
            </p>
          </div>
          <Button
            danger
            disabled={action.busy}
            onClick={() => setConfirming(true)}
          >
            Sign out
          </Button>
        </aside>
      </div>
      {confirming && (
        <Confirm
          title="Sign out?"
          message="Sign out of LeaseGuard on this browser."
          action="Sign out"
          danger
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            action.run(signOut);
          }}
        />
      )}
    </>
  );
}
