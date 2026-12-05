import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { LandlordStackParamList } from '../../navigation/types';
import {
  useLandlordDemo,
  useRefreshProperties,
} from '../../context/LandlordDemoContext';
import Button from '../../components/Button';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import AddressFields from '../../maps/AddressFields';
import PropertyMap from '../../maps/PropertyMap';
import { emptyAddress } from '../../maps/types';
import { colors } from '../../theme/colors';
import { authPost } from '../../services/api';
import { layout } from '../../theme/layout';

export function EditProperty({
  route,
  navigation,
}: NativeStackScreenProps<LandlordStackParamList, 'EditProperty'>) {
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
      {!!error && <Text>{error}</Text>}
      <Button
        title="Save property"
        onPress={save}
        disabled={busy || !address.street.trim()}
      />
    </ScreenContainer>
  );
}
export default function PropertiesScreen({
  navigation,
}: NativeStackScreenProps<LandlordStackParamList, 'Properties'>) {
  useRefreshProperties();
  const { properties, error } = useLandlordDemo();
  const [map, setMap] = useState(false);
  const [selected, setSelected] = useState('');
  const [linkError, setLinkError] = useState('');
  return (
    <ScreenContainer style={[layout.content, { gap: 14 }]}>
      <ScreenTitle title="Properties" onBack={navigation.goBack} />
      <Button
        title="+ Add property"
        onPress={() => navigation.navigate('AddProperty')}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {['List view', 'Map view'].map((title, i) => (
          <Button
            key={title}
            title={title}
            variant={map === !!i ? 'primary' : 'outline'}
            onPress={() => setMap(!!i)}
          />
        ))}
      </View>
      {!!(error || linkError) && <Text>{error || linkError}</Text>}
      {map && (
        <PropertyMap
          properties={properties}
          selected={selected}
          onSelect={setSelected}
        />
      )}
      {properties
        .filter(p => !map || p.id === selected || !p.placeId)
        .map(p => {
          const address = [p.street, p.city, p.state, p.postalCode]
            .filter(Boolean)
            .join(', ');
          return (
            <View
              key={p.id}
              style={{
                padding: 16,
                gap: 10,
                backgroundColor: colors.white,
                borderWidth: 1,
                borderColor: colors.cardBorder,
                borderRadius: 12,
              }}
            >
              <Text
                style={{ fontSize: 18, fontWeight: 'bold', color: colors.navy }}
              >
                {p.street}
              </Text>
              <Text>
                {[p.city, p.state, p.postalCode].filter(Boolean).join(' ')}
              </Text>
              {p.units.map(u => (
                <View key={u.id}>
                  <Text>
                    Unit {u.name} · {u.bedrooms} bed · {u.bathrooms} bath
                  </Text>
                  <Text>
                    {u.tenant?.status === 'joined'
                      ? u.tenant.name || u.tenant.email
                      : 'Vacant'}
                  </Text>
                  <Button
                    title={'Edit unit ' + u.name}
                    variant="outline"
                    onPress={() =>
                      navigation.navigate('EditUnit', {
                        propertyId: p.id,
                        unitId: u.id,
                      })
                    }
                  />
                </View>
              ))}
              <Button
                title="Edit property"
                variant="outline"
                onPress={() =>
                  navigation.navigate('EditProperty', { propertyId: p.id })
                }
              />
              <Button
                title="Add unit"
                variant="outline"
                onPress={() =>
                  navigation.navigate('AddProperty', { propertyId: p.id })
                }
              />
              <Button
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
            </View>
          );
        })}
    </ScreenContainer>
  );
}
