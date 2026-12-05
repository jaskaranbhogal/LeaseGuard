export function readBrowser(surface: 'mobile' | 'desktop') {
  try {
    return localStorage.getItem(`leaseguard.${surface}Theme`);
  } catch {
    return null;
  }
}
export function writeBrowser(surface: 'mobile' | 'desktop', value: string) {
  try {
    localStorage.setItem(`leaseguard.${surface}Theme`, value);
  } catch {}
}

export function useDesktopSurface(width: number) {
  if (new URLSearchParams(window.location.search).get('compact') === '1')
    return false;
  if (width >= 760) return true;
  const path = window.location.pathname;
  // Properties and its edit form have compact screens; other desktop-only links still open.
  if (/^\/landlord\/properties(?:\/[^/]+\/edit)?\/?$/.test(path)) return false;
  return /^(?:\/landlord\/(?:properties|tenants|inspections|review|documents)|\/tenant\/(?:unit|documents))(?:\/|$)/.test(path);
}
