import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useColors } from '../theme/ThemeProvider';
import type { Property } from '../types/housing';
import type { Pin, Point } from './types';
import RentalMap from './RentalMap';
import { authPost } from '../services/api';

export default function PropertyMap({
  properties,
  selected,
  onSelect,
}: {
  properties: Property[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const colors = useColors();
  const [pins, setPins] = useState<Pin[]>([]);
  const [notice, setNotice] = useState('');
  const key = JSON.stringify(
    properties.map(p => [p.id, p.placeId, p.street, p.location]),
  );
  useEffect(() => {
    let active = true;
    const rows: [string, string, string, Point | null][] = JSON.parse(key);
    const confirmed = rows.filter(row => row[1]);
    const cached = confirmed.flatMap(([id, , title, p]) =>
      p ? [{ ...p, id, title }] : [],
    );
    setPins(cached);
    setNotice('');
    async function resolve() {
      for (const [id, , title, point] of confirmed) {
        if (!active) return;
        if (point) continue;
        try {
          const data = await authPost<{ location: Point }>(
            `/landlord/properties/${id}/location/`,
            {},
          );
          if (active)
            setPins(prev => [...prev, { ...data.location, id, title }]);
        } catch (e) {
          if (active) setNotice((e as Error).message);
        }
      }
    }
    resolve();
    return () => {
      active = false;
    };
  }, [key]);
  return (
    <View>
      <RentalMap pins={pins} selected={selected} onSelect={onSelect} />
      {properties.some(p => !p.placeId) && (
        <Text style={{ color: colors.muted }}>
          Choose an address suggestion in Edit property to place an unconfirmed
          property on the map.
        </Text>
      )}
      {!!notice && (
        <Text accessibilityRole="alert" style={{ color: colors.error }}>
          {notice}
        </Text>
      )}
    </View>
  );
}
