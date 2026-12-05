/* eslint-env browser */
try {
  const compactProperty = /^\/landlord\/properties(?:\/[^/]+\/edit)?\/?$/.test(location.pathname);
  const desktopLink = /^(?:\/landlord\/(?:properties|tenants|inspections|review|documents)|\/tenant\/(?:unit|documents))(?:\/|$)/.test(location.pathname);
  const desktop = new URLSearchParams(location.search).get('compact') !== '1' &&
    (matchMedia('(min-width: 760px)').matches || (!compactProperty && desktopLink));
  if (localStorage.getItem('leaseguard.' + (desktop ? 'desktop' : 'mobile') + 'Theme') === 'dark') {
    document.documentElement.dataset.theme = 'dark';
    document.documentElement.style.colorScheme = 'dark';
    document.documentElement.style.backgroundColor = desktop ? '#0D1620' : '#101722';
  }
} catch {}
