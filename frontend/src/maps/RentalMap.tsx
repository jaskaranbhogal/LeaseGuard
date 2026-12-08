import { useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { MapsEnabled } from './MapsEnabled';
import type { MapProps } from './types';
import {
  themedStyles,
  useColors,
  useThemePreference,
} from '../theme/ThemeProvider';

export default function RentalMap({
  pins,
  selected,
  onSelect,
  searchArea,
}: MapProps) {
  const colors = useColors();
  const { selected: theme } = useThemePreference();
  const styles = useStyles();
  const enabled = useContext(MapsEnabled);
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const hasMap = enabled && pins.length > 0;
  useEffect(() => {
    if (!hasMap) {
      setReady(false);
      setLoaded(false);
      setSlow(false);
      return;
    }
    if (loaded) return;
    const timer = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(timer);
  }, [hasMap, loaded]);
  useEffect(() => {
    if (!ready || !pins.length) return;
    const point =
      pins.find(p => p.id === selected) ||
      (!searchArea && pins.length === 1 ? pins[0] : undefined);
    if (point)
      map.current?.animateToRegion({
        ...point,
        latitudeDelta: 0.05,
        longitudeDelta: 0.05,
      });
    else if (searchArea) {
      const delta = (2.4 * searchArea.miles) / 69;
      map.current?.animateToRegion({
        ...searchArea.center,
        latitudeDelta: delta,
        longitudeDelta:
          delta /
          Math.max(
            0.05,
            Math.cos((searchArea.center.latitude * Math.PI) / 180),
          ),
      });
    } else
      map.current?.fitToCoordinates(pins, {
        edgePadding: { top: 40, left: 40, right: 40, bottom: 40 },
        animated: false,
      });
  }, [ready, pins, selected, searchArea]);
  if (!enabled || !pins.length)
    return (
      <Text style={styles.message}>
        {enabled
          ? 'No confirmed locations to display.'
          : 'Google Maps is unavailable.'}
      </Text>
    );
  return (
    <View>
      {slow && !loaded && (
        <Text accessibilityRole="alert" style={styles.message}>
          Map tiles are unavailable. Check your connection or use the list.
        </Text>
      )}
      <MapView
        ref={map}
        provider={PROVIDER_GOOGLE}
        userInterfaceStyle={theme === 'dark' ? 'dark' : 'light'}
        style={styles.map}
        showsUserLocation={false}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        onMapLoaded={() => setLoaded(true)}
        onMapReady={() => setReady(true)}
      >
        {searchArea && (
          <Circle
            center={searchArea.center}
            radius={searchArea.miles * 1609.344}
            strokeColor={colors.brand}
            strokeWidth={1}
            fillColor="transparent"
          />
        )}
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
    </View>
  );
}

const useStyles = themedStyles(colors =>
  StyleSheet.create({
    message: { color: colors.muted, padding: 16 },
    map: { height: 350, width: '100%' },
  }),
);
