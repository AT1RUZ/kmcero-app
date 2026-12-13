/**
 * Pantalla hija hub Más → Direcciones/Contactos (C1 / C14 / C20).
 * Listado + CRUD vía AddressFormModal (zip oculto en form; API envía default).
 */

import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BuyerAddress } from '../../api/shop';
import { useAuth } from '../../auth/AuthContext';
import { AddressFormModal } from '../shop/AddressFormModal';
import { Button } from '../ui/Button';
import { t, userErrorMessage } from '../../i18n';
import { showConfirmDialog, showMessageToast } from '../../lib/feedback';
import {
  useDeleteAddressMutation,
  useMyAddressesQuery,
  useSetDefaultAddressMutation,
} from '../../query/shopQueries';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

export function AccountAddressesPanel() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user, emailVerified } = useAuth();
  const addressesQuery = useMyAddressesQuery(Boolean(user) && emailVerified);
  const deleteMutation = useDeleteAddressMutation();
  const setDefaultMutation = useSetDefaultAddressMutation();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BuyerAddress | null>(null);

  const openCreateAddress = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEditAddress = (addr: BuyerAddress) => {
    setEditing(addr);
    setFormOpen(true);
  };

  const confirmDeleteAddress = (addr: BuyerAddress) => {
    showConfirmDialog({
      title: t('address_delete_title'),
      message: t('address_delete_confirm', {
        name: addr.label || addr.fullName || t('address_label'),
      }),
      confirmLabel: t('checkout_delete_address'),
      destructive: true,
      testID: 'address-delete-confirm',
      onConfirm: () => {
        void deleteMutation.mutateAsync(addr.id).catch((err) => {
          showMessageToast(userErrorMessage(err, 'address_save_failed'), 'error');
        });
      },
    });
  };

  const makeDefault = (addr: BuyerAddress) => {
    void setDefaultMutation.mutateAsync(addr.id).catch((err) => {
      showMessageToast(userErrorMessage(err, 'address_save_failed'), 'error');
    });
  };

  const addresses = addressesQuery.data ?? [];

  return (
    <>
      <ScrollView contentContainerStyle={styles.body} testID="account-addresses-panel">
        {/* Título en cuerpo vía AccountPanelShell; aquí solo CTA de alta. */}
        {emailVerified ? (
          <View style={styles.toolbar}>
            <Pressable
              onPress={openCreateAddress}
              style={styles.addBtn}
              testID="account-address-add"
              accessibilityRole="button"
            >
              <Ionicons name="add-circle-outline" size={18} color={colors.accent} />
              <Text style={styles.addBtnText}>{t('account_addresses_add')}</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.list} testID="account-addresses">
          {!emailVerified ? (
            <View style={styles.card}>
              <Text style={styles.hint}>{t('account_addresses_email_gate')}</Text>
            </View>
          ) : addressesQuery.isLoading ? (
            <View style={styles.card}>
              <ActivityIndicator color={colors.primary} testID="account-addresses-loading" />
            </View>
          ) : addressesQuery.isError ? (
            <View style={[styles.card, styles.emptyBox]} testID="account-addresses-error">
              <Text style={styles.hint}>
                {userErrorMessage(addressesQuery.error, 'address_load_failed')}
              </Text>
              <Button
                variant="outline"
                onPress={() => void addressesQuery.refetch()}
                testID="account-addresses-retry"
              >
                {t('common_retry')}
              </Button>
            </View>
          ) : addresses.length === 0 ? (
            <View style={[styles.card, styles.emptyBox]}>
              <Text style={styles.hint}>{t('checkout_no_addresses')}</Text>
              <Button variant="outline" onPress={openCreateAddress} testID="account-address-empty-add">
                {t('account_addresses_add')}
              </Button>
            </View>
          ) : (
            addresses.map((a) => (
              <View
                key={a.id}
                style={[styles.card, styles.addr]}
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
                    style={styles.actionBtn}
                    accessibilityRole="button"
                    accessibilityLabel={t('checkout_edit_address')}
                    testID={`account-address-edit-${a.id}`}
                  >
                    <Ionicons name="create-outline" size={16} color={colors.primary} />
                    <Text style={styles.actionBtnText}>{t('checkout_edit_address')}</Text>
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
      </ScrollView>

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
    </>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    body: {
      paddingHorizontal: spacing.lg,
      gap: 10,
      paddingBottom: spacing.xl * 2,
    },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      marginTop: spacing.sm,
    },
    list: { gap: spacing.sm },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      gap: 10,
    },
    hint: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground, lineHeight: 18 },
    emptyBox: { gap: 10 },
    addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    addBtnText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent },
    addr: { gap: 8 },
    addrMain: { gap: 2 },
    addrTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.foreground },
    addrLine: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
    addrActions: { flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
    actionLink: { fontFamily: fonts.semibold, fontSize: 12, color: colors.accent },
    actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    actionBtnText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.primary },
  });
}
