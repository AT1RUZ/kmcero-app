import React from 'react';
import { StyleSheet, Text, TextStyle } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';

type Props = {
  children: React.ReactNode;
  style?: TextStyle;
  error?: boolean;
};

export function Label({ children, style, error }: Props) {
  const { colors } = useTheme();
  return (
    <Text
      style={[
        styles.label,
        { color: error ? colors.destructive : colors.foreground },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: {
    fontFamily: fonts.medium,
    fontSize: 14,
    marginBottom: 6,
  },
});
