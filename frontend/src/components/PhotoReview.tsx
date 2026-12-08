import { themedStyles, useLayout } from '../theme/ThemeProvider';
import React, { useEffect, useState } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import ActionButton from './ActionButton';
import EvidenceImage from './EvidenceImage';
import Field from './Field';
import ScreenTitle from './ScreenTitle';
import { typography } from '../theme/typography';
import {
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { OrientedPhotoAsset } from '../services/photoAsset';

export default function PhotoReview({
  asset,
  remaining,
  onAccept,
  onDiscard,
  step,
  baselineUri,
  withNote = false,
  saving = false,
  error,
}: {
  asset?: OrientedPhotoAsset;
  remaining: number;
  onAccept: (asset: OrientedPhotoAsset, note: string) => void;
  onDiscard: () => void;
  step?: string;
  baselineUri?: string;
  withNote?: boolean;
  saving?: boolean;
  error?: string;
}) {
  const styles = useStyles();
  const layout = useLayout();
  const [note, setNote] = useState('');
  const [rotation, setRotation] = useState(0);
  useEffect(() => {
    setNote('');
    setRotation(asset?.rotation ?? 0);
  }, [asset]);
  return (
    <Modal
      visible={!!asset}
      onRequestClose={() => { if (!saving) onDiscard(); }}
      animationType={Platform.OS === 'web' ? 'none' : 'slide'}
    >
      <SafeAreaProvider>
        <SafeAreaView style={styles.container}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={layout.content}
            testID={Platform.OS === 'web' ? 'web-photo-review' : undefined}
          >
            <View tabIndex={Platform.OS === 'web' ? -1 : undefined}>
              <ScreenTitle
                title="Review photo"
                subtitle={step || `${remaining} remaining`}
              />
            </View>
            {baselineUri && asset?.uri ? (
              <>
                <View style={styles.pair}>
                  <View style={styles.side}>
                    <EvidenceImage
                      source={{ uri: baselineUri }}
                      style={styles.tile}
                      accessibilityLabel="Baseline photo"
                    />
                    <Text style={styles.caption}>Baseline</Text>
                  </View>
                  <View style={styles.side}>
                    <RotatedPreview
                      uri={asset.uri}
                      rotation={rotation}
                      style={styles.tile}
                      label="Your photo"
                    />
                    <Text style={styles.caption}>Your photo • Today</Text>
                  </View>
                </View>
                <View style={layout.card}>
                  <Text style={styles.cardTitle}>
                    Same view as your baseline?
                  </Text>
                  <Text style={layout.muted}>
                    If the angle or distance is off, retake it so the comparison
                    stays fair.
                  </Text>
                </View>
              </>
            ) : (
              <>
                <Text style={layout.muted}>
                  Check that the area is clear and in focus before accepting.
                  Accepting uploads this photo to your saved draft.
                </Text>
                {asset?.uri && <RotatedPreview uri={asset.uri} rotation={rotation}
                  style={[styles.tile, styles.single]} label="Captured photo" />}
              </>
            )}
            {withNote && (
              <Field
                label="Anything to point out? (optional)"
                placeholder="For example: the faucet started dripping last week."
                value={note}
                onChangeText={setNote}
                multiline
                maxLength={1200}
              />
            )}
            <View style={styles.actions}>
              {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
              <ActionButton
                title="Rotate photo 90°"
                variant="secondary"
                disabled={saving}
                onPress={() => setRotation(angle => (angle + 90) % 360)}
              />
              <ActionButton
                title={withNote ? 'Use this photo' : 'Accept photo'}
                loading={saving}
                onPress={() => { if (asset) onAccept({ ...asset, rotation }, note); }}
              />
              <ActionButton
                title={withNote ? 'Retake' : 'Discard / retake'}
                variant="secondary"
                disabled={saving}
                onPress={onDiscard}
              />
            </View>
            {withNote && remaining > 0 && (
              <Text style={styles.footnote}>
                You'll review all your photos before you submit.
              </Text>
            )}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function RotatedPreview({ uri, rotation, style, label }: {
  uri: string;
  rotation: number;
  style: StyleProp<ViewStyle>;
  label: string;
}) {
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const sideways = rotation % 180 !== 0;
  return (
    <View style={[style, previewStyles.frame]}
      onLayout={({ nativeEvent: { layout: { width, height } } }) => setFrame({ width, height })}>
      <Image source={{ uri }} resizeMode="contain" accessibilityLabel={label}
        style={[previewStyles.image, sideways && {
          width: frame.height,
          height: frame.width,
        }, {
          transform: [{ rotate: `${rotation}deg` }],
        }]}
      />
    </View>
  );
}
const previewStyles = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%', flexShrink: 0 },
});
const useStyles = themedStyles((colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  pair: { flexDirection: 'row', gap: 10 },
  side: { flex: 1, gap: 6 },
  tile: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: 16,
    backgroundColor: colors.readOnly,
    overflow: 'hidden',
  },
  caption: { fontSize: 12, color: colors.muted },
  single: { height: 340, aspectRatio: undefined },
  cardTitle: {
    fontSize: 15,
    fontWeight: typography.semibold,
    color: colors.ink,
  },
  actions: {
    gap: 12,
  },
  footnote: { fontSize: 12, color: colors.muted, textAlign: 'center' },
  error: { color: colors.error },
}));
