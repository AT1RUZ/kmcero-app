/**
 * Banner no bloqueante cuando no hay red (03 §5.7 / P0 offline UX).
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../i18n';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';

function isOffline(state: NetInfoState): boolean {
  if (state.isConnected === false) return true;
  if (state.isConnected === true && state.isInternetReachable === false) return true;
  return false;
}

export function OfflineBanner() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let mounted = true;
    void NetInfo.fetch().then((state) => {
      if (mounted) setOffline(isOffline(state));
    });
    const unsub = NetInfo.addEventListener((state) => {
      setOffline(isOffline(state));
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  if (!offline) return null;

  return (
    <View
      style={[
        styles.banner,
        { paddingTop: Math.max(insets.top, 4), backgroundColor: colors.destructive },
      ]}
      accessibilityRole="alert"
      pointerEvents="none"
    >
      <Text style={[styles.text, { color: colors.white }]}>{t('offline_banner')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
    paddingBottom: 6,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  text: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
});
