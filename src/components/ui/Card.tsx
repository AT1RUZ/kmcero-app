import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/spacing';

type Props = {
  children: React.ReactNode;
  style?: ViewStyle;
};

export function Card({ children, style }: Props) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.cardGlass,
          borderColor: colors.overlayLight,
          shadowColor: colors.black,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function CardHeader({ children, style }: Props) {
  return <View style={[styles.header, style]}>{children}</View>;
}

export function CardContent({ children, style }: Props) {
  return <View style={[styles.content, style]}>{children}</View>;
}

export function CardFooter({ children, style }: Props) {
  return <View style={[styles.footer, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderRadius: radius.lg,
    borderWidth: 1,
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm,
    alignItems: 'center',
    gap: 4,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
});
