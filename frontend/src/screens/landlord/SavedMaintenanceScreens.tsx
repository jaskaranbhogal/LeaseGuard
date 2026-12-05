import { themedStyles, useLayout } from '../../theme/ThemeProvider';
import Professionals from '../../maps/Professionals';
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { LandlordStackParamList } from '../../navigation/types';
import ScreenTitle from '../../components/ScreenTitle';
import Button from '../../components/Button';
import {
  MaintenanceRecord,
  MaintenanceRecords,
} from '../../components/MaintenanceRecords';

export function SavedMaintenanceList({
  navigation,
}: NativeStackScreenProps<LandlordStackParamList, 'MaintenanceRequests'>) {
  const styles = useStyles();
  const layout = useLayout();
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={[layout.content, styles.content]}>
        <ScreenTitle
          title="Maintenance requests"
          subtitle="Review repair requests and their saved evidence."
          onBack={() => navigation.goBack()}
        />
        <MaintenanceRecords
          onOpen={id =>
            navigation.navigate('SavedMaintenanceDetail', { requestId: id })
          }
        />
        <Button
          title="Back"
          variant="outline"
          onPress={() => navigation.goBack()}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
export function SavedMaintenanceDetail({
  route,
  navigation,
}: NativeStackScreenProps<LandlordStackParamList, 'SavedMaintenanceDetail'>) {
  const styles = useStyles();
  const layout = useLayout();
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={[layout.content, styles.content]}>
        <ScreenTitle
          title="Maintenance request"
          onBack={() => navigation.goBack()}
        />
        <MaintenanceRecord id={route.params.requestId} landlord />
        <Button
          title="Find nearby professionals"
          onPress={() =>
            navigation.navigate('FindProfessionals', {
              requestId: route.params.requestId,
            })
          }
        />
        <Button
          title="Back"
          variant="outline"
          onPress={() => navigation.goBack()}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
const useStyles = themedStyles(colors =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { gap: 16 },
  }),
);

export function FindProfessionals({
  route,
  navigation,
}: NativeStackScreenProps<LandlordStackParamList, 'FindProfessionals'>) {
  const styles = useStyles();
  const layout = useLayout();
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={layout.content}>
        <ScreenTitle title="Find professionals" onBack={navigation.goBack} />
        <Professionals id={route.params.requestId} />
      </ScrollView>
    </SafeAreaView>
  );
}
