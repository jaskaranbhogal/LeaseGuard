import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';
import {
  notificationCount,
  readNotification,
} from '../services/guidedInspectionService';
import { useAuth } from './AuthContext';

const persistRead = async (id: string) => {
  await readNotification(id);
};
const NotificationContext = createContext({
  unread: 0,
  refresh: async () => {},
  markRead: persistRead,
});

export function NotificationProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const account = user?.role ? user.id : undefined;
  const scope = useMemo(
    () => ({
      account,
      version: 0,
      active: true,
      pending: new Map<string, Promise<void>>(),
    }),
    [account],
  );
  const [snapshot, setSnapshot] = useState({ scope, unread: 0 });
  const refresh = useCallback(async () => {
    if (!scope.account || !scope.active || scope.pending.size) return;
    const generation = ++scope.version;
    try {
      const result = await notificationCount();
      if (
        scope.active &&
        scope.version === generation &&
        Number.isSafeInteger(result.unread_count)
      )
        setSnapshot({ scope, unread: result.unread_count });
    } catch {
      // Keep the last confirmed count until the next refresh.
    }
  }, [scope]);

  useEffect(() => {
    scope.active = true;
    refresh();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') refresh();
    }, 30000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      scope.active = false;
      ++scope.version;
      clearInterval(timer);
      subscription.remove();
    };
  }, [refresh, scope]);

  const markRead = useCallback(
    (id: string) => {
      const existing = scope.pending.get(id);
      if (existing) return existing;
      ++scope.version;
      setSnapshot(current =>
        current.scope === scope
          ? { scope, unread: Math.max(0, current.unread - 1) }
          : current,
      );
      const operation = persistRead(id)
        .catch(error => {
          if (scope.active) {
            setSnapshot(current =>
              current.scope === scope
                ? { scope, unread: current.unread + 1 }
                : current,
            );
          }
          throw error;
        })
        .finally(() => {
          scope.pending.delete(id);
          refresh();
        });
      scope.pending.set(id, operation);
      return operation;
    },
    [refresh, scope],
  );

  const unread =
    scope.account && snapshot.scope === scope ? snapshot.unread : 0;
  return (
    <NotificationContext.Provider value={{ unread, refresh, markRead }}>
      {children}
    </NotificationContext.Provider>
  );
}
export const useNotifications = () => useContext(NotificationContext);
