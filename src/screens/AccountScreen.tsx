import { useTheme } from '../theme/ThemeProvider';
/**
 * Hub «Más» (C4): botones con iconos → pantallas hijas.
 * C6 Contactos / C18 feedback / C21 logout → login.
 *
 * Frontera ownership:
 * - **P2:** hub + contactos + feedback.
 * - **P9:** perfil / direcciones / logout (paneles).
 * - **P10:** settings / notifs (paneles).
 */

import React, { useCallback, useEffect, useMemo } from 'react';
import {
  BackHandler,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getPrivacyPolicyUrl } from '../api/account';
import { useAuth } from '../auth/AuthContext';
import { navigateAfterLogout } from '../auth/authNavigation';
import { AccountAddressesPanel } from '../components/account/AccountAddressesPanel';
import { AccountPanelShell } from '../components/account/AccountPanelShell';
import { AccountProfilePanel } from '../components/account/AccountProfilePanel';
import { AccountSettingsPanel } from '../components/account/AccountSettingsPanel';
import { DevFeedbackPanel } from '../components/account/DevFeedbackPanel';
import { MoreHubRow } from '../components/account/MoreHubRow';
import { NotificationsInboxModal } from '../components/account/NotificationsInboxModal';
import { Button } from '../components/ui/Button';
import { t } from '../i18n';
import { showConfirmDialog, showMessageToast } from '../lib/feedback';
import {
  CUENTA_HUB_GROUPS,
  cuentaSectionTitleKey,
  isCuentaSection,
} from '../navigation/cuentaHub';
import type { NavigateFn, ScreenParams } from '../navigation/types';
import { ContactsScreen } from './ContactsScreen';
import { logError } from '../telemetry/logger';
import { BOTTOM_PILL_CONTENT_GAP, type ColorTokens } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  /** Params de ruta `cuenta` (`section` abre hija). */
  params?: ScreenParams['cuenta'];
  /** Dentro de BuyerTabShell: sin botón atrás (el tab bar basta). */
  embeddedInTabs?: boolean;
};

export function AccountScreen({ onNavigate, params, embeddedInTabs }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { logout } = useAuth();
  const privacyUrl = getPrivacyPolicyUrl();
  const section = isCuentaSection(params?.section) ? params.section : null;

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

  const openPrivacy = () => {
    if (!privacyUrl) {
      showMessageToast(t('account_privacy_missing'), 'info');
      return;
    }
    void Linking.openURL(privacyUrl).catch((err) => logError(err, 'account.privacy'));
  };

  const onLogout = () => {
    showConfirmDialog({
      title: t('logout_confirm_title'),
      message: t('logout_confirm_body'),
      confirmLabel: t('logout_confirm_yes'),
      cancelLabel: t('logout_confirm_cancel'),
      destructive: true,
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
    if (action.kind === 'orders') {
      onNavigate('pedidos');
      return;
    }
    onNavigate('cuenta', { section: action.section });
  };

  if (section === 'contacts') {
    return <ContactsScreen onBack={closeSection} />;
  }

  if (section === 'developerFeedback') {
    return <DevFeedbackPanel onBack={closeSection} />;
  }

  if (section === 'profile') {
    return (
      <AccountPanelShell
        title={t(cuentaSectionTitleKey('profile'))}
        onBack={closeSection}
        testID="account-profile-panel-shell"
      >
        <AccountProfilePanel onNavigate={onNavigate} />
      </AccountPanelShell>
    );
  }

  if (section === 'addresses') {
    return (
      <AccountPanelShell
        title={t(cuentaSectionTitleKey('addresses'))}
        onBack={closeSection}
        testID="account-addresses-panel-shell"
      >
        <AccountAddressesPanel />
      </AccountPanelShell>
    );
  }

  if (section === 'settings') {
    return (
      <AccountPanelShell
        title={t(cuentaSectionTitleKey('settings'))}
        onBack={closeSection}
        testID="account-settings-panel-shell"
      >
        <AccountSettingsPanel />
      </AccountPanelShell>
    );
  }

  if (section === 'notifications') {
    return (
      <>
        <AccountPanelShell
          title={t(cuentaSectionTitleKey('notifications'))}
          onBack={closeSection}
          testID="account-notifications-panel-shell"
        >
          <View style={styles.flex} />
        </AccountPanelShell>
        <NotificationsInboxModal visible onClose={closeSection} />
      </>
    );
  }

  // —— Hub «Más» ——
  return (
    <SafeAreaView style={styles.safe} edges={['top']} testID="account-screen">
      <View style={styles.header}>
        {embeddedInTabs ? (
          <View style={{ width: 22 }} />
        ) : (
          <Pressable
            onPress={() => onNavigate('shop')}
            hitSlop={10}
            accessibilityLabel={t('back_to_shop')}
            testID="account-back"
          >
            <Ionicons name="arrow-back" size={22} color={colors.foreground} />
          </Pressable>
        )}
        <Text style={styles.title}>{t('more_title')}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          embeddedInTabs && { paddingBottom: BOTTOM_PILL_CONTENT_GAP + spacing.lg },
        ]}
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
                onPress={() => onHubAction(row.action)}
                testID={row.testID}
              />
            ))}
          </View>
        ))}

        <Text style={styles.sectionTitle}>{t('account_session_section')}</Text>
        <View style={styles.sessionActions}>
          <Button variant="outline" onPress={openPrivacy} testID="account-privacy">
            {t('account_privacy')}
          </Button>
          <Button variant="outline" onPress={onLogout} testID="account-logout">
            {t('logout_action')}
          </Button>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    height: 56,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontFamily: fonts.bold, fontSize: 17, color: colors.foreground },
  body: { padding: spacing.lg, gap: 10, paddingBottom: spacing.xl * 2 },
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
});
}
