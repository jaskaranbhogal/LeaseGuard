import { navigateWeb } from './browserLocation.web';

export function openDocuments(role: 'landlord' | 'tenant') {
  navigateWeb(`/${role}/documents?compact=1`);
}
