import { useState } from 'react';
import { Platform } from 'react-native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { LandlordTabParamList } from '../../navigation/types';
import {
  useLandlordDemo,
  useRefreshProperties,
} from '../../context/LandlordDemoContext';
import { openDocuments } from '../../navigation/openDocuments';
import ActionButton from '../../components/ActionButton';
import MobileHistory from '../../components/MobileHistory';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import SelectionMenu from '../../components/SelectionMenu';

export default function ConditionHistoryScreen({
  navigation,
}: BottomTabScreenProps<LandlordTabParamList, 'History'>) {
  const { properties } = useLandlordDemo();
  useRefreshProperties();
  const [selection, select] = useState('');
  const options = [
    { value: '', label: 'All properties' },
    ...properties.flatMap(property => [
      { value: property.id, label: property.street },
      ...property.units.map(unit => ({
        value: unit.id,
        label: `Unit ${unit.name} · ${property.street}`,
        inset: true,
      })),
    ]),
  ];
  const property = properties.find(item => item.id === selection);
  const current = options.some(item => item.value === selection)
    ? selection
    : '';
  const units = current
    ? new Set(property ? property.units.map(unit => unit.id) : [current])
    : undefined;
  const baselines = properties.flatMap(item =>
    item.units.flatMap(unit =>
      unit.baselineRecordedOn
        ? [
            {
              unitId: unit.id,
              title: `${item.street} · Unit ${unit.name}`,
              at: unit.baselineRecordedOn,
              photos: unit.baselinePhotoCount,
            },
          ]
        : [],
    ),
  );

  return (
    <ScreenContainer>
      <ScreenTitle
        title="Condition history"
        subtitle="Inspections, baseline evidence and repairs."
        right={
          <ActionButton
            compact
            title="Documents"
            variant="secondary"
            onPress={() =>
              Platform.OS === 'web'
                ? openDocuments('landlord')
                : navigation.navigate('HomeStack', { screen: 'Documents' })
            }
          />
        }
      />
      <SelectionMenu
        label="Property / unit"
        options={options}
        value={current}
        onChange={select}
      />
      <MobileHistory
        units={units}
        baselines={baselines}
        openBaseline={unitId =>
          navigation.navigate('HomeStack', {
            screen: 'MoveInBaseline',
            params: { unitId },
          })
        }
        openInspection={inspectionId =>
          navigation.navigate('HomeStack', {
            screen: 'AIInspectionReview',
            params: { inspectionId },
          })
        }
        openMaintenance={requestId =>
          navigation.navigate('HomeStack', {
            screen: 'SavedMaintenanceDetail',
            params: { requestId },
          })
        }
      />
    </ScreenContainer>
  );
}
