import { useTheme } from '../../theme/ThemeProvider';
/**
 * Dropdown de ordenación del catálogo (C8) — expandible, no cycle-tap.
 */

import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t, type I18nKey } from '../../i18n';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

export type ShopSortBy = 'featured' | 'price-low' | 'price-high' | 'newest';

export type ShopSortOption = {
  value: ShopSortBy;
  labelKey: I18nKey;
};

export const SHOP_SORT_OPTIONS: readonly ShopSortOption[] = [
  { value: 'featured', labelKey: 'shop_sort_featured' },
  { value: 'price-low', labelKey: 'shop_sort_price_low' },
  { value: 'price-high', labelKey: 'shop_sort_price_high' },
  { value: 'newest', labelKey: 'shop_sort_newest' },
] as const;

export function shopSortLabelKey(value: ShopSortBy): I18nKey {
  const found = SHOP_SORT_OPTIONS.find((o) => o.value === value);
  return found?.labelKey ?? 'shop_sort_featured';
}

type Props = {
  value: ShopSortBy;
  onChange: (value: ShopSortBy) => void;
  testID?: string;
};

export function SortDropdown({ value, onChange, testID = 'shop-sort-dropdown' }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  const label = useMemo(() => t(shopSortLabelKey(value)), [value]);

  const select = (next: ShopSortBy) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        style={styles.trigger}
        onPress={() => setOpen(true)}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={t('shop_sort_a11y', { label })}
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.triggerText} numberOfLines={1}>
          {label}
        </Text>
        <Ionicons name="chevron-down" size={14} color={colors.foreground} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
            testID={`${testID}-backdrop`}
            accessibilityRole="button"
            accessibilityLabel={t('common_close')}
          />
          <View style={styles.menu} testID={`${testID}-menu`}>
            <Text style={styles.menuTitle}>{t('shop_sort_title')}</Text>
            {SHOP_SORT_OPTIONS.map((opt) => {
              const active = opt.value === value;
              return (
                <Pressable
                  key={opt.value}
                  style={[styles.option, active && styles.optionActive]}
                  onPress={() => select(opt.value)}
                  testID={`${testID}-option-${opt.value}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.optionText, active && styles.optionTextActive]}>
                    {t(opt.labelKey)}
                  </Text>
                  {active ? (
                    <Ionicons name="checkmark" size={16} color={colors.primary} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(26,27,46,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(26,27,46,0.15)',
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: 160,
  },
  triggerText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.foreground,
    flexShrink: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  menu: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
    zIndex: 1,
  },
  menuTitle: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.mutedForeground,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  optionActive: {
    backgroundColor: 'rgba(26,27,46,0.06)',
  },
  optionText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.foreground,
    flex: 1,
  },
  optionTextActive: {
    color: colors.primary,
    fontFamily: fonts.semibold,
  },
});
}
