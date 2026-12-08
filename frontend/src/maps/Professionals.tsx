import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError, authPost } from '../services/api';
import { revealMapResult } from './revealMapResult';
import Button from '../components/Button';
import ActionButton from '../components/ActionButton';
import { themedStyles, useLayout } from '../theme/ThemeProvider';
import RentalMap from './RentalMap';
import type { Attribution, Point } from './types';

const categories = [
  'Plumbers',
  'Electricians',
  'HVAC technicians',
  'Handymen',
  'Roofers',
  'Locksmiths',
  'Pest control',
];
type Place = {
  id: string;
  displayName: { text: string };
  location: Point;
  miles: number;
  rating?: number;
  nationalPhoneNumber?: string;
  websiteUri?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  attributions?: Attribution[];
};
type Results = { street: string; location: Point; places: Place[] };
function Selector({
  label,
  value,
  values,
  change,
}: {
  label: string;
  value: string;
  values: string[];
  change: (v: string) => void;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.selector}>
      <Text style={styles.meta}>{label}</Text>
      <Button
        variant="outline"
        title={value + ' ▾'}
        onPress={() => setOpen(!open)}
      />
      {open &&
        values.map(v => (
          <Button
            key={v}
            variant="outline"
            title={v}
            onPress={() => {
              change(v);
              setOpen(false);
            }}
          />
        ))}
    </View>
  );
}
export default function Professionals({
  id,
  desktop = false,
  onConfirmAddress,
}: {
  id: string;
  desktop?: boolean;
  onConfirmAddress?: () => void;
}) {
  const styles = useStyles();
  const layout = useLayout();
  const [category, setCategory] = useState(categories[0]);
  const [radius, setRadius] = useState('10 mi');
  const [selected, setSelected] = useState('');
  const [data, setData] = useState<Results>();
  const [error, setError] = useState('');
  const [needsAddress, setNeedsAddress] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  function clear() {
    generation.current++;
    setBusy(false);
    setSelected('');
    setData(undefined);
    setError('');
    setNeedsAddress(false);
  }
  async function search() {
    clear();
    const version = generation.current;
    setBusy(true);
    try {
      const results = await authPost<Results>(
        `/landlord/maintenance/${id}/professionals/`,
        { category, radius: parseInt(radius, 10) },
      );
      if (version === generation.current) setData(results);
    } catch (e) {
      if (version === generation.current) {
        setError((e as Error).message);
        setNeedsAddress(
          e instanceof ApiError && e.code === 'property_address_unconfirmed',
        );
      }
    } finally {
      if (version === generation.current) setBusy(false);
    }
  }
  const pins = useMemo(
    () =>
      data
        ? [
            { ...data.location, id: 'property', title: data.street },
            ...data.places.map(p => ({
              ...p.location,
              id: p.id,
              title: p.displayName.text,
            })),
          ]
        : [],
    [data],
  );
  function open(url: string) {
    if (/^(https?:\/\/|tel:)/i.test(url))
      Linking.openURL(url).catch(() => setError('Unable to open link.'));
  }
  const searchArea = useMemo(
    () =>
      data ? { center: data.location, miles: parseInt(radius, 10) } : undefined,
    [data, radius],
  );
  const map = (
    <View
      nativeID={desktop ? 'professional-map-pane' : undefined}
      style={desktop && styles.map}
    >
      <RentalMap
        searchArea={searchArea}
        pins={pins}
        selected={selected}
        onSelect={pin => {
          setSelected(pin);
          if (desktop)
            revealMapResult(
              'professional-map-results',
              'professional-result-' + pin,
            );
        }}
      />
      {data && <Text style={styles.meta}>Rental property · {data.street}</Text>}
    </View>
  );
  return (
    <View
      nativeID={desktop ? 'professional-map-page' : undefined}
      style={styles.stack}
    >
      <View style={styles.filters}>
        <Selector
          label="Service category"
          value={category}
          values={categories}
          change={v => {
            clear();
            setCategory(v);
          }}
        />
        <Selector
          label="Search radius"
          value={radius}
          values={['5 mi', '10 mi', '15 mi', '25 mi']}
          change={v => {
            clear();
            setRadius(v);
          }}
        />
        <Button
          title={busy ? 'Searching…' : 'Search nearby'}
          disabled={busy}
          onPress={search}
        />
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      {needsAddress && onConfirmAddress && (
        <ActionButton
          title="Confirm rental address"
          onPress={onConfirmAddress}
        />
      )}
      {data && (
        <View
          nativeID={desktop ? 'professional-map-columns' : undefined}
          style={[styles.stack, desktop && styles.columns]}
        >
          {!desktop && map}
          <View
            nativeID={desktop ? 'professional-map-results' : undefined}
            focusable={desktop}
            accessibilityLabel={desktop ? 'Professional results' : undefined}
            style={[styles.results, desktop && styles.list]}
          >
            <Text style={layout.sectionTitle}>Nearby professionals</Text>
            {!data.places.length && (
              <Text style={styles.meta}>
                No businesses found in this radius.
              </Text>
            )}
            {data.places.map(p => (
              <View
                key={p.id}
                nativeID={desktop ? 'professional-result-' + p.id : undefined}
                style={[layout.card, p.id === selected && styles.selected]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: p.id === selected }}
                  onPress={() => setSelected(p.id)}
                >
                  <Text style={layout.sectionTitle}>{p.displayName.text}</Text>
                </Pressable>
                <Text style={styles.meta}>
                  {p.rating != null ? `★ ${p.rating} · ` : ''}
                  {p.miles.toFixed(1)} mi · approximate straight-line distance
                </Text>
                {p.id === selected &&
                  p.regularOpeningHours?.weekdayDescriptions?.map(day => (
                    <Text key={day} style={styles.meta}>
                      {day}
                    </Text>
                  ))}
                <View style={styles.actions}>
                  {p.nationalPhoneNumber && (
                    <ActionButton
                      compact
                      variant="link"
                      title={'Call ' + p.nationalPhoneNumber}
                      onPress={() =>
                        open(
                          'tel:' +
                            p.nationalPhoneNumber!.replace(/[^+\d]/g, ''),
                        )
                      }
                    />
                  )}
                  {p.websiteUri && (
                    <ActionButton
                      compact
                      variant="link"
                      title="Website"
                      onPress={() => open(p.websiteUri!)}
                    />
                  )}
                  <ActionButton
                    compact
                    variant="link"
                    title="Directions"
                    onPress={() =>
                      open(
                        'https://www.google.com/maps/dir/?api=1&destination=' +
                          encodeURIComponent(p.displayName.text) +
                          '&destination_place_id=' +
                          encodeURIComponent(p.id),
                      )
                    }
                  />
                </View>
                {p.attributions?.map(a => (
                  <Text
                    key={a.provider}
                    style={styles.meta}
                    onPress={() => a.providerUri && open(a.providerUri)}
                  >
                    {a.provider}
                  </Text>
                ))}
              </View>
            ))}
            <Text style={styles.meta}>Google Maps</Text>
          </View>
          {desktop && map}
        </View>
      )}
    </View>
  );
}

const useStyles = themedStyles(colors =>
  StyleSheet.create({
    meta: { color: colors.muted },
    error: { color: colors.error },
    selector: { gap: 6 },
    map: { flex: 3 },
    list: { flex: 2 },
    results: { gap: 12 },
    stack: { gap: 16 },
    columns: { flexDirection: 'row' },
    filters: {
      flexDirection: 'row',
      gap: 12,
      flexWrap: 'wrap',
      alignItems: 'flex-end',
    },
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 4,
    },
    selected: { borderWidth: 2, borderColor: colors.brand },
  }),
);
