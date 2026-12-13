import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  fetchProductPickupBranches,
  paymentMethodsFromSellerFlags,
  type CatalogPaymentMethod,
} from '../../../api/shop';
import type { PickupBranch } from '../../../api/types';
import { t } from '../../../i18n';
import { type ColorTokens, radius } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';
import { ProductInfoChip } from './ProductInfoChip';
import { parsePickupSchedule, weekdayLabelKey } from './pickupSchedule';

type Props = {
  visible: boolean;
  onClose: () => void;
  productId: string;
  sellerName?: string;
};

function paymentLabel(method: CatalogPaymentMethod): string {
  switch (method) {
    case 'efectivo':
      return t('checkout_pay_efectivo');
    case 'zelle':
      return t('checkout_pay_zelle');
    case 'cash':
      return t('checkout_pay_cash');
    case 'transfermovil':
      return t('method_transfermovil');
    case 'laberinto':
      return t('checkout_pay_laberinto');
  }
}

function paymentIcon(
  method: CatalogPaymentMethod,
):
  | 'wallet-outline'
  | 'card-outline'
  | 'phone-portrait-outline'
  | 'storefront-outline' {
  switch (method) {
    case 'efectivo':
      return 'wallet-outline';
    case 'zelle':
    case 'laberinto':
      return 'card-outline';
    case 'cash':
      return 'storefront-outline';
    case 'transfermovil':
      return 'phone-portrait-outline';
  }
}

function BranchCard({ branch, colors }: { branch: PickupBranch; colors: ColorTokens }) {
  const styles = useMemo(() => createStyles(colors), [colors]);
  const methods = paymentMethodsFromSellerFlags({
    acceptsEfectivo: branch.acceptsEfectivo,
    acceptsZelle: branch.acceptsZelle,
    acceptsPayAtPickup: branch.acceptsPayAtPickup,
    acceptsTransfermovilPayment: branch.acceptsTransfermovilPayment,
    acceptsLaberintoPayment: branch.acceptsLaberintoPayment,
  });
  const hours = parsePickupSchedule(branch.schedule, (i) => t(weekdayLabelKey(i)));

  return (
    <View style={styles.card} testID={`product-branch-card-${branch.id}`}>
      <View style={styles.cardHeader}>
        <Ionicons name="storefront-outline" size={18} color={colors.foreground} />
        <Text style={styles.branchName} numberOfLines={2}>
          {branch.name}
        </Text>
        {branch.isDefault ? (
          <ProductInfoChip
            label={t('product_modal_branch_principal')}
            outlined
            testID={`product-branch-principal-${branch.id}`}
          />
        ) : null}
      </View>

      {branch.address?.trim() ? (
        <View style={styles.addressRow}>
          <Ionicons name="location-outline" size={14} color={colors.mutedForeground} />
          <Text style={styles.addressText}>{branch.address.trim()}</Text>
        </View>
      ) : null}

      {methods.length > 0 ? (
        <View style={styles.paymentsRow}>
          <View style={styles.paymentsLabelRow}>
            <Ionicons name="wallet-outline" size={14} color={colors.mutedForeground} />
            <Text style={styles.paymentsLabel}>{t('product_modal_branch_payments')}</Text>
          </View>
          <View style={styles.paymentsChips}>
            {methods.map((m) => (
              <ProductInfoChip
                key={m}
                icon={paymentIcon(m)}
                label={paymentLabel(m)}
                testID={`product-branch-pay-${branch.id}-${m}`}
              />
            ))}
          </View>
        </View>
      ) : null}

      {hours.length > 0 ? (
        <View style={styles.hoursBox}>
          <View style={styles.hoursHeader}>
            <Ionicons name="calendar-outline" size={14} color={colors.mutedForeground} />
            <Text style={styles.hoursTitle}>{t('product_modal_branch_hours')}</Text>
          </View>
          {hours.map((line, idx) => (
            <Text key={`${branch.id}-h-${idx}`} style={styles.hoursLine}>
              {line.hours ? `${line.label}: ${line.hours}` : line.label}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Bottom sheet informativo: sedes de recogida + horarios (solo lectura). */
export function ProductPickupBranchesSheet({
  visible,
  onClose,
  productId,
  sellerName,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [branches, setBranches] = useState<PickupBranch[]>([]);

  useEffect(() => {
    if (!visible || !productId) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    setBranches([]);
    fetchProductPickupBranches(productId)
      .then((list) => {
        if (!cancelled) setBranches(list);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, productId]);

  const seller = sellerName?.trim() || t('product_modal_seller_label');

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={styles.backdropDismiss}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common_close')}
          testID="product-branches-backdrop"
        />
        <View
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
          testID="product-branches-sheet"
        >
          <View style={styles.handleWrap} accessibilityElementsHidden>
            <View style={styles.handle} />
          </View>
          <View style={styles.sheetHeader}>
            <Ionicons name="calendar-outline" size={20} color={colors.foreground} />
            <Text style={styles.sheetTitle}>{t('product_modal_branches_title')}</Text>
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel={t('common_close')}
              testID="product-branches-close"
            >
              <Ionicons name="close" size={20} color={colors.foreground} />
            </Pressable>
          </View>
          <Text style={styles.sheetIntro}>
            {t('product_modal_branches_intro_prefix')}
            <Text style={styles.sellerBold}>{seller}</Text>
            {t('product_modal_branches_intro_suffix')}
          </Text>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {loading ? (
              <View style={styles.centerState} testID="product-branches-loading">
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : error ? (
              <Text style={styles.emptyText} testID="product-branches-error">
                {t('product_modal_branches_load_error')}
              </Text>
            ) : branches.length === 0 ? (
              <Text style={styles.emptyText} testID="product-branches-empty">
                {t('product_modal_branches_empty')}
              </Text>
            ) : (
              branches.map((b) => <BranchCard key={b.id} branch={b} colors={colors} />)
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'flex-end',
    },
    backdropDismiss: {
      flex: 1,
    },
    sheet: {
      maxHeight: '88%',
      backgroundColor: colors.card,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
    },
    handleWrap: {
      alignItems: 'center',
      paddingVertical: 6,
    },
    handle: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 4,
    },
    sheetTitle: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 17,
      color: colors.foreground,
    },
    closeBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
    },
    sheetIntro: {
      marginTop: 8,
      marginBottom: spacing.md,
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.mutedForeground,
    },
    sellerBold: {
      fontFamily: fonts.bold,
      color: colors.foreground,
    },
    scroll: {
      flexGrow: 0,
    },
    scrollContent: {
      paddingBottom: spacing.md,
      gap: spacing.md,
    },
    centerState: {
      paddingVertical: spacing['2xl'],
      alignItems: 'center',
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      textAlign: 'center',
      paddingVertical: spacing.xl,
    },
    card: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: spacing.md,
      backgroundColor: colors.card,
      gap: 10,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
    },
    branchName: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.foreground,
      flexShrink: 1,
    },
    addressRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
    },
    addressText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.mutedForeground,
    },
    paymentsRow: {
      gap: 8,
    },
    paymentsLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    paymentsLabel: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: colors.mutedForeground,
    },
    paymentsChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    hoursBox: {
      backgroundColor: colors.secondary,
      borderRadius: radius.md,
      padding: spacing.md,
      gap: 6,
    },
    hoursHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 2,
    },
    hoursTitle: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: colors.mutedForeground,
    },
    hoursLine: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.foreground,
      lineHeight: 20,
    },
  });
}
