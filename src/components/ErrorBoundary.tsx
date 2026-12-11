import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { t } from '../i18n';
import { logError } from '../telemetry/logger';
import { colors } from '../theme/colors';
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
    return (
      <View style={styles.root} testID="error-boundary">
        <Text style={styles.title}>{t('error_boundary_title')}</Text>
        <Text style={styles.body}>{t('error_boundary_body')}</Text>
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
    backgroundColor: colors.background,
  },
  title: { fontFamily: fonts.bold, fontSize: 20, color: colors.foreground, textAlign: 'center' },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.mutedForeground,
    textAlign: 'center',
    lineHeight: 20,
  },
});
