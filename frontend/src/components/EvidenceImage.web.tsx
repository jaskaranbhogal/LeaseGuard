import { themedStyles, useColors } from '../theme/ThemeProvider';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageProps,
} from 'react-native';
import { API_BASE_URL, authorizedFetch } from '../services/api.web';
import {
  currentFirebaseUser,
  subscribeToFirebaseAuth,
} from '../services/firebaseAuthService.web';
import { photoMimeType } from '../services/photoCompression.web';

// Evidence stays behind the existing authenticated API. Failed delivery is visible.
export default function EvidenceImage({
  source,
  style,
  accessibilityLabel = 'Evidence photo',
  ...props
}: ImageProps) {
  const styles = useStyles();
  const [attempt, setAttempt] = useState(0);
  const uri =
    source && typeof source === 'object' && 'uri' in source
      ? source.uri
      : undefined;
  const privatePath = uri?.startsWith(API_BASE_URL + '/')
    ? uri.slice(API_BASE_URL.length)
    : undefined;
  return (
    <View style={[styles.frame, style]}>
      <EvidencePhoto
        key={JSON.stringify([uri ?? (typeof source === 'number' ? source : null), attempt])}
        {...props}
        source={source}
        privatePath={privatePath}
        accessibilityLabel={accessibilityLabel}
        onRetry={() => setAttempt(n => n + 1)}
      />
    </View>
  );
}

function EvidencePhoto({
  source,
  privatePath,
  accessibilityLabel,
  onRetry,
  onLoad,
  onError,
  ...props
}: ImageProps & {
  privatePath?: string;
  accessibilityLabel: string;
  onRetry: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const [status, setStatus] = useState(privatePath ? 'loading' : 'ready');
  const [privateUri, setPrivateUri] = useState<string>();
  const objectUrl = useRef<string | undefined>(undefined);
  const release = useCallback(() => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = undefined;
  }, []);

  useEffect(() => {
    if (!privatePath) return;
    const uid = currentFirebaseUser()?.uid;
    if (!uid) {
      setStatus('failed');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const unsubscribe = subscribeToFirebaseAuth(firebaseUser => {
      if (!signal.aborted && firebaseUser?.uid !== uid) {
        controller.abort();
        release();
        setPrivateUri(undefined);
        setStatus('failed');
      }
    });
    authorizedFetch(privatePath, { signal })
      .then(async response => {
        if (!response.ok) throw new Error('Photo request failed.');
        const blob = await response.blob();
        const type = await photoMimeType(blob);
        if (signal.aborted || currentFirebaseUser()?.uid !== uid) return;
        if (type !== 'image/jpeg' && type !== 'image/png')
          throw new Error('The photo response did not contain image data.');
        objectUrl.current = URL.createObjectURL(blob.slice(0, blob.size, type));
        setPrivateUri(objectUrl.current);
      })
      .catch(() => {
        if (!signal.aborted) setStatus('failed');
      });
    return () => {
      controller.abort();
      unsubscribe();
      release();
    };
  }, [privatePath, release]);

  return (
    <>
      {(!privatePath || privateUri) && (
        <Image
          {...props}
          source={privatePath ? { uri: privateUri } : source}
          accessibilityLabel={accessibilityLabel}
          resizeMode="contain"
          style={StyleSheet.absoluteFill}
          onLoad={event => {
            if (privatePath && privateUri !== objectUrl.current) return;
            setStatus('ready');
            onLoad?.(event);
          }}
          onError={event => {
            if (privatePath && privateUri !== objectUrl.current) return;
            release();
            setPrivateUri(undefined);
            setStatus('failed');
            onError?.(event);
          }}
        />
      )}
      {status === 'loading' && (
        <View style={styles.message} accessibilityRole="progressbar"
          accessibilityLabel={`Loading ${accessibilityLabel}`}>
          <ActivityIndicator color={colors.brand} />
        </View>
      )}
      {status === 'failed' && (
        <View style={styles.message}>
          <Text style={styles.text}>Photo unavailable</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Retry ${accessibilityLabel}`}
            style={styles.retry}
            onPress={onRetry}
          >
            <Text style={styles.link}>Retry photo</Text>
          </Pressable>
        </View>
      )}
    </>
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
