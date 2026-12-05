import { useContext, useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { MapsEnabled } from './MapsEnabled';
import type { MapProps } from './types';
import { colors } from '../theme/colors';

export default function RentalMap({ pins, selected, onSelect }: MapProps) {
  const enabled = useContext(MapsEnabled);
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready || !pins.length) return;
    const point =
      pins.find(p => p.id === selected) ||
      (pins.length === 1 ? pins[0] : undefined);
    if (point)
      map.current?.animateToRegion({
        ...point,
        latitudeDelta: 0.05,
        longitudeDelta: 0.05,
      });
    else
      map.current?.fitToCoordinates(pins, {
        edgePadding: { top: 40, left: 40, right: 40, bottom: 40 },
        animated: false,
      });
  }, [ready, pins, selected]);
  if (!enabled || !pins.length)
    return (
      <Text style={{ color: colors.muted, padding: 16 }}>
        {enabled
          ? 'No confirmed locations to display.'
          : 'Google Maps is unavailable.'}
      </Text>
    );
  return (
    <MapView
      ref={map}
      provider={PROVIDER_GOOGLE}
      style={{ height: 350, width: '100%' }}
      showsUserLocation={false}
      showsMyLocationButton={false}
      toolbarEnabled={false}
      onMapReady={() => setReady(true)}
    >
      {pins.map(p => (
        <Marker
          key={p.id}
          coordinate={p}
          title={p.title}
          pinColor={p.id === selected ? colors.brand : colors.navy}
          onPress={() => onSelect(p.id)}
        />
      ))}
    </MapView>
  );
}
