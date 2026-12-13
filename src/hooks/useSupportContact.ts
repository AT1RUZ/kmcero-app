/**
 * Resuelve email/Telegram de soporte: ban-status (dinámico) + fallbacks de env/constante.
 */

import { useCallback, useEffect, useState } from 'react';
import { getBanStatus } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import {
  getTelegramSupportUrl,
  parseBanContact,
  pickSupportEmail,
} from '../lib/support/contactSupport';
import { logError } from '../telemetry/logger';

export type SupportContactState = {
  /** Email efectivo (ban-status.adminEmail o EXPO_PUBLIC_SUPPORT_EMAIL). */
  email: string | null;
  telegramUrl: string;
  siteName: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
};

export function useSupportContact(): SupportContactState {
  const { hasToken } = useAuth();
  const [dynamicEmail, setDynamicEmail] = useState<string | null>(null);
  const [telegramUrl, setTelegramUrl] = useState(getTelegramSupportUrl);
  const [siteName, setSiteName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const st = await getBanStatus({ withAuth: hasToken });
      const contact = parseBanContact(st.contact);
      setDynamicEmail(contact.adminEmail);
      if (contact.telegramUrl) {
        setTelegramUrl(contact.telegramUrl);
      } else {
        setTelegramUrl(getTelegramSupportUrl());
      }
      setSiteName(contact.siteName);
    } catch (err) {
      logError(err, 'support.banStatus');
      // Conservar env / último valor conocido.
    } finally {
      setLoading(false);
    }
  }, [hasToken]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    email: pickSupportEmail(dynamicEmail),
    telegramUrl,
    siteName,
    loading,
    refresh,
  };
}
