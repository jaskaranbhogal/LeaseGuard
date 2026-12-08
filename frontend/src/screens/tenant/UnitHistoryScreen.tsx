import { useCallback, useState } from 'react';
import { Platform, Text } from 'react-native';
import {
  useFocusEffect,
  type CompositeScreenProps,
} from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type {
  TenantStackParamList,
  TenantTabParamList,
} from '../../navigation/types';
import { useTenantDemo } from '../../context/TenantDemoContext';
import { useLayout } from '../../theme/ThemeProvider';
import { getApprovedBaseline } from '../../services/baselineService';
import { openDocuments } from '../../navigation/openDocuments';
import ActionButton from '../../components/ActionButton';
import MobileHistory, {
  type HistoryBaseline,
} from '../../components/MobileHistory';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TenantTabParamList, 'History'>,
  NativeStackScreenProps<TenantStackParamList>
>;
export default function UnitHistoryScreen({ navigation }: Props) {
  const { unit } = useTenantDemo();
  const layout = useLayout();
  const unitId = unit?.unitId;
  const [baseline, setBaseline] = useState<HistoryBaseline>();
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setError('');
    if (!unitId) return;
    try {
      const record = await getApprovedBaseline(unitId);
      setBaseline(
        record
          ? {
              unitId,
              title: `${record.property} · Unit ${record.unit}`,
              at: record.approved_at,
              photos: record.photos.length,
            }
          : undefined,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }, [unitId]);
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  return (
    <ScreenContainer>
      <ScreenTitle
        title="My unit history"
        subtitle="A shared condition record since move-in."
      />
      {!!error && (
        <Text accessibilityRole="alert" style={layout.error}>
          {error}
        </Text>
      )}
      {!!error && (
        <ActionButton
          title="Retry baseline"
          variant="secondary"
          onPress={refresh}
        />
      )}
      <MobileHistory
        baselines={baseline && baseline.unitId === unitId ? [baseline] : []}
        openBaseline={id =>
          navigation.navigate('TenantBaseline', { unitId: id })
        }
        openInspection={inspectionId =>
          navigation.navigate('GuidedInspection', { inspectionId })
        }
        openMaintenance={(requestId, draft) =>
          draft
            ? navigation.navigate('ReportMaintenance', { draftId: requestId })
            : navigation.navigate('MaintenanceDetail', { requestId })
        }
      />
      <ActionButton
        title="Back to dashboard"
        variant="secondary"
        onPress={() => navigation.navigate('Home')}
      />
      <ActionButton
        title="Documents"
        variant="secondary"
        onPress={() =>
          Platform.OS === 'web'
            ? openDocuments('tenant')
            : navigation.navigate('Documents')
        }
      />
    </ScreenContainer>
  );
}
