import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { LandlordStackParamList } from '../../navigation/types';
import {
  useLandlordDemo,
  useRefreshProperties,
} from '../../context/LandlordDemoContext';
import Button from '../../components/Button';
import ActionButton from '../../components/ActionButton';
import Field from '../../components/Field';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import AddressFields from '../../maps/AddressFields';
import PropertyMap from '../../maps/PropertyMap';
import { emptyAddress } from '../../maps/types';
import { themedStyles, useLayout } from '../../theme/ThemeProvider';
import { authPost } from '../../services/api';

export function EditProperty({
  route,
  navigation,
}: NativeStackScreenProps<LandlordStackParamList, 'EditProperty'>) {
  const layout = useLayout();
  const styles = useStyles();
  const { properties, refresh } = useLandlordDemo();
  const property = properties.find(p => p.id === route.params.propertyId);
  const [address, change] = useState({
    ...emptyAddress,
    street: property?.street || '',
    city: property?.city || '',
    state: property?.state || '',
    postalCode: property?.postalCode || '',
    placeId: property?.placeId || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!property || busy) return;
    setBusy(true);
    try {
      await authPost(`/landlord/properties/${property.id}/`, {
        ...address,
        display_name: property.name || '',
        postal_code: address.postalCode,
      });
      await refresh();
      navigation.goBack();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer style={layout.content}>
      <ScreenTitle title="Edit property" onBack={navigation.goBack} />
      <AddressFields value={address} change={change} />
      {!!error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      <Button
        title="Save property"
        onPress={save}
        disabled={busy || !address.street.trim()}
      />
    </ScreenContainer>
  );
}
export default function PropertiesScreen({
  navigation, route,
}: NativeStackScreenProps<LandlordStackParamList, 'Properties'>) {
  const layout = useLayout();
  const styles = useStyles();
  useRefreshProperties();
  const { properties, error } = useLandlordDemo();
  const [map, setMap] = useState(false);
  const [selected, setSelected] = useState(route.params?.propertyId || '');
  const propertyId = route.params?.propertyId;
  const [linkError, setLinkError] = useState('');
  const [query, setQuery] = useState('');
  const visible = properties.filter(p => (!propertyId || p.id === propertyId) &&
    [p.street, p.city, p.state, p.postalCode, ...p.units.map(u => u.name)]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <ScreenContainer style={layout.content}>
      <ScreenTitle
        title="Properties"
        backLabel="Home"
        onBack={navigation.goBack}
        right={
          <ActionButton
            compact
            title="+ Add property"
            onPress={() => navigation.navigate('AddProperty')}
          />
        }
      />
      {propertyId && (
        <ActionButton compact title="Show all properties" variant="link"
          onPress={() => navigation.setParams({ propertyId: undefined })} />
      )}
      <Field
        label="Search properties"
        placeholder="Search address or unit"
        value={query}
        onChangeText={setQuery}
      />
      <View style={styles.row}>
        {['List view', 'Map view'].map((title, i) => (
          <ActionButton
            compact
            key={title}
            title={title}
            style={styles.flex}
            variant={map === Boolean(i) ? 'primary' : 'secondary'}
            onPress={() => setMap(Boolean(i))}
          />
        ))}
      </View>
      {!!(error || linkError) && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error || linkError}
        </Text>
      )}
      {!visible.length && (
        <Text style={styles.meta}>No matching properties.</Text>
      )}
      {map && (
        <PropertyMap
          properties={visible}
          selected={selected}
          onSelect={setSelected}
        />
      )}
      {visible
        .filter(p => !map || p.id === selected || !p.placeId)
        .map(p => {
          const address = [p.street, p.city, p.state, p.postalCode]
            .filter(Boolean)
            .join(', ');
          return (
            <View key={p.id} testID={`property-card-${p.id}`} style={layout.card}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.street}>{p.street}</Text>
                  <Text style={styles.meta}>
                    {[p.city, p.state, p.postalCode].filter(Boolean).join(' ')}
                  </Text>
                </View>
                <ActionButton
                  compact
                  variant="link"
                  title="+ Add unit"
                  onPress={() =>
                    navigation.navigate('AddProperty', { propertyId: p.id })
                  }
                />
              </View>
              {p.units.map(u => (
                <View key={u.id} style={styles.unit}>
                  <View style={styles.flex}>
                    <Text style={styles.unitName}>Unit {u.name}</Text>
                    <Text style={styles.meta}>
                      {[
                        u.bedrooms && u.bedrooms + ' bed',
                        u.bathrooms && u.bathrooms + ' bath',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    <Text style={styles.meta}>
                      {u.tenant?.status === 'joined'
                        ? u.tenant.name || u.tenant.email
                        : 'Vacant'}
                    </Text>
                  </View>
                  <ActionButton
                    compact
                    variant="link"
                    title={'Edit unit ' + u.name}
                    onPress={() =>
                      navigation.navigate('EditUnit', {
                        propertyId: p.id,
                        unitId: u.id,
                      })
                    }
                  />
                </View>
              ))}
              <View style={styles.row}>
                <ActionButton
                  compact
                  style={styles.flex}
                  variant="secondary"
                  title="Get directions"
                  onPress={() =>
                    Linking.openURL(
                      'https://www.google.com/maps/dir/?api=1&destination=' +
                        encodeURIComponent(address) +
                        (p.placeId
                          ? '&destination_place_id=' +
                            encodeURIComponent(p.placeId)
                          : ''),
                    ).catch(() => setLinkError('Unable to open Google Maps.'))
                  }
                />
                <ActionButton
                  compact
                  style={styles.flex}
                  variant="secondary"
                  title="Edit property"
                  onPress={() =>
                    navigation.navigate('EditProperty', { propertyId: p.id })
                  }
                />
              </View>
            </View>
          );
        })}
    </ScreenContainer>
  );
}
const useStyles = themedStyles(colors =>
  StyleSheet.create({
    error: { color: colors.error },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    flex: { flex: 1 },
    street: { fontSize: 17, fontWeight: '600', color: colors.ink },
    unitName: { fontSize: 14, fontWeight: '600', color: colors.ink },
    meta: { fontSize: 13, color: colors.muted },
    unit: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: 8,
      borderTopWidth: 1,
      borderColor: colors.divider,
    },
  }),
);
