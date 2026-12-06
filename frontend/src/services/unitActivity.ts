import type { GuidedInspection } from './guidedInspectionService';
import type { DocumentRow } from './documentService';
import type { MaintenanceRequest } from './maintenanceService';

const inspectionActions: Record<string, string> = {
  assigned: 'Inspection scheduled',
  submitted: 'Inspection submitted',
  'retake-requested': 'Inspection retake requested',
  'review-completed': 'Inspection review completed',
  'baseline-approved': 'Move-in baseline approved',
};
const maintenanceStatuses: Record<string, string> = {
  submitted: 'Maintenance request submitted',
  'in-review': 'Maintenance request in review',
  'in-progress': 'Maintenance work in progress',
  resolved: 'Maintenance request resolved',
};
export function unitActivity(
  inspections: GuidedInspection[],
  requests: MaintenanceRequest[],
  documents: DocumentRow[],
  unit = '',
) {
  const events = [
    ...inspections
      .filter(item => !unit || item.unit_id === unit)
      .flatMap(item =>
        (item.activity || [])
          .filter(event => inspectionActions[event.action])
          .map(event => ({
            id: item.id,
            kind: 'inspection' as const,
            title: inspectionActions[event.action],
            when: event.at,
            description: `${item.property} · ${item.unit} · ${item.inspection_type} inspection`,
          })),
      ),
    ...requests
      .filter(item => !unit || item.unit_id === unit)
      .flatMap(item =>
        (item.history || [])
          .filter(event => maintenanceStatuses[event.status])
          .map(event => ({
            id: item.id,
            kind: 'maintenance' as const,
            title: maintenanceStatuses[event.status],
            when: event.at,
            description: `${item.property} · ${item.unit} · ${item.area}`,
          })),
      ),
    ...documents
      .filter(
        item =>
          item.kind === 'inspection-report' && (!unit || item.unit_id === unit),
      )
      .map(item => ({
        id: item.inspection_id || item.id,
        kind: 'report' as const,
        title: 'Inspection report available',
        when: item.created_at,
        description: `${item.property} · ${item.unit}`,
      })),
  ];
  const keyed = events.map(event => ({
    ...event,
    key: [event.kind, event.id, event.title, event.when].join(':'),
  }));
  return [...new Map(keyed.map(event => [event.key, event])).values()].sort(
    (first, second) => Date.parse(second.when) - Date.parse(first.when),
  );
}
