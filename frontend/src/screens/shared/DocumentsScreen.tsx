import { useNavigation } from '@react-navigation/native';
import InspectionDocuments from '../../components/InspectionDocuments';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import { useLayout } from '../../theme/ThemeProvider';

export default function DocumentsScreen() {
  const navigation = useNavigation();
  const layout = useLayout();
  return (
    <ScreenContainer style={layout.content}>
      <ScreenTitle title="Documents" onBack={navigation.goBack} />
      <InspectionDocuments />
    </ScreenContainer>
  );
}
