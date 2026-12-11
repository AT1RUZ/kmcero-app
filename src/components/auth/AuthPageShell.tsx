import React from 'react';
import {
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  View,
  Pressable,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../i18n';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { ThemeToggle } from '../theme/ThemeToggle';

type Props = {
  children: React.ReactNode;
  brandingTagline: string;
  footerText: string;
  onBack?: () => void;
  showBrandingPanel?: boolean;
};

export function AuthPageShell({
  children,
  brandingTagline,
  footerText,
  onBack,
  showBrandingPanel = true,
}: Props) {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const isWide = width >= 900;

  return (
    <View style={[styles.root, { backgroundColor: colors.primary }]}>
      <ImageBackground
        source={require('../../../assets/background/kmcero.jpg')}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
      >
        <View style={[styles.overlay, { backgroundColor: colors.overlayLight }]} />
      </ImageBackground>

      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={[styles.row, isWide && styles.rowWide]}>
          {isWide && showBrandingPanel ? (
            <View style={styles.brandPanel}>
              <View style={[styles.logoBox, { backgroundColor: colors.primary }]}>
                <ImageBackground
                  source={require('../../../assets/brand/km-cero-logo.png')}
                  style={styles.logo}
                  resizeMode="contain"
                />
              </View>
              <Text style={[styles.brandTitle, { color: colors.white }]}>
                KM CER<Text style={{ color: colors.accent, fontWeight: '800' }}>O</Text>
              </Text>
              <Text style={styles.tagline}>{brandingTagline}</Text>
            </View>
          ) : null}

          <View style={styles.formCol}>
            <View style={styles.headerBar}>
              <Pressable
                onPress={onBack}
                style={({ pressed }) => [
                  styles.backBtn,
                  { backgroundColor: 'rgba(254,154,0,0.5)' },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons name="arrow-back" size={16} color={colors.foreground} />
                <Text style={[styles.backText, { color: colors.primaryForeground }]}>
                  {t('common_back')}
                </Text>
              </Pressable>
              <ThemeToggle surface="overlay" />
            </View>

            <KeyboardAvoidingView
              style={styles.keyboard}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
            >
              <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.formWrap}>{children}</View>
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>{footerText}</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  overlay: {
    ...(StyleSheet.absoluteFill as object),
  },
  safe: { flex: 1 },
  row: { flex: 1 },
  rowWide: { flexDirection: 'row' },
  brandPanel: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing['3xl'],
  },
  logoBox: {
    width: 120,
    height: 120,
    borderRadius: radius.lg,
    padding: 16,
    marginBottom: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: { width: 90, height: 90 },
  brandTitle: {
    fontFamily: fonts.brand,
    fontSize: 36,
    fontWeight: '800',
    marginBottom: 16,
  },
  tagline: {
    fontFamily: fonts.regular,
    fontSize: 18,
    color: 'rgba(255,255,255,0.9)',
    textAlign: 'center',
    lineHeight: 26,
    maxWidth: 360,
  },
  formCol: { flex: 1, minHeight: 0 },
  keyboard: { flex: 1 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  backText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing['4xl'],
    paddingTop: spacing.lg,
  },
  formWrap: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  footer: {
    paddingVertical: 6,
    backgroundColor: 'rgba(240,242,245,0.1)',
  },
  footerText: {
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: 11,
    color: 'rgba(248,249,251,0.85)',
  },
});
