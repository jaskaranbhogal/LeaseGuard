import { usePreventRemove, useNavigation } from '@react-navigation/native';
import { Alert } from 'react-native';

export function useUnsavedProfile(dirty: boolean) {
  const navigation = useNavigation();
  usePreventRemove(dirty, ({ data }) => {
    Alert.alert(
      'Discard profile changes?',
      'Your changes have not been saved.',
      [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => navigation.dispatch(data.action),
        },
      ],
    );
  });
}
