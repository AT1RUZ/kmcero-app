/**
 * Orquestador P5: orden web CI → banner email → announcements.
 * Vive en el shell autenticado (tabs); no toca captcha P1.5 ni FAB P2.
 */

import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { needsBuyerIdentityCard } from '../../api/buyerIdentity';
import { useAuth } from '../../auth/AuthContext';
import type { NavigateFn } from '../../navigation/types';
import { BuyerIdentityCardGate } from './BuyerIdentityCardGate';
import { EmailVerificationBanner } from './EmailVerificationBanner';
import { SiteAnnouncementGate } from './SiteAnnouncementGate';

type Props = {
  onNavigate: NavigateFn;
};

export function BuyerSessionGates({ onNavigate }: Props) {
  const { user, emailVerified, status, hasToken, refreshMe } = useAuth();
  const [ciTick, setCiTick] = useState(0);

  const authenticated = status === 'authenticated' && hasToken;
  const needsCi = authenticated && needsBuyerIdentityCard(user);
  const showEmailBanner = authenticated && !emailVerified;

  const onCiCompleted = useCallback(() => {
    void refreshMe().finally(() => setCiTick((n) => n + 1));
  }, [refreshMe]);

  if (!authenticated) return null;

  return (
    <View testID="buyer-session-gates">
      <EmailVerificationBanner
        visible={showEmailBanner}
        email={typeof user?.email === 'string' ? user.email : null}
        onNavigate={onNavigate}
      />
      <BuyerIdentityCardGate visible={needsCi} onCompleted={onCiCompleted} />
      {/* Announcements solo cuando el CI no bloquea (orden web). */}
      <SiteAnnouncementGate key={`announcements-${ciTick}-${user?.id ?? ''}`} enabled={!needsCi} />
    </View>
  );
}
