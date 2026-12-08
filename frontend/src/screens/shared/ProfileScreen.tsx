import { useNavigation } from '@react-navigation/native';
import Header from '../../components/Header';
import ProfileFields from '../../components/ProfileFields';
import ScreenContainer from '../../components/ScreenContainer';

export default function ProfileScreen() {
  const navigation = useNavigation();
  return (
    <ScreenContainer>
      <Header title="Profile" onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
      <ProfileFields />
    </ScreenContainer>
  );
}
