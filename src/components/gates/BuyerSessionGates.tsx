/**
 * Orquestador P5: CI bloqueante → cola announcements.
 * Vive en el shell autenticado (tabs); no toca captcha P1.5 ni FAB P2.
 * El banner de email va debajo de ShopHeader en cada pantalla (no aquí).
 */

import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { needsBuyerIdentityCard } from '../../api/buyerIdentity';
import { useAuth } from '../../auth/AuthContext';
import { BuyerIdentityCardGate } from './BuyerIdentityCardGate';
import { SiteAnnouncementGate } from './SiteAnnouncementGate';

export function BuyerSessionGates() {
  const { user, status, hasToken, refreshMe } = useAuth();
  const [ciTick, setCiTick] = useState(0);

  const authenticated = status === 'authenticated' && hasToken;
  const needsCi = authenticated && needsBuyerIdentityCard(user);

  const onCiCompleted = useCallback(() => {
    void refreshMe().finally(() => setCiTick((n) => n + 1));
  }, [refreshMe]);

  if (!authenticated) return null;

  return (
    <View testID="buyer-session-gates">
      <BuyerIdentityCardGate visible={needsCi} onCompleted={onCiCompleted} />
      {/* Announcements solo cuando el CI no bloquea (orden web). */}
      <SiteAnnouncementGate key={`announcements-${ciTick}-${user?.id ?? ''}`} enabled={!needsCi} />
    </View>
  );
}
