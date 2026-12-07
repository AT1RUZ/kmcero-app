import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { mediaImageSource } from '../../api/media';
import { updateProfile } from '../../api/profile';
import { pickAndUploadImage } from '../../api/upload';
import { useAuth } from '../../auth/AuthContext';
import { t, userErrorMessage } from '../../i18n';
import { colors, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { NavigateFn } from '../../navigation/types';
import { logError } from '../../telemetry/logger';

type Props = {
  onNavigate: NavigateFn;
  cartCount?: number;
  onOpenCart?: () => void;
  onOpenOrders?: () => void;
  /** Si hay sesión local, muestra Cerrar sesión en lugar de Iniciar sesión. */
  isLoggedIn?: boolean;
};

export function ShopHeader({ onNavigate, cartCount = 0, onOpenCart, onOpenOrders, isLoggedIn }: Props) {
  const { logout, hasToken, status, user, refreshMe } = useAuth();
  const loggedIn = isLoggedIn ?? (hasToken && status === 'authenticated');
  const [uploading, setUploading] = useState(false);

  const avatarUrl =
    typeof user?.avatar === 'string' && user.avatar.trim() ? user.avatar.trim() : null;

  const onLogout = () => {
    Alert.alert(t('logout_confirm_title'), t('logout_confirm_body'), [
      { text: t('logout_confirm_cancel'), style: 'cancel' },
      {
        text: t('logout_confirm_yes'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await logout();
            onNavigate('shop');
          })();
        },
      },
    ]);
  };

  const onChangeAvatar = () => {
    if (!loggedIn || uploading) return;
    void (async () => {
      setUploading(true);
      try {
        const url = await pickAndUploadImage('avatar');
        if (!url) return;
        await updateProfile({ avatar: url });
        await refreshMe();
        Alert.alert(t('avatar_upload'), t('avatar_upload_ok'));
      } catch (err) {
        logError(err, 'avatar.upload');
        Alert.alert(t('avatar_upload'), userErrorMessage(err, 'avatar_upload_failed'));
      } finally {
        setUploading(false);
      }
    })();
  };

  return (
    <View style={styles.header}>
      <Pressable style={styles.brand} onPress={() => onNavigate('shop')}>
        <Image
          source={require('../../../assets/brand/km-cero-logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <View>
          <Text style={styles.brandName}>
            KM CER<Text style={styles.accent}>O</Text>
          </Text>
          <Text style={styles.tagline}>{t('header_tagline')}</Text>
        </View>
      </Pressable>

      <View style={styles.actions}>
        {loggedIn ? (
          <>
            <Pressable
              style={styles.avatarBtn}
              onPress={() => onNavigate('cuenta')}
              onLongPress={onChangeAvatar}
              accessibilityLabel={t('account_title')}
              testID="shop-header-account"
            >
              {uploading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : avatarUrl ? (
                <Image source={mediaImageSource(avatarUrl)} style={styles.avatarImg} />
              ) : (
                <Ionicons name="person-circle-outline" size={28} color={colors.foreground} />
              )}
            </Pressable>
            <Pressable
              style={styles.iconBtn}
              onPress={onOpenOrders ?? (() => onNavigate('pedidos'))}
              accessibilityRole="button"
              accessibilityLabel={t('header_orders')}
              testID="shop-header-orders"
            >
              <Ionicons name="receipt-outline" size={20} color={colors.foreground} />
            </Pressable>
            <Pressable
              style={styles.iconBtn}
              onPress={onOpenCart}
              accessibilityRole="button"
              accessibilityLabel={t('shop_cart')}
              testID="shop-header-cart"
            >
              <Ionicons name="cart-outline" size={20} color={colors.foreground} />
              {cartCount > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{cartCount}</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable style={styles.ghostBtn} onPress={onLogout} testID="shop-header-logout">
              <Text style={styles.ghostText}>{t('logout_action')}</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            style={styles.loginBtn}
            onPress={() => onNavigate('login')}
            testID="shop-header-login"
            accessibilityRole="button"
            accessibilityLabel={t('login_action')}
          >
            <Text style={styles.loginText}>{t('login_action')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 60,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primaryForeground,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  logo: { width: 40, height: 40 },
  brandName: {
    fontFamily: fonts.brand,
    fontSize: 14,
    fontWeight: '700',
    color: colors.foreground,
  },
  accent: { color: colors.accent, fontWeight: '800' },
  tagline: {
    fontFamily: fonts.brand,
    fontSize: 10,
    color: colors.foreground,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ghostBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  ghostText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.foreground,
  },
  avatarBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: 32, height: 32, borderRadius: 16 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 9,
    color: colors.white,
  },
  loginBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  loginText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.primaryForeground,
  },
});
