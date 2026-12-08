import { useSyncExternalStore, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';

const navigationEvent = 'leaseguard:navigation';
let navigatorEntry = 0;

export function notifyBrowserNavigation() {
  window.dispatchEvent(new Event(navigationEvent));
}

export function navigateWeb(href: string, replace = false) {
  const url = new URL(href, window.location.href);
  if (url.href === window.location.href) return;

  // A fresh React Navigation container reads the URL when an app link enters
  // one of its screens. Its own screen actions still use its normal linking.
  ++navigatorEntry;
  if (replace) window.history.replaceState(null, '', url);
  else window.history.pushState(null, '', url);
  notifyBrowserNavigation();
  if (!replace) window.scrollTo(0, 0);
}

export function isInternalLinkClick(event: MouseEvent<HTMLAnchorElement>) {
  const link = event.currentTarget;
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    !link.hasAttribute('download') &&
    (!link.target || link.target.toLowerCase() === '_self') &&
    link.origin === window.location.origin &&
    !link.hash &&
    link.pathname !== '/invite/accept'
  );
}

function subscribe(listener: () => void) {
  // Select the surface before the previous React Navigation container can
  // process a history entry that belongs to the desktop workspace.
  const onPopState = () => flushSync(listener);
  window.addEventListener(navigationEvent, listener);
  window.addEventListener('popstate', onPopState, true);
  return () => {
    window.removeEventListener(navigationEvent, listener);
    window.removeEventListener('popstate', onPopState, true);
  };
}

function getLocation() {
  return window.location.pathname + window.location.search;
}

function getNavigatorEntry() {
  return navigatorEntry;
}

export function useBrowserLocation() {
  const location = useSyncExternalStore(subscribe, getLocation);
  const entry = useSyncExternalStore(subscribe, getNavigatorEntry);
  const url = new URL(window.location.origin + location);
  return { path: url.pathname, search: url.search, entry };
}
