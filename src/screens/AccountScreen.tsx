import { useTheme } from '../theme/ThemeProvider';
/**
 * Hub «Más» (C4): botones con iconos → pantallas hijas.
 * C6 Soporte / C18 feedback / C21 logout → login.
 * Header de app: `ShopHeader` (marca + carrito + campana) en hub y en todas las hijas.
 *
 * Frontera ownership:
 * - **P2:** hub + contactos + feedback.
 * - **P9:** perfil / direcciones / logout (paneles).
 * - **P10:** settings / notifs (paneles).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ApiError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { navigateAfterLogout } from '../auth/authNavigation';
import { AccountAddressesPanel } from '../components/account/AccountAddressesPanel';
import { AccountPanelShell } from '../components/account/AccountPanelShell';
import { AccountProfilePanel } from '../components/account/AccountProfilePanel';
import { AccountSettingsPanel } from '../components/account/AccountSettingsPanel';
import { UpdatesPanel } from '../components/account/UpdatesPanel';
import { DevFeedbackPanel } from '../components/account/DevFeedbackPanel';
import { MoreHubRow } from '../components/account/MoreHubRow';
import { NotificationsInboxModal } from '../components/account/NotificationsInboxModal';
import { EmailVerificationBanner } from '../components/gates/EmailVerificationBanner';
import { CartDrawer } from '../components/shop/CartDrawer';
import { HumanPassRenewModal } from '../components/shop/HumanPassRenewModal';
import { ShopHeader } from '../components/shop/ShopHeader';
import { Button } from '../components/ui/Button';
import { t, userErrorMessage } from '../i18n';
import { showConfirmDialog, showMessageToast } from '../lib/feedback';
import {
  CUENTA_HUB_GROUPS,
  cuentaSectionTitleKey,
  isCuentaSection,
} from '../navigation/cuentaHub';
import type { NavigateFn, ScreenParams } from '../navigation/types';
import { useHideOnScroll } from '../navigation/TabBarVisibility';
import {
  useMyCartShopQuery,
  useRemoveFromCartMutation,
  useUpdateCartItemMutation,
} from '../query/shopQueries';
import { diag, logError } from '../telemetry/logger';
import { ContactsScreen } from './ContactsScreen';
import { BOTTOM_PILL_CONTENT_GAP, type ColorTokens } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  /** Params de ruta `cuenta` (`section` abre hija). */
  params?: ScreenParams['cuenta'];
  /** Dentro de BuyerTabShell: padding inferior para el tab bar. */
  embeddedInTabs?: boolean;
};

export function AccountScreen({ onNavigate, params, embeddedInTabs }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const hideOnScroll = useHideOnScroll();
  const auth = useAuth();
  const { logout } = auth;
  const loggedIn = auth.hasToken && auth.status === 'authenticated';
  const section = isCuentaSection(params?.section) ? params.section : null;

  const cartEnabled = Boolean(loggedIn && auth.emailVerified);
  const cartQuery = useMyCartShopQuery(cartEnabled);
  const updateMutation = useUpdateCartItemMutation();
  const removeMutation = useRemoveFromCartMutation();
  const cart = cartQuery.data;
  const cartItems = cart?.items ?? [];
  const cartCount = cart?.itemCount ?? cartItems.reduce((n, l) => n + l.quantity, 0);
  const refetchCart = cartQuery.refetch;

  const [cartOpen, setCartOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewMessage, setRenewMessage] = useState<string | undefined>(undefined);

  const openCart = useCallback(() => {
    setCartOpen(true);
    if (!cartEnabled) return;
    diag('cart', 'open refetch', { source: 'account' });
    void refetchCart();
  }, [cartEnabled, refetchCart]);

  const openHumanPass = useCallback((message?: string) => {
    setRenewMessage(message);
    setRenewOpen(true);
  }, []);
  const closeHumanPass = useCallback(() => {
    setRenewOpen(false);
    setRenewMessage(undefined);
  }, []);

  const closeSection = useCallback(() => {
    onNavigate('cuenta');
  }, [onNavigate]);

  useEffect(() => {
    if (!section) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeSection();
      return true;
    });
    return () => sub.remove();
  }, [section, closeSection]);

  const onLogout = () => {
    showConfirmDialog({
      title: t('logout_confirm_title'),
      message: t('logout_confirm_body'),
      confirmLabel: t('logout_confirm_yes'),
      cancelLabel: t('logout_confirm_cancel'),
      destructive: true,
      icon: 'log-out-outline',
      testID: 'logout-confirm',
      onConfirm: () => {
        void (async () => {
          await logout();
          // C21: login (App también reacciona a sessionEndReason === 'logout').
          navigateAfterLogout(onNavigate);
        })();
      },
    });
  };

  const onHubAction = (action: (typeof CUENTA_HUB_GROUPS)[number]['rows'][number]['action']) => {
    onNavigate('cuenta', { section: action.section });
  };

  let sectionBody: React.ReactNode = null;
  if (section === 'contacts') {
    sectionBody = <ContactsScreen onBack={closeSection} />;
  } else if (section === 'developerFeedback') {
    sectionBody = <DevFeedbackPanel onBack={closeSection} />;
  } else if (section === 'profile') {
    sectionBody = (
      <AccountPanelShell
        title={t(cuentaSectionTitleKey('profile'))}
        onBack={closeSection}
        testID="account-profile-panel-shell"
      >
        <AccountProfilePanel onNavigate={onNavigate} />
      </AccountPanelShell>
    );
  } else if (section === 'addresses') {
    sectionBody = (
      <AccountPanelShell
        title={t(cuentaSectionTitleKey('addresses'))}
        onBack={closeSection}
        testID="account-addresses-panel-shell"
      >
        <AccountAddressesPanel />
      </AccountPanelShell>
    );
  } else if (section === 'settings') {
    sectionBody = (
      <AccountPanelShell
        title={t(cuentaSectionTitleKey('settings'))}
        onBack={closeSection}
        testID="account-settings-panel-shell"
      >
        <AccountSettingsPanel />
      </AccountPanelShell>
    );
  } else if (section === 'updates') {
    sectionBody = (
      <AccountPanelShell
        title={t(cuentaSectionTitleKey('updates'))}
        onBack={closeSection}
        testID="account-updates-panel-shell"
      >
        <View style={styles.updatesBody} testID="account-updates-panel">
          <UpdatesPanel showOtaLimits showOtaControls />
        </View>
      </AccountPanelShell>
    );
  } else if (section === 'notifications') {
    sectionBody = (
      <AccountPanelShell
        title={t(cuentaSectionTitleKey('notifications'))}
        onBack={closeSection}
        testID="account-notifications-panel-shell"
      >
        <View style={styles.flex} />
      </AccountPanelShell>
    );
  }

  const hubBody = (
    <ScrollView
      contentContainerStyle={[
        styles.body,
        embeddedInTabs && { paddingBottom: BOTTOM_PILL_CONTENT_GAP + spacing.lg },
      ]}
      onScroll={hideOnScroll.onScroll}
      scrollEventThrottle={hideOnScroll.scrollEventThrottle}
      testID="account-scroll"
    >
      {CUENTA_HUB_GROUPS.map((group) => (
        <View key={group.id} style={styles.group} testID={`more-hub-group-${group.id}`}>
          <Text style={styles.sectionTitle}>{t(group.titleKey)}</Text>
          {group.rows.map((row) => (
            <MoreHubRow
              key={row.id}
              icon={row.icon}
              label={t(row.labelKey)}
              description={t(row.descriptionKey)}
              onPress={() => onHubAction(row.action)}
              testID={row.testID}
            />
          ))}
        </View>
      ))}

      <Text style={styles.sectionTitle}>{t('account_session_section')}</Text>
      <View style={styles.sessionActions}>
        <Button
          variant="destructive"
          size="lg"
          onPress={onLogout}
          testID="account-logout"
          accessibilityLabel={t('logout_action')}
          style={styles.logoutButton}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.destructiveForeground} />
          <Text style={styles.logoutLabel}>{t('logout_action')}</Text>
        </Button>
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']} testID="account-screen">
      <ShopHeader
        onNavigate={onNavigate}
        isLoggedIn={loggedIn}
        cartCount={cartCount}
        onCartPress={openCart}
      />
      <EmailVerificationBanner onNavigate={onNavigate} />

      {sectionBody ?? hubBody}

      {section === 'notifications' ? (
        <NotificationsInboxModal visible onClose={closeSection} onNavigate={onNavigate} />
      ) : null}

      <CartDrawer
        visible={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cartItems}
        expiresAt={cart?.expiresAt}
        totalOverride={cart?.total}
        busy={updateMutation.isPending || removeMutation.isPending}
        busyLabel={updateMutation.isPending ? t('cart_reservation_waiting') : null}
        loading={(cartQuery.isFetching || updateMutation.isPending) && cartItems.length === 0}
        refreshing={cartQuery.isFetching && cartItems.length > 0}
        canCheckout={cartEnabled}
        onExpired={() => {
          diag('cart', 'expired refetch', { expiresAt: cart?.expiresAt ?? null, source: 'account' });
          void refetchCart();
        }}
        onUpdateQty={(id, qty) => {
          void updateMutation.mutateAsync({ cartItemId: id, quantity: qty }).catch((err) => {
            if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
              openHumanPass();
              return;
            }
            logError(err, 'account.updateCartItem');
            showMessageToast(userErrorMessage(err, 'cart_update_failed'), 'error');
            void refetchCart();
          });
        }}
        onRemove={(id) => {
          void removeMutation.mutateAsync(id).catch((err) => {
            logError(err, 'account.removeFromCart');
            showMessageToast(userErrorMessage(err, 'cart_remove_failed'), 'error');
            void refetchCart();
          });
        }}
        onCheckout={() => {
          if (!loggedIn) {
            onNavigate('login');
            return;
          }
          setCartOpen(false);
          onNavigate('checkout');
        }}
      />

      <HumanPassRenewModal
        visible={renewOpen}
        onClose={closeHumanPass}
        onRenewed={() => {
          showMessageToast(t('human_pass_renewed_body'), 'success');
          void refetchCart();
        }}
        message={renewMessage}
      />
    </SafeAreaView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    body: { padding: spacing.lg, gap: 10, paddingBottom: spacing.xl * 2 },
    updatesBody: { padding: spacing.lg, gap: 12 },
    group: { gap: 10 },
    sectionTitle: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.mutedForeground,
      marginTop: spacing.sm,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    sessionActions: { gap: 12, marginTop: 4 },
    logoutButton: {
      minHeight: 48,
      height: 48,
      paddingVertical: 12,
    },
    logoutLabel: {
      fontFamily: fonts.medium,
      fontSize: 15,
      color: colors.destructiveForeground,
    },
  });
}
