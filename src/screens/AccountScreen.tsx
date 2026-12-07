/**
 * Cuenta: política de privacidad + borrado (Play Store).
 * Sin endpoint en guía 01 → UI + enlace web + cierre de sesión local.
 */

import React, { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  getAccountDeletionUrl,
  getPrivacyPolicyUrl,
  requestAccountDeletionLocal,
} from '../api/account';
import { Button } from '../components/ui/Button';
import { t } from '../i18n';
import type { NavigateFn } from '../navigation/types';
import { logError } from '../telemetry/logger';
import { colors } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
};

export function AccountScreen({ onNavigate }: Props) {
  const [busy, setBusy] = useState(false);
  const privacyUrl = getPrivacyPolicyUrl();
  const deletionUrl = getAccountDeletionUrl();

  const openPrivacy = () => {
    if (!privacyUrl) {
      Alert.alert(t('account_privacy'), t('account_privacy_missing'));
      return;
    }
    void Linking.openURL(privacyUrl).catch((err) => logError(err, 'account.privacy'));
  };

  const onDelete = () => {
    Alert.alert(t('account_delete_title'), t('account_delete_body'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('account_delete_confirm'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setBusy(true);
            try {
              if (!deletionUrl) {
                Alert.alert(t('account_delete_title'), t('account_delete_no_endpoint'));
              }
              const { openedWeb } = await requestAccountDeletionLocal();
              Alert.alert(
                t('account_delete_title'),
                openedWeb ? t('account_delete_done_local') : t('account_delete_no_endpoint'),
              );
              onNavigate('login');
            } catch (err) {
              logError(err, 'account.delete');
              Alert.alert(t('account_delete_title'), t('error_generic'));
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']} testID="account-screen">
      <View style={styles.header}>
        <Pressable
          onPress={() => onNavigate('shop')}
          hitSlop={10}
          accessibilityLabel={t('back_to_shop')}
          testID="account-back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={styles.title}>{t('account_title')}</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={styles.body}>
        <Button variant="outline" onPress={openPrivacy} testID="account-privacy">
          {t('account_privacy')}
        </Button>
        {deletionUrl ? (
          <Button
            variant="outline"
            onPress={() => {
              void Linking.openURL(deletionUrl).catch((err) => logError(err, 'account.deleteWeb'));
            }}
            testID="account-delete-web"
          >
            {t('account_delete_web')}
          </Button>
        ) : null}
        <Button
          onPress={onDelete}
          loading={busy}
          testID="account-delete"
          style={styles.deleteBtn}
        >
          {t('account_delete')}
        </Button>
        <Text style={styles.hint}>{t('account_delete_no_endpoint')}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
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
  body: { padding: spacing.lg, gap: 12 },
  deleteBtn: { backgroundColor: colors.destructive },
  hint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.mutedForeground,
    lineHeight: 18,
    marginTop: 8,
  },
});
