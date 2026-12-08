import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { authPost } from '../services/api';
import type { User } from '../types/user';
import { useColors } from '../theme/ThemeProvider';
import { useUnsavedProfile } from './useUnsavedProfile';
import Input from './Input';
import ActionButton from './ActionButton';

export default function ProfileFields() {
  const { user, applyProfile } = useAuth();
  return user ? (
    <Editor key={user.id} user={user} onSaved={applyProfile} />
  ) : null;
}

function Editor({
  user,
  onSaved,
}: {
  user: User;
  onSaved: (user: User) => void;
}) {
  const colors = useColors();
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dirty = name.trim() !== user.name;
  useUnsavedProfile(dirty);

  async function save() {
    if (busy || !dirty) return;
    if (!name.trim() || name.trim().length > 150) {
      setError('Enter your full name (up to 150 characters).');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { user: saved } = await authPost<{ user: User }>('/auth/profile/', {
        name: name.trim(),
        userId: user.id,
      });
      if (saved.id !== user.id)
        throw new Error('Your account changed. Reopen Profile.');
      onSaved(saved);
      setName(saved.name);
      setNotice('Profile saved.');
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Unable to save your profile.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 14 }}>
      <Input
        label="Full name"
        value={name}
        onChangeText={value => {
          setName(value);
          setError('');
          setNotice('');
        }}
        autoComplete="name"
        maxLength={150}
        editable={!busy}
        onSubmitEditing={save}
      />
      <Input label="Email" value={user.email} editable={false} />
      <Text style={{ color: colors.muted }}>
        Your email is managed by your sign-in provider.
      </Text>
      <Text style={{ color: colors.ink }}>
        Role: {user.role === 'landlord' ? 'Landlord' : 'Tenant'}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.error }}>
          {error}
        </Text>
      )}
      {!!notice && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.successText }}
        >
          {notice}
        </Text>
      )}
      <ActionButton
        title="Save changes"
        onPress={save}
        disabled={!dirty || busy}
        loading={busy}
      />
    </View>
  );
}
