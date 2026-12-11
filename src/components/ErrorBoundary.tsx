import React from 'react';
import { Appearance, StyleSheet, Text, View } from 'react-native';
import { t } from '../i18n';
import { logError } from '../telemetry/logger';
import { colorsForScheme } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { Button } from './ui/Button';

type Props = { children: React.ReactNode };
type State = { hasError: boolean };

/** Último recurso ante errores de render: pantalla neutra con reintento, sin detalles técnicos. */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    // Detalle técnico solo a consola / telemetría (__DEV__ vía logger), nunca a la UI.
    logError(error, 'ui.errorBoundary');
  }

  private reset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    const scheme = Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
    const colors = colorsForScheme(scheme);
    return (
      <View
        style={[styles.root, { backgroundColor: colors.background }]}
        testID="error-boundary"
      >
        <Text style={[styles.title, { color: colors.foreground }]}>
          {t('error_boundary_title')}
        </Text>
        <Text style={[styles.body, { color: colors.mutedForeground }]}>
          {t('error_boundary_body')}
        </Text>
        <Button onPress={this.reset} testID="error-boundary-retry">
          {t('common_retry')}
        </Button>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    gap: 16,
  },
  title: { fontFamily: fonts.bold, fontSize: 20, textAlign: 'center' },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
