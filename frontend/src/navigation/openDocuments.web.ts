export function openDocuments(role: 'landlord' | 'tenant') {
  window.location.assign(`/${role}/documents?compact=1`);
}
