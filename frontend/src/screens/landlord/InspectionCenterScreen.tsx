import { Pressable, Text } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { LandlordStackParamList } from '../../navigation/types';
import { useLayout } from '../../theme/ThemeProvider';
import { useLandlordDemo } from '../../context/LandlordDemoContext';
import ActionButton from '../../components/ActionButton';
import GuidedRecords from '../../components/GuidedRecords';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';

export default function InspectionCenterScreen({
  navigation,
}: NativeStackScreenProps<LandlordStackParamList, 'InspectionCenter'>) {
  const layout = useLayout();
  const { properties } = useLandlordDemo();
  const property = properties.find(item =>
    item.units.some(unit => !unit.baselineRecordedOn),
  );
  const unit = property?.units.find(item => !item.baselineRecordedOn);
  const actions = [
    {
      title: 'Create move-in baseline',
      detail: 'Capture an approved record before move-in.',
      open: () => navigation.navigate('MoveInBaseline'),
    },
    {
      title: 'Review inspections',
      detail: 'Review submitted photos and AI findings.',
      open: () => navigation.navigate('AIInspectionReview'),
    },
    {
      title: 'In-person appointments',
      detail: 'Offer times and confirm tenant availability.',
      open: () => navigation.navigate('Appointments'),
    },
  ];

  return (
    <ScreenContainer>
      <ScreenTitle
        title="Inspections"
        subtitle="Schedule visits and review condition records."
        onBack={navigation.goBack}
      />
      <ActionButton
        title="Schedule inspection"
        onPress={() => navigation.navigate('ScheduleInspection')}
      />
      {actions.map(action => (
        <Pressable
          key={action.title}
          accessibilityRole="button"
          onPress={action.open}
          style={layout.card}
        >
          <Text style={layout.sectionTitle}>{action.title}</Text>
          <Text style={layout.muted}>{action.detail}</Text>
        </Pressable>
      ))}
      {property && unit && (
        <ActionButton
          title="Record move-in baseline"
          variant="secondary"
          onPress={() =>
            navigation.navigate('MoveInTour', {
              propertyId: property.id,
              unitId: unit.id,
            })
          }
        />
      )}
      <GuidedRecords
        onOpen={inspectionId =>
          navigation.navigate('AIInspectionReview', { inspectionId })
        }
      />
    </ScreenContainer>
  );
}
