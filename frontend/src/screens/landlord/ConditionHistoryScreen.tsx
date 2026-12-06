import InspectionDocuments from '../../components/InspectionDocuments';
import UnitActivity from '../../components/UnitActivity';
import React from 'react';
import { StyleSheet } from 'react-native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { LandlordTabParamList } from '../../navigation/types';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import GuidedRecords from '../../components/GuidedRecords';
import { MaintenanceRecords } from '../../components/MaintenanceRecords';
export default function ConditionHistoryScreen({
  navigation,
}: BottomTabScreenProps<LandlordTabParamList, 'History'>) {
  return (
    <ScreenContainer style={styles.container}>
      <ScreenTitle
        title="Condition history"
        subtitle="Review inspection evidence and maintenance records."
      />
      <UnitActivity
        inspection={inspectionId =>
          navigation.navigate('HomeStack', {
            screen: 'AIInspectionReview',
            params: { inspectionId },
          })
        }
        maintenance={requestId =>
          navigation.navigate('HomeStack', {
            screen: 'SavedMaintenanceDetail',
            params: { requestId },
          })
        }
      />
      <InspectionDocuments reportsOnly />
      <GuidedRecords
        onOpen={inspectionId =>
          navigation.navigate('HomeStack', {
            screen: 'AIInspectionReview',
            params: { inspectionId },
          })
        }
      />
      <MaintenanceRecords
        onOpen={requestId =>
          navigation.navigate('HomeStack', {
            screen: 'SavedMaintenanceDetail',
            params: { requestId },
          })
        }
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: 28, paddingBottom: 96, gap: 18 },
});
