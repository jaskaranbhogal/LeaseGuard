import InspectionDocuments from '../../components/InspectionDocuments';
import UnitActivity from '../../components/UnitActivity';
import React from 'react';
import { StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { TenantStackParamList } from '../../navigation/types';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import Button from '../../components/Button';
import GuidedRecords from '../../components/GuidedRecords';
import { MaintenanceRecords } from '../../components/MaintenanceRecords';
export default function UnitHistoryScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<TenantStackParamList, 'History'>>();
  const goHome = () =>
    navigation.reset({
      index: 0,
      routes: [{ name: 'TenantTabs', params: { screen: 'Home' } }],
    });
  return (
    <ScreenContainer style={styles.content}>
      <ScreenTitle
        title="Unit history"
        subtitle="A shared condition record since move-in."
        onBack={goHome}
      />
      <UnitActivity
        inspection={inspectionId =>
          navigation.navigate('GuidedInspection', { inspectionId })
        }
        maintenance={requestId =>
          navigation.navigate('MaintenanceDetail', { requestId })
        }
      />
      <InspectionDocuments reportsOnly />
      <GuidedRecords
        tenant
        onOpen={inspectionId =>
          navigation.navigate('GuidedInspection', { inspectionId })
        }
      />
      <MaintenanceRecords
        onOpen={requestId =>
          navigation.navigate('MaintenanceDetail', { requestId })
        }
        onResume={draftId =>
          navigation.navigate('ReportMaintenance', { draftId })
        }
      />
      <Button title="Back to dashboard" variant="outline" onPress={goHome} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({ content: { gap: 18 } });
