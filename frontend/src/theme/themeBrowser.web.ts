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
  return (
    width >= 760 ||
    /^(?:\/landlord\/(?:properties|tenants|inspections|review|documents)|\/tenant\/(?:unit|documents))(?:\/|$)/.test(
      window.location.pathname,
    )
  );
}
