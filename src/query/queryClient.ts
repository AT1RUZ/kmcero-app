/**
 * TanStack Query (03 §5.7): cliente compartido + sync online/focus con NetInfo / AppState.
 */

import NetInfo from '@react-native-community/netinfo';
import { AppState, type AppStateStatus } from 'react-native';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { ApiError } from '../api/errors';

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

function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) {
    if (
      error.code === 'UNAUTHENTICATED' ||
      error.code === 'ACCOUNT_BANNED' ||
      error.code === 'EMAIL_NOT_VERIFIED' ||
      error.code === 'RATE_LIMITED' ||
      error.code === 'NETWORK_ERROR'
    ) {
      return false;
    }
  }
  return failureCount < 2;
}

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
