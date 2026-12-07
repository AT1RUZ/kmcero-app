import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../api/errors';
import { t } from '../i18n';
import { logError } from '../telemetry/logger';
import { colors } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { Button } from './ui/Button';

type Props = { children: React.ReactNode };
type State = { hasError: boolean; devDetail: string | null };

function formatDevErrorDetail(error: unknown): string | null {
  if (!__DEV__) return null;
  if (error instanceof ApiError) {
    const parts: string[] = [error.code];
    if (error.serverCode) parts.push(error.serverCode);
    if (typeof error.httpStatus === 'number') parts.push(String(error.httpStatus));
    const msg = error.message.slice(0, 120);
    return `${parts.join('/')} — ${msg}`;
  }
  if (error instanceof Error) return `${error.name}: ${error.message.slice(0, 120)}`;
  return String(error).slice(0, 120);
}

/** Último recurso ante errores de render: pantalla neutra con reintento, sin detalles técnicos. */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, devDetail: null };

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, devDetail: formatDevErrorDetail(error) };
  }

  componentDidCatch(error: unknown): void {
    logError(error, 'ui.errorBoundary');
  }

  private reset = () => {
    this.setState({ hasError: false, devDetail: null });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <View style={styles.root} testID="error-boundary">
        <Text style={styles.title}>{t('error_boundary_title')}</Text>
        <Text style={styles.body}>{t('error_boundary_body')}</Text>
        {this.state.devDetail ? (
          <Text style={styles.devDetail} testID="error-boundary-dev-detail">
            {this.state.devDetail}
          </Text>
        ) : null}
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
  devDetail: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.mutedForeground,
    textAlign: 'center',
    lineHeight: 16,
  },
});
