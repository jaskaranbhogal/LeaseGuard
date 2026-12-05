import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Field from '../components/Field';
import { authPost } from '../services/api';
import { themedStyles, useColors } from '../theme/ThemeProvider';
import type { Address, Attribution } from './types';

type Suggestion = { placeId: string; text: { text: string } };
const token = () =>
  Date.now().toString(36) +
  Math.random().toString(36).slice(2) +
  Math.random().toString(36).slice(2);

export default function AddressFields({
  value,
  change,
}: {
  value: Address;
  change: (a: Address) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<Suggestion[]>([]);
  const [notice, setNotice] = useState('');
  const [credits, setCredits] = useState<Attribution[]>([]);
  const session = useRef(token());
  const revision = useRef(0);
  useEffect(
    () => () => {
      revision.current++;
    },
    [],
  );
  useEffect(() => {
    const version = revision.current;
    if (query.trim().length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await authPost<{ suggestions: Suggestion[] }>(
          '/landlord/maps/suggestions/',
          { query, session: session.current },
          controller.signal,
        );
        if (version === revision.current) {
          setOptions(data.suggestions);
          if (!data.suggestions.length)
            setNotice(
              'No address matches. You can enter the address manually.',
            );
        }
      } catch {
        if (version === revision.current)
          setNotice(
            'Address suggestions unavailable. You can enter the address manually.',
          );
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  function edit(field: keyof Address, text: string) {
    revision.current++;
    setOptions([]);
    setNotice('');
    setCredits([]);
    setQuery(field === 'street' ? text : '');
    change({ ...value, [field]: text, placeId: '' });
  }
  async function select(option: Suggestion) {
    const version = ++revision.current;
    const current = session.current;
    session.current = token();
    setQuery('');
    setOptions([]);
    try {
      const result = await authPost<Address & { attributions: Attribution[] }>(
        '/landlord/maps/address/',
        { placeId: option.placeId, session: current },
      );
      if (version === revision.current) {
        change({
          ...result,
          street: result.street || option.text.text.split(',')[0],
        });
        setCredits(result.attributions);
        setNotice('');
      }
    } catch {
      if (version === revision.current)
        setNotice('Address lookup unavailable. Enter the address manually.');
    }
  }
  return (
    <View style={styles.fields}>
      <Field
        label="Street address"
        autoComplete="street-address"
        value={value.street}
        maxLength={160}
        onChangeText={v => edit('street', v)}
      />
      {options.length > 0 && (
        <View style={styles.predictions}>
          {options.map(o => (
            <Pressable
              accessibilityRole="button"
              key={o.placeId}
              onPress={() => select(o)}
            >
              <Text style={styles.suggestion}>{o.text.text}</Text>
            </Pressable>
          ))}
          <Text style={styles.attribution}>Google Maps</Text>
        </View>
      )}
      {credits.map(c => (
        <Text
          key={c.provider}
          onPress={() => c.providerUri && Linking.openURL(c.providerUri)}
        >
          {c.provider}
        </Text>
      ))}
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>
          {notice}
        </Text>
      )}
      <Field
        label="City"
        value={value.city}
        maxLength={160}
        onChangeText={v => edit('city', v)}
      />
      <View style={styles.row}>
        <Field
          containerStyle={styles.state}
          label="State"
          value={value.state}
          autoCapitalize="characters"
          maxLength={2}
          onChangeText={v => edit('state', v.toUpperCase())}
        />
        <Field
          containerStyle={styles.zip}
          label="ZIP code"
          value={value.postalCode}
          maxLength={10}
          onChangeText={v => edit('postalCode', v)}
        />
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors =>
  StyleSheet.create({
    fields: { gap: 10 },
    predictions: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 12,
      backgroundColor: colors.surface,
    },
    attribution: {
      fontSize: 12,
      color: colors.ink,
      alignSelf: 'flex-end',
      paddingVertical: 6,
    },
    suggestion: { color: colors.brand, paddingVertical: 8 },
    row: { flexDirection: 'row', gap: 12 },
    state: { flex: 1 },
    zip: { flex: 2 },
  }),
);
