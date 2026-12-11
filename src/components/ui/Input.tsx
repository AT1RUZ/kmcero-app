import React from 'react';
import { StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';

type Props = TextInputProps & {
  error?: boolean;
  containerStyle?: ViewStyle;
  rightElement?: React.ReactNode;
};

export function Input({ error, containerStyle, rightElement, style, ...props }: Props) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.wrap,
        {
          borderColor: error ? colors.destructive : colors.input,
          backgroundColor: colors.card,
        },
        containerStyle,
      ]}
    >
      <TextInput
        placeholderTextColor={colors.mutedForeground}
        style={[
          styles.input,
          { color: colors.foreground },
          style,
          rightElement ? { paddingRight: 40 } : null,
        ]}
        {...props}
      />
      {rightElement ? <View style={styles.right}>{rightElement}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    borderWidth: 1,
    borderRadius: radius.md,
    minHeight: 40,
    justifyContent: 'center',
  },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  right: {
    position: 'absolute',
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
});
