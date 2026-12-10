/**
 * TanStack Query (03 §5.7): cliente compartido + sync online/focus con NetInfo / AppState.
 */

import NetInfo from '@react-native-community/netinfo';
import { AppState, type AppStateStatus } from 'react-native';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { shouldRetryQuery } from './shouldRetryQuery';

export { shouldRetryQuery } from './shouldRetryQuery';

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => {
    setOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
  }),
);

focusManager.setEventListener((handleFocus) => {
  const onChange = (status: AppStateStatus) => {
    handleFocus(status === 'active');
  };
  const sub = AppState.addEventListener('change', onChange);
  return () => sub.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: shouldRetryQuery,
    },
    mutations: {
      retry: false,
    },
  },
});
