/**
 * Cuerpo de pantallas hijas del hub «Más» (C4).
 * El `ShopHeader` de app lo pone AccountScreen; aquí solo atrás + título + contenido.
 */

import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../i18n';
import type { ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  title: string;
  onBack: () => void;
  children: React.ReactNode;
  testID?: string;
};

export function AccountPanelShell({ title, onBack, children, testID }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.bodyChrome}>
        <Pressable
          onPress={onBack}
          hitSlop={10}
          accessibilityLabel={t('more_back')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.backRow, pressed && { opacity: 0.75 }]}
          testID="account-panel-back"
        >
          <Ionicons name="arrow-back" size={20} color={colors.foreground} />
          <Text style={styles.backText}>{t('more_back')}</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: { flex: 1 },
    bodyChrome: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      gap: 8,
    },
    backRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      alignSelf: 'flex-start',
    },
    backText: {
      fontFamily: fonts.medium,
      fontSize: 15,
      color: colors.foreground,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 22,
      color: colors.foreground,
    },
  });
}
