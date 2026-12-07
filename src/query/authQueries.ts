/**
 * Queries de autenticación / sesión.
 * Shop con datos reales → capítulo 04.
 */

import { useQuery } from '@tanstack/react-query';
import { fetchMe, getRegistrationStatus } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { queryKeys } from './keys';

/** `me` remoto; solo activo con JWT local. */
export function useMeQuery(enabled = true) {
  const { hasToken } = useAuth();
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: fetchMe,
    enabled: enabled && hasToken,
  });
}

/** Estado de registro público (pantalla registro). */
export function useRegistrationStatusQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.registrationStatus,
    queryFn: getRegistrationStatus,
    enabled,
    staleTime: 5 * 60_000,
  });
}
