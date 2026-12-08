import { themedStyles } from '../theme/ThemeProvider';
import { useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageProps,
} from 'react-native';
import { API_BASE_URL, authorizedFetch } from '../services/api.web';
import { subscribeToFirebaseAuth } from '../services/firebaseAuthService.web';

// Evidence stays behind the existing authenticated API. Failed delivery is visible.
export default function EvidenceImage({
  source,
  style,
  accessibilityLabel = 'Evidence photo',
  ...props
}: ImageProps) {
  const styles = useStyles();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const uri =
    source && typeof source === 'object' && 'uri' in source
      ? source.uri
      : undefined;
  const [privateUri, setPrivateUri] = useState<string>();
  const isPrivate = Boolean(uri?.startsWith(API_BASE_URL + '/'));
  useEffect(() => {
    setFailed(false);
    setPrivateUri(undefined);
    if (!isPrivate || !uri) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    const unsubscribe = subscribeToFirebaseAuth(user => {
      if (!user) {
        setPrivateUri(undefined);
        controller.abort();
      }
    });
    authorizedFetch(uri.slice(API_BASE_URL.length), {
      signal: controller.signal,
    })
      .then(async response => {
        if (!response.ok) throw new Error('Photo unavailable');
        const blob = await response.blob();
        if (!controller.signal.aborted) {
          objectUrl = URL.createObjectURL(blob);
          setPrivateUri(objectUrl);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      unsubscribe();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [uri, isPrivate, attempt]);
  return (
    <View style={[styles.frame, style]}>
      <Image
        {...props}
        key={`${uri}-${attempt}`}
        source={isPrivate ? { uri: privateUri } : source}
        accessibilityLabel={accessibilityLabel}
        resizeMode="contain"
        style={StyleSheet.absoluteFill}
        onError={() => setFailed(true)}
      />
      {failed && (
        <View style={styles.message}>
          <Text style={styles.text}>Photo unavailable</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Retry ${accessibilityLabel}`}
            style={styles.retry}
            onPress={() => {
              setFailed(false);
              setAttempt(n => n + 1);
            }}
          >
            <Text style={styles.link}>Retry photo</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  frame: {
    overflow: 'hidden',
    backgroundColor: colors.readOnly,
    borderRadius: 12,
  },
  message: {
    ...StyleSheet.absoluteFill,
    padding: 8,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.readOnly,
  },
  text: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    textAlign: 'center',
  },
  retry: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  link: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.brand,
    fontWeight: '600',
  },
}));
