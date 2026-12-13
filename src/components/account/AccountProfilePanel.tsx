import { useTheme } from '../../theme/ThemeProvider';
/**
 * Pantalla hija hub Más → Perfil (+ contraseña). Contenido migrado de AccountScreen P9.
 */

import React, { useState, useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { changePassword, isOAuthOnlyAccount, updateProfile } from '../../api/profile';
import { resolveMediaUrl } from '../../api/shop';
import { pickAndUploadImage } from '../../api/upload';
import { validatePasswordPolicy } from '../../api/auth';
import { useAuth } from '../../auth/AuthContext';
import { navigateAfterLogout } from '../../auth/authNavigation';
import { AccountTabIcon } from '../shop/AccountTabIcon';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { t, userErrorMessage } from '../../i18n';
import { showConfirmDialog, showMessageToast } from '../../lib/feedback';
import type { NavigateFn } from '../../navigation/types';
import { logError } from '../../telemetry/logger';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
};

export function AccountProfilePanel({ onNavigate }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user, logout, refreshMe } = useAuth();
  const oauthOnly = isOAuthOnlyAccount(user);

  const [nameDraft, setNameDraft] = useState(user?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);

  React.useEffect(() => {
    setNameDraft(user?.name ?? '');
  }, [user?.name]);

  const avatarUri = resolveMediaUrl(user?.avatar ?? null);

  const onChangeAvatar = () => {
    if (uploadingAvatar) return;
    void (async () => {
      setUploadingAvatar(true);
      try {
        const url = await pickAndUploadImage('avatar');
        if (!url) return;
        await updateProfile({ avatar: url });
        await refreshMe().catch(() => null);
        showMessageToast(t('avatar_upload_ok'), 'success');
      } catch (err) {
        logError(err, 'account.avatar');
        showMessageToast(userErrorMessage(err, 'avatar_upload_failed'), 'error');
      } finally {
        setUploadingAvatar(false);
      }
    })();
  };

  const onSaveName = () => {
    if (savingName) return;
    const next = nameDraft.trim();
    if (!next || next === (user?.name ?? '').trim()) return;
    void (async () => {
      setSavingName(true);
      try {
        await updateProfile({ name: next });
        await refreshMe().catch(() => null);
        showMessageToast(t('account_name_saved'), 'success');
      } catch (err) {
        logError(err, 'account.name');
        showMessageToast(userErrorMessage(err, 'account_name_save_failed'), 'error');
      } finally {
        setSavingName(false);
      }
    })();
  };

  const onChangePassword = () => {
    if (oauthOnly || savingPassword) return;
    if (newPassword !== confirmPassword) {
      showMessageToast(t('password_mismatch'), 'info');
      return;
    }
    const policy = validatePasswordPolicy(newPassword);
    if (policy) {
      showMessageToast(policy, 'info');
      return;
    }
    if (!currentPassword.trim()) {
      showMessageToast(t('account_password_current_required'), 'info');
      return;
    }
    void (async () => {
      setSavingPassword(true);
      try {
        await changePassword({
          currentPassword,
          newPassword,
        });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        showConfirmDialog({
          title: t('account_password_section'),
          message: t('account_password_changed'),
          confirmLabel: t('common_continue'),
          cancelLabel: null,
          testID: 'account-password-changed',
          onConfirm: () => {
            void (async () => {
              await logout();
              navigateAfterLogout(onNavigate);
            })();
          },
        });
      } catch (err) {
        logError(err, 'account.changePassword');
        showMessageToast(userErrorMessage(err, 'account_password_failed'), 'error');
      } finally {
        setSavingPassword(false);
      }
    })();
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
    >
      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        testID="account-profile-panel"
      >
        <Text style={styles.sectionTitle}>{t('account_profile_section')}</Text>
        <View style={styles.card} testID="account-profile">
          <View style={styles.profileRow}>
            <Pressable
              onPress={onChangeAvatar}
              disabled={uploadingAvatar}
              accessibilityRole="button"
              accessibilityLabel={t('avatar_upload')}
              testID="account-avatar"
            >
              <AccountTabIcon avatarUrl={avatarUri} size={72} color={colors.mutedForeground} />
              <Text style={styles.avatarHint}>
                {uploadingAvatar ? '…' : t('avatar_upload')}
              </Text>
            </Pressable>
            <View style={styles.profileMeta}>
              <Text style={styles.email} numberOfLines={2}>
                {user?.email ?? '—'}
              </Text>
              <Text style={styles.fieldLabel}>{t('account_name_label')}</Text>
              <Input
                value={nameDraft}
                onChangeText={setNameDraft}
                editable={!savingName}
                autoCapitalize="words"
                testID="account-name-input"
              />
              <Button
                size="sm"
                variant="outline"
                onPress={onSaveName}
                loading={savingName}
                disabled={
                  savingName ||
                  !nameDraft.trim() ||
                  nameDraft.trim() === (user?.name ?? '').trim()
                }
                testID="account-name-save"
              >
                {t('account_name_save')}
              </Button>
            </View>
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t('account_password_section')}</Text>
        <View style={styles.card} testID="account-password">
          {oauthOnly ? (
            <Text style={styles.hint} testID="account-password-oauth-only">
              {t('account_password_oauth_only')}
            </Text>
          ) : (
            <>
              <View style={styles.passwordLabelRow}>
                <Text style={[styles.fieldLabel, styles.passwordLabelFlex]}>
                  {t('account_password_current')}
                </Text>
                <Pressable
                  onPress={() =>
                    onNavigate('recuperar', {
                      email: user?.email ?? undefined,
                      from: 'perfil',
                    })
                  }
                  hitSlop={8}
                  accessibilityRole="button"
                  testID="account-password-forgot"
                >
                  <Text style={styles.forgotLink}>{t('account_password_forgot')}</Text>
                </Pressable>
              </View>
              <Text style={styles.forgotHint}>{t('account_password_forgot_hint')}</Text>
              <Input
                value={currentPassword}
                onChangeText={setCurrentPassword}
                secureTextEntry={!showCurrent}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!savingPassword}
                testID="account-password-current"
                rightElement={
                  <Pressable onPress={() => setShowCurrent((v) => !v)} hitSlop={8}>
                    <Ionicons
                      name={showCurrent ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color={colors.mutedForeground}
                    />
                  </Pressable>
                }
              />
              <Text style={styles.fieldLabel}>{t('account_password_new')}</Text>
              <Input
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry={!showNew}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!savingPassword}
                testID="account-password-new"
                rightElement={
                  <Pressable onPress={() => setShowNew((v) => !v)} hitSlop={8}>
                    <Ionicons
                      name={showNew ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color={colors.mutedForeground}
                    />
                  </Pressable>
                }
              />
              <Text style={styles.fieldLabel}>{t('account_password_confirm')}</Text>
              <Input
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showNew}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!savingPassword}
                testID="account-password-confirm"
              />
              <Button
                onPress={onChangePassword}
                loading={savingPassword}
                disabled={savingPassword}
                testID="account-password-submit"
              >
                {t('account_password_submit')}
              </Button>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  flex: { flex: 1 },
  body: {
    paddingHorizontal: spacing.lg,
    gap: 10,
    paddingBottom: spacing.xl * 2,
  },
  sectionTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.mutedForeground,
    marginTop: spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 10,
  },
  profileRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  profileMeta: { flex: 1, gap: 6 },
  avatarHint: {
    marginTop: 6,
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.accent,
  },
  email: { fontFamily: fonts.semibold, fontSize: 14, color: colors.foreground },
  fieldLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: 4,
  },
  passwordLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  passwordLabelFlex: { flex: 1, marginTop: 0 },
  forgotLink: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.accent,
  },
  forgotHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.mutedForeground,
    lineHeight: 16,
    marginTop: -4,
  },
  hint: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground, lineHeight: 18 },
});
}
