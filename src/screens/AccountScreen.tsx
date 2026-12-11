/**
 * Cuenta: política de privacidad.
 */

import React from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getPrivacyPolicyUrl } from '../api/account';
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
  const privacyUrl = getPrivacyPolicyUrl();

  const openPrivacy = () => {
    if (!privacyUrl) {
      Alert.alert(t('account_privacy'), t('account_privacy_missing'));
      return;
    }
    void Linking.openURL(privacyUrl).catch((err) => logError(err, 'account.privacy'));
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
});
