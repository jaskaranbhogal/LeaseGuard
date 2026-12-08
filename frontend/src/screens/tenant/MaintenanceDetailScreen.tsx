import { themedStyles, useLayout } from '../../theme/ThemeProvider';
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { TenantStackParamList } from '../../navigation/types';
import ScreenTitle from '../../components/ScreenTitle';
import ActionButton from '../../components/ActionButton';
import { MaintenanceRecord } from '../../components/MaintenanceRecords';

type Props = NativeStackScreenProps<TenantStackParamList, 'MaintenanceDetail'>;
export default function MaintenanceDetailScreen({ route, navigation }: Props) {
  const styles = useStyles();
  const layout = useLayout();
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={layout.content}>
        <ScreenTitle
          title="Maintenance request"
          onBack={() => navigation.replace('TenantTabs', { screen: 'History' })}
        />
        <MaintenanceRecord
          id={route.params.requestId}
          onResume={() =>
            navigation.replace('ReportMaintenance', {
              draftId: route.params.requestId,
            })
          }
        />
        <ActionButton
          title="Back to my requests"
          variant="secondary"
          onPress={() => navigation.replace('TenantTabs', { screen: 'History' })}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
}));
