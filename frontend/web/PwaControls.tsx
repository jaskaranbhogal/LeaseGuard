/* eslint-disable no-void */
import React, { useEffect, useState } from 'react';

type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export default function PwaControls() {
  const [online, setOnline] = useState(navigator.onLine);
  const [install, setInstall] = useState<InstallEvent>();
  const [waiting, setWaiting] = useState<ServiceWorker>();
  const [standalone, setStandalone] = useState(
    matchMedia('(display-mode: standalone)').matches,
  );
  useEffect(() => {
    const connection = () => setOnline(navigator.onLine);
    const offered = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallEvent);
    };
    const installed = () => {
      setStandalone(true);
      setInstall(undefined);
    };
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    window.addEventListener('beforeinstallprompt', offered);
    window.addEventListener('appinstalled', installed);
    let stopped = false;
    let registration: ServiceWorkerRegistration | undefined;
    const check = () => {
      void registration?.update().catch(() => {});
    };
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then(value => {
          if (stopped) return;
          registration = value;
          if (value.waiting) setWaiting(value.waiting);
          value.addEventListener('updatefound', () => {
            const worker = value.installing;
            worker?.addEventListener('statechange', () => {
              if (
                !stopped &&
                worker.state === 'installed' &&
                navigator.serviceWorker.controller
              ) {
                setWaiting(value.waiting || worker);
              }
            });
          });
        })
        .catch(() => {
          /* Online application remains usable without installation. */
        });
      window.addEventListener('focus', check);
    }
    return () => {
      stopped = true;
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      window.removeEventListener('beforeinstallprompt', offered);
      window.removeEventListener('appinstalled', installed);
      window.removeEventListener('focus', check);
    };
  }, []);
  const update = () => {
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => location.reload(),
      { once: true },
    );
    waiting?.postMessage({ type: 'ACTIVATE_UPDATE' });
  };
  return (
    <>
      {!online && (
        <div className="pwa-status" role="status">
          Connection unavailable. Reconnect before saving or uploading. Only
          progress saved to the server is synchronized.
        </div>
      )}
      {waiting && (
        <div className="pwa-status" role="status">
          An update is ready. Save your draft first.{' '}
          <button onClick={update}>Update now</button>
        </div>
      )}
      {!standalone && (
        <details className="pwa-install">
          <summary>Install app</summary>
          {install ? (
            <button
              onClick={() => {
                void install
                  .prompt()
                  .then(() => install.userChoice)
                  .finally(() => setInstall(undefined));
              }}
            >
              Install LeaseGuard
            </button>
          ) : (
            <p>
              iPhone: Safari → Share → Add to Home Screen.
              <br />
              Android/desktop: browser menu → Install app or Add to Home screen.
            </p>
          )}
          <p>
            An internet connection is required for private records and
            photographs.
          </p>
        </details>
      )}
    </>
  );
}
