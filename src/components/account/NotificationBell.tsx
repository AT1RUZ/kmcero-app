/**
 * Campana de notificaciones en ShopHeader (C2).
 * Badge unread vía unreadNotificationsCount; abre NotificationsInboxModal.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { fetchUnreadNotificationsCount } from '../../api/notifications';
import { t } from '../../i18n';
import { queryKeys } from '../../query/keys';
import type { ColorTokens } from '../../theme/colors';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import type { NavigateFn } from '../../navigation/types';
import { NotificationsInboxModal } from './NotificationsInboxModal';

/** Formato badge C2: `9+` si ≥10. */
export function formatUnreadBadge(count: number): string | null {
  if (count <= 0) return null;
  return count >= 10 ? '9+' : String(count);
}

export function NotificationBell({ onNavigate }: { onNavigate?: NavigateFn }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [inboxOpen, setInboxOpen] = useState(false);
  const unreadQuery = useQuery({
    queryKey: queryKeys.notifications.unread(),
    queryFn: fetchUnreadNotificationsCount,
    refetchInterval: 60_000,
  });

  const unread = unreadQuery.data ?? 0;
  const badgeLabel = formatUnreadBadge(unread);

  return (
    <>
      <Pressable
        onPress={() => setInboxOpen(true)}
        style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={
          unread > 0
            ? t('notif_bell_a11y_unread', { count: String(unread) })
            : t('notif_bell_a11y')
        }
        testID="notif-bell"
      >
        <Ionicons name="notifications-outline" size={22} color={colors.foreground} />
        {badgeLabel ? (
          <View style={styles.badge} testID="notif-bell-badge">
            <Text style={styles.badgeText}>{badgeLabel}</Text>
          </View>
        ) : null}
      </Pressable>

      <NotificationsInboxModal
        visible={inboxOpen}
        onClose={() => setInboxOpen(false)}
        onNavigate={onNavigate}
      />
    </>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    btn: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: { opacity: 0.7 },
    badge: {
      position: 'absolute',
      top: 2,
      right: 0,
      minWidth: 18,
      height: 18,
      borderRadius: radius.full,
      backgroundColor: colors.destructive,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
      borderWidth: 1.5,
      borderColor: colors.card,
    },
    badgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.destructiveForeground,
      lineHeight: 12,
    },
  });
}
