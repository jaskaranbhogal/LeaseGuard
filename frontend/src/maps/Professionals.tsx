import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { authPost } from '../services/api';
import Button from '../components/Button';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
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
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: colors.muted }}>{label}</Text>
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
}: {
  id: string;
  desktop?: boolean;
}) {
  const [category, setCategory] = useState(categories[0]);
  const [radius, setRadius] = useState('10 mi');
  const [selected, setSelected] = useState('');
  const [data, setData] = useState<Results>();
  const [error, setError] = useState('');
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
      if (version === generation.current) setError((e as Error).message);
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
  const map = (
    <View style={{ flex: desktop ? 3 : undefined }}>
      <RentalMap pins={pins} selected={selected} onSelect={setSelected} />
      {data && <Text>Rental property · {data.street}</Text>}
    </View>
  );
  return (
    <View style={{ gap: 16 }}>
      <View
        style={{
          flexDirection: 'row',
          gap: 12,
          flexWrap: 'wrap',
          alignItems: 'flex-end',
        }}
      >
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
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      {data && (
        <View style={{ flexDirection: desktop ? 'row' : 'column', gap: 16 }}>
          {!desktop && map}
          <View style={{ flex: desktop ? 2 : undefined, gap: 12 }}>
            <Text style={layout.sectionTitle}>Nearby professionals</Text>
            {!data.places.length && (
              <Text>No businesses found in this radius.</Text>
            )}
            {data.places.map(p => (
              <View
                key={p.id}
                style={[
                  layout.card,
                  p.id === selected && {
                    borderColor: colors.brand,
                    borderWidth: 2,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: p.id === selected }}
                  onPress={() => setSelected(p.id)}
                >
                  <Text style={layout.sectionTitle}>{p.displayName.text}</Text>
                </Pressable>
                <Text>
                  {p.rating != null ? `★ ${p.rating} · ` : ''}
                  {p.miles.toFixed(1)} mi · approximate straight-line distance
                </Text>
                {p.regularOpeningHours?.weekdayDescriptions?.map(day => (
                  <Text key={day}>{day}</Text>
                ))}
                {p.nationalPhoneNumber && (
                  <Button
                    variant="outline"
                    title={'Call ' + p.nationalPhoneNumber}
                    onPress={() =>
                      open(
                        'tel:' + p.nationalPhoneNumber!.replace(/[^+\d]/g, ''),
                      )
                    }
                  />
                )}
                {p.websiteUri && (
                  <Button
                    variant="outline"
                    title="Website"
                    onPress={() => open(p.websiteUri!)}
                  />
                )}
                <Button
                  variant="outline"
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
                {p.attributions?.map(a => (
                  <Text
                    key={a.provider}
                    onPress={() => a.providerUri && open(a.providerUri)}
                  >
                    {a.provider}
                  </Text>
                ))}
              </View>
            ))}
            <Text>Google Maps</Text>
          </View>
          {desktop && map}
        </View>
      )}
    </View>
  );
}
