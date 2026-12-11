/**
 * Cuenta (tab «Más»).
 *
 * Frontera P9 / P10 (misma pantalla, ownership distinto):
 * - **P9:** perfil/avatar, direcciones CRUD, changePassword, logout + privacidad.
 *   Sin CTA eliminar cuenta (P1). `isOAuthOnly` solo afecta el mensaje de contraseña.
 * - **P10:** sección config — inbox notifs, versión, OTA «Buscar actualizaciones», tema.
 *   No reescribir bloques P9 al tocar P10 (y viceversa).
 */

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getPrivacyPolicyUrl } from '../api/account';
import { APP_VERSION_CODE, APP_VERSION_NAME } from '../api/config';
import { changePassword, isOAuthOnlyAccount, updateProfile } from '../api/profile';
import { resolveMediaUrl, type BuyerAddress } from '../api/shop';
import { pickAndUploadImage } from '../api/upload';
import { validatePasswordPolicy } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { NotificationsInboxModal } from '../components/account/NotificationsInboxModal';
import { AccountTabIcon } from '../components/shop/AccountTabIcon';
import { AddressFormModal } from '../components/shop/AddressFormModal';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { t, userErrorMessage } from '../i18n';
import { checkAndFetchOtaUpdate, reloadAfterOtaUpdate } from '../lib/updates/otaUpdates';
import type { NavigateFn } from '../navigation/types';
import {
  useDeleteAddressMutation,
  useMyAddressesQuery,
  useSetDefaultAddressMutation,
} from '../query/shopQueries';
import { logError } from '../telemetry/logger';
import { useTheme, type ThemePreference } from '../theme/ThemeProvider';
import { colors, radius } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

function themeLabel(preference: ThemePreference): string {
  if (preference === 'light') return t('theme_light');
  if (preference === 'dark') return t('theme_dark');
  return t('theme_system');
}

type Props = {
  onNavigate: NavigateFn;
  /** Dentro de BuyerTabShell: sin botón atrás (el tab bar basta). */
  embeddedInTabs?: boolean;
};

export function AccountScreen({ onNavigate, embeddedInTabs }: Props) {
  const { user, logout, refreshMe, emailVerified } = useAuth();
  const { preference, cyclePreference } = useTheme();
  const privacyUrl = getPrivacyPolicyUrl();
  const oauthOnly = isOAuthOnlyAccount(user);

  const addressesQuery = useMyAddressesQuery(Boolean(user) && emailVerified);
  const deleteMutation = useDeleteAddressMutation();
  const setDefaultMutation = useSetDefaultAddressMutation();

  const [nameDraft, setNameDraft] = useState(user?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BuyerAddress | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);

  /** P10 config */
  const [inboxOpen, setInboxOpen] = useState(false);
  const [otaBusy, setOtaBusy] = useState(false);

  // Sync name when user loads / refreshes.
  React.useEffect(() => {
    setNameDraft(user?.name ?? '');
  }, [user?.name]);

  const avatarUri = resolveMediaUrl(user?.avatar ?? null);

  const openPrivacy = () => {
    if (!privacyUrl) {
      Alert.alert(t('account_privacy'), t('account_privacy_missing'));
      return;
    }
    void Linking.openURL(privacyUrl).catch((err) => logError(err, 'account.privacy'));
  };

  const onLogout = () => {
    Alert.alert(t('logout_confirm_title'), t('logout_confirm_body'), [
      { text: t('logout_confirm_cancel'), style: 'cancel' },
      {
        text: t('logout_confirm_yes'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await logout();
            onNavigate('shop');
          })();
        },
      },
    ]);
  };

  const onCheckOta = () => {
    if (otaBusy) return;
    setOtaBusy(true);
    void (async () => {
      try {
        const result = await checkAndFetchOtaUpdate();
        if (result.status === 'disabled') {
          Alert.alert(t('ota_title'), t('ota_disabled'));
          return;
        }
        if (result.status === 'up_to_date') {
          Alert.alert(t('ota_title'), t('ota_up_to_date'));
          return;
        }
        if (result.status === 'error') {
          Alert.alert(t('ota_title'), t('ota_failed'));
          return;
        }
        Alert.alert(t('ota_title'), t('ota_available_body'), [
          { text: t('cancel'), style: 'cancel' },
          {
            text: t('ota_reload'),
            onPress: () => {
              void reloadAfterOtaUpdate().catch((err) => {
                logError(err, 'account.ota.reload');
                Alert.alert(t('ota_title'), t('ota_failed'));
              });
            },
          },
        ]);
      } catch (err) {
        logError(err, 'account.ota');
        Alert.alert(t('ota_title'), t('ota_failed'));
      } finally {
        setOtaBusy(false);
      }
    })();
  };

  const onChangeAvatar = () => {
    if (uploadingAvatar) return;
    void (async () => {
      setUploadingAvatar(true);
      try {
        const url = await pickAndUploadImage('avatar');
        if (!url) return;
        await updateProfile({ avatar: url });
        await refreshMe().catch(() => null);
        Alert.alert(t('account_profile_section'), t('avatar_upload_ok'));
      } catch (err) {
        logError(err, 'account.avatar');
        Alert.alert(
          t('account_profile_section'),
          userErrorMessage(err, 'avatar_upload_failed'),
        );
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
        Alert.alert(t('account_profile_section'), t('account_name_saved'));
      } catch (err) {
        logError(err, 'account.name');
        Alert.alert(
          t('account_profile_section'),
          userErrorMessage(err, 'account_name_save_failed'),
        );
      } finally {
        setSavingName(false);
      }
    })();
  };

  const openCreateAddress = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEditAddress = (addr: BuyerAddress) => {
    setEditing(addr);
    setFormOpen(true);
  };

  const confirmDeleteAddress = (addr: BuyerAddress) => {
    Alert.alert(
      t('address_delete_title'),
      t('address_delete_confirm', {
        name: addr.label || addr.fullName || t('address_label'),
      }),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('checkout_delete_address'),
          style: 'destructive',
          onPress: () => {
            void deleteMutation.mutateAsync(addr.id).catch((err) => {
              Alert.alert(t('address_label'), userErrorMessage(err, 'address_save_failed'));
            });
          },
        },
      ],
    );
  };

  const makeDefault = (addr: BuyerAddress) => {
    void setDefaultMutation.mutateAsync(addr.id).catch((err) => {
      Alert.alert(t('address_label'), userErrorMessage(err, 'address_save_failed'));
    });
  };

  const onChangePassword = () => {
    if (oauthOnly || savingPassword) return;
    if (newPassword !== confirmPassword) {
      Alert.alert(t('password_title'), t('password_mismatch'));
      return;
    }
    const policy = validatePasswordPolicy(newPassword);
    if (policy) {
      Alert.alert(t('password_title'), policy);
      return;
    }
    if (!currentPassword.trim()) {
      Alert.alert(t('password_title'), t('account_password_current_required'));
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
        Alert.alert(t('account_password_section'), t('account_password_changed'), [
          {
            text: t('common_continue'),
            onPress: () => {
              void (async () => {
                await logout();
                onNavigate('login');
              })();
            },
          },
        ]);
      } catch (err) {
        logError(err, 'account.changePassword');
        Alert.alert(
          t('account_password_section'),
          userErrorMessage(err, 'account_password_failed'),
        );
      } finally {
        setSavingPassword(false);
      }
    })();
  };

  const addresses = addressesQuery.data ?? [];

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
        <Text style={styles.title}>{t('account_title')}</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          testID="account-scroll"
        >
          {/* —— Perfil —— */}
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

          {/* —— Direcciones —— */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t('account_addresses_section')}</Text>
            {emailVerified ? (
              <Pressable
                onPress={openCreateAddress}
                style={styles.addBtn}
                testID="account-address-add"
                accessibilityRole="button"
              >
                <Ionicons name="add-circle-outline" size={18} color={colors.accent} />
                <Text style={styles.addBtnText}>{t('checkout_add_address')}</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.card} testID="account-addresses">
            {!emailVerified ? (
              <Text style={styles.hint}>{t('account_addresses_email_gate')}</Text>
            ) : addressesQuery.isLoading ? (
              <ActivityIndicator color={colors.primary} />
            ) : addresses.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.hint}>{t('checkout_no_addresses')}</Text>
                <Button variant="outline" onPress={openCreateAddress} testID="account-address-empty-add">
                  {t('checkout_add_address')}
                </Button>
              </View>
            ) : (
              addresses.map((a, index) => (
                <View
                  key={a.id}
                  style={[styles.addr, index > 0 && styles.addrDivider]}
                  testID={`account-address-${a.id}`}
                >
                  <View style={styles.addrMain}>
                    <Text style={styles.addrTitle}>
                      {a.label || a.fullName || t('address_label')}
                      {a.isDefault ? ` · ${t('checkout_default_address')}` : ''}
                    </Text>
                    <Text style={styles.addrLine}>
                      {[a.line1, a.municipality, a.province].filter(Boolean).join(', ')}
                    </Text>
                    {a.phone ? <Text style={styles.addrLine}>{a.phone}</Text> : null}
                  </View>
                  <View style={styles.addrActions}>
                    {!a.isDefault ? (
                      <Pressable onPress={() => makeDefault(a)} hitSlop={8}>
                        <Text style={styles.actionLink}>{t('checkout_set_default')}</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => openEditAddress(a)}
                      hitSlop={8}
                      accessibilityLabel={t('address_edit_title')}
                    >
                      <Ionicons name="create-outline" size={18} color={colors.primary} />
                    </Pressable>
                    <Pressable
                      onPress={() => confirmDeleteAddress(a)}
                      hitSlop={8}
                      accessibilityLabel={t('address_delete_title')}
                      testID={`account-address-delete-${a.id}`}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.destructive} />
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>

          {/* —— Contraseña —— */}
          <Text style={styles.sectionTitle}>{t('account_password_section')}</Text>
          <View style={styles.card} testID="account-password">
            {oauthOnly ? (
              <Text style={styles.hint} testID="account-password-oauth-only">
                {t('account_password_oauth_only')}
              </Text>
            ) : (
              <>
                <Text style={styles.fieldLabel}>{t('account_password_current')}</Text>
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

          {/* —— Config (P10: notifs / OTA / tema) —— */}
          <Text style={styles.sectionTitle}>{t('account_section_config')}</Text>
          <View style={styles.card} testID="account-config">
            <Text style={styles.hint} testID="account-version">
              {t('account_version', { name: APP_VERSION_NAME, code: APP_VERSION_CODE })}
            </Text>
            <Button
              variant="outline"
              onPress={() => setInboxOpen(true)}
              testID="account-notifications"
            >
              {t('notif_open')}
            </Button>
            <Button
              variant="outline"
              onPress={onCheckOta}
              loading={otaBusy}
              testID="account-ota-check"
            >
              {t('ota_check')}
            </Button>
            <Button variant="outline" onPress={cyclePreference} testID="account-theme">
              {t('theme_cycle', { current: themeLabel(preference) })}
            </Button>
          </View>

          {/* —— Sesión / legales —— */}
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
      </KeyboardAvoidingView>

      <AddressFormModal
        visible={formOpen}
        initial={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={() => {
          void addressesQuery.refetch();
        }}
      />

      <NotificationsInboxModal visible={inboxOpen} onClose={() => setInboxOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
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
  hint: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground, lineHeight: 18 },
  emptyBox: { gap: 10 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addBtnText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent },
  addr: {
    gap: 8,
  },
  addrDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 10,
    marginTop: 2,
  },
  addrMain: { gap: 2 },
  addrTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.foreground },
  addrLine: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
  addrActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  actionLink: { fontFamily: fonts.semibold, fontSize: 12, color: colors.accent },
  sessionActions: { gap: 12, marginTop: 4 },
});
