import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getCachedUser, hasLocalSession } from './src/api/auth';
import { setUnauthorizedHandler } from './src/api/httpClient';
import { banParamsFromStatus } from './src/auth/authNavigation';
import { assertTlsPinningConfig } from './src/security/tlsPin';
import { ScreenName, ScreenParams } from './src/navigation/types';
import { LoginScreen } from './src/screens/LoginScreen';
import { RegisterScreen } from './src/screens/RegisterScreen';
import { RecoverScreen } from './src/screens/RecoverScreen';
import { NewPasswordScreen } from './src/screens/NewPasswordScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { VerifyEmailScreen } from './src/screens/VerifyEmailScreen';
import { BannedScreen } from './src/screens/BannedScreen';
import { AccessBlockedScreen } from './src/screens/AccessBlockedScreen';
import { UnauthorizedScreen } from './src/screens/UnauthorizedScreen';
import { colors } from './src/theme/colors';

assertTlsPinningConfig();

type RouteState = {
  screen: ScreenName;
  params?: ScreenParams[ScreenName];
};

function parseDeepLink(url: string): RouteState | null {
  try {
    const parsed = Linking.parse(url);
    const path = (parsed.path ?? '').replace(/^\//, '');
    const token =
      typeof parsed.queryParams?.token === 'string' ? parsed.queryParams.token : undefined;

    if (
      path.includes('verificar-email') ||
      path.includes('verify-email') ||
      parsed.hostname === 'verificar-email'
    ) {
      return { screen: 'verificarEmail', params: { token } };
    }
    if (
      path.includes('reset-password') ||
      path.includes('recuperar') ||
      path.includes('new-password')
    ) {
      return { screen: 'recuperarNueva', params: { token } };
    }
  } catch {
    return null;
  }
  return null;
}

export default function App() {
  const [route, setRoute] = useState<RouteState>({ screen: 'login' });
  const [booting, setBooting] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  const [fontsLoaded] = useFonts({
    Exo_400Regular: require('./assets/fonts/Exo-Regular.ttf'),
    Exo_500Medium: require('./assets/fonts/Exo-Medium.ttf'),
    Exo_600SemiBold: require('./assets/fonts/Exo-SemiBold.ttf'),
    Exo_700Bold: require('./assets/fonts/Exo-Bold.ttf'),
    Molgan_400Regular: require('./assets/fonts/MolganRegular.otf'),
  });

  const onNavigate = useCallback(<S extends ScreenName>(screen: S, params?: ScreenParams[S]) => {
    setRoute({ screen, params });
    if (screen === 'shop' || screen === 'verificarEmail') setIsLoggedIn(true);
    if (
      screen === 'login' ||
      screen === 'registro' ||
      screen === 'unauthorized' ||
      screen === 'cuentaSuspendida'
    ) {
      setIsLoggedIn(false);
    }
  }, []);

  // Sesión local + deep link inicial.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) {
          const deep = parseDeepLink(initialUrl);
          if (deep && !cancelled) {
            setRoute(deep);
            setBooting(false);
            return;
          }
        }
        const hasSession = await hasLocalSession();
        if (cancelled) return;
        if (hasSession) {
          const user = await getCachedUser();
          setIsLoggedIn(true);
          if (user && user.emailVerified === false) {
            setRoute({ screen: 'verificarEmail' });
          } else {
            setRoute({ screen: 'shop' });
          }
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Deep links en caliente.
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      const deep = parseDeepLink(url);
      if (deep) setRoute(deep);
    });
    return () => sub.remove();
  }, []);

  // 401 → payload.ban (consultado antes de limpiar JWT) o pantalla unauthorized.
  useEffect(() => {
    setUnauthorizedHandler(async ({ ban }) => {
      setIsLoggedIn(false);
      if (ban?.banned) {
        onNavigate('cuentaSuspendida', banParamsFromStatus(ban));
        return;
      }
      onNavigate('unauthorized');
    });
    return () => setUnauthorizedHandler(null);
  }, [onNavigate]);

  if (!fontsLoaded || booting) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const { screen, params } = route;

  let content: React.ReactNode;
  switch (screen) {
    case 'registro':
      content = <RegisterScreen onNavigate={onNavigate} />;
      break;
    case 'recuperar':
      content = <RecoverScreen onNavigate={onNavigate} />;
      break;
    case 'recuperarNueva':
      content = (
        <NewPasswordScreen
          onNavigate={onNavigate}
          params={params as ScreenParams['recuperarNueva']}
        />
      );
      break;
    case 'shop':
      content = <ShopScreen onNavigate={onNavigate} isLoggedIn={isLoggedIn} />;
      break;
    case 'verificarEmail':
      content = (
        <VerifyEmailScreen
          onNavigate={onNavigate}
          params={params as ScreenParams['verificarEmail']}
        />
      );
      break;
    case 'cuentaSuspendida':
      content = (
        <BannedScreen
          onNavigate={onNavigate}
          params={params as ScreenParams['cuentaSuspendida']}
        />
      );
      break;
    case 'accesoRestringido':
      content = (
        <AccessBlockedScreen
          onNavigate={onNavigate}
          params={params as ScreenParams['accesoRestringido']}
        />
      );
      break;
    case 'unauthorized':
      content = <UnauthorizedScreen onNavigate={onNavigate} />;
      break;
    case 'login':
    default:
      content = <LoginScreen onNavigate={onNavigate} />;
      break;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {content}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
});
