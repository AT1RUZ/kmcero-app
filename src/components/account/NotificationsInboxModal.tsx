/**
 * Bandeja mínima myNotifications + mark-read / mark-all / delete (P3.3).
 * Abierta desde campana (ShopHeader / C2) o sección Notificaciones del hub Más.
 */

import React, { useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  deleteNotification,
  fetchMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  type BuyerNotification,
} from '../../api/notifications';
import { t, userErrorMessage } from '../../i18n';
import { showConfirmDialog, showMessageToast } from '../../lib/feedback';
import { resolveNotificationDataToRoute } from '../../lib/notifications/notificationRoute';
import type { NavigateFn } from '../../navigation/types';
import { queryKeys } from '../../query/keys';
import { logError } from '../../telemetry/logger';import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Abre el destino del aviso (producto, pedido, ajustes). */
  onNavigate?: NavigateFn;
};

export function NotificationsInboxModal({ visible, onClose, onNavigate }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const qc = useQueryClient();
  const listQuery = useQuery({
    queryKey: queryKeys.notifications.list(),
    queryFn: () => fetchMyNotifications({ limit: 50, offset: 0 }),
    enabled: visible,
  });

  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: queryKeys.notifications.root });
  }, [qc]);

  const markRead = useMutation({
    mutationFn: (id: string) => markNotificationAsRead(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: queryKeys.notifications.root });
      const prevList = qc.getQueryData<{ items: BuyerNotification[]; unreadCount: number }>(
        queryKeys.notifications.list(),
      );
      const prevUnread = qc.getQueryData<number>(queryKeys.notifications.unread());
      if (prevList) {
        const wasUnread = prevList.items.some((n) => n.id === id && !n.read);
        const nextUnread = Math.max(0, prevList.unreadCount - (wasUnread ? 1 : 0));
        qc.setQueryData(queryKeys.notifications.list(), {
          ...prevList,
          items: prevList.items.map((n) => (n.id === id ? { ...n, read: true } : n)),
          unreadCount: nextUnread,
        });
        qc.setQueryData(queryKeys.notifications.unread(), nextUnread);
      }
      return { prevList, prevUnread };
    },
    onError: (err, _id, ctx) => {
      if (ctx?.prevList) qc.setQueryData(queryKeys.notifications.list(), ctx.prevList);
      if (ctx?.prevUnread !== undefined) {
        qc.setQueryData(queryKeys.notifications.unread(), ctx.prevUnread);
      }
      logError(err, 'notifications.markRead');
      showMessageToast(userErrorMessage(err, 'notif_action_failed'), 'error');
    },
    onSettled: invalidate,
  });

  const markAll = useMutation({
    mutationFn: () => markAllNotificationsAsRead(),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: queryKeys.notifications.root });
      const prevList = qc.getQueryData<{ items: BuyerNotification[]; unreadCount: number }>(
        queryKeys.notifications.list(),
      );
      const prevUnread = qc.getQueryData<number>(queryKeys.notifications.unread());
      if (prevList) {
        qc.setQueryData(queryKeys.notifications.list(), {
          items: prevList.items.map((n) => ({ ...n, read: true })),
          unreadCount: 0,
        });
      }
      qc.setQueryData(queryKeys.notifications.unread(), 0);
      return { prevList, prevUnread };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prevList) qc.setQueryData(queryKeys.notifications.list(), ctx.prevList);
      if (ctx?.prevUnread !== undefined) {
        qc.setQueryData(queryKeys.notifications.unread(), ctx.prevUnread);
      }
      logError(err, 'notifications.markAll');
      showMessageToast(userErrorMessage(err, 'notif_action_failed'), 'error');
    },
    onSettled: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteNotification(id),
    onSuccess: invalidate,
    onError: (err) => {
      logError(err, 'notifications.delete');
      showMessageToast(userErrorMessage(err, 'notif_action_failed'), 'error');
    },
  });

  const confirmDelete = (item: BuyerNotification) => {
    showConfirmDialog({
      title: t('notif_delete_title'),
      message: t('notif_delete_body'),
      confirmLabel: t('notif_delete_confirm'),
      destructive: true,
      testID: 'notif-delete-confirm',
      onConfirm: () => remove.mutate(item.id),
    });
  };

  const items = listQuery.data?.items ?? [];
  const unread = listQuery.data?.unreadCount ?? 0;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']} testID="notifications-inbox">
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t('common_close')}>
            <Ionicons name="close" size={24} color={colors.foreground} />
          </Pressable>
          <Text style={styles.title}>{t('notif_title')}</Text>
          <View style={{ width: 24 }} />
        </View>

        {unread > 0 ? (
          <View style={styles.toolbar}>
            <Button
              variant="outline"
              onPress={() => markAll.mutate()}
              loading={markAll.isPending}
              testID="notif-mark-all"
            >
              {t('notif_mark_all_read')}
            </Button>
          </View>
        ) : null}

        {listQuery.isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : listQuery.isError ? (
          <View style={styles.center}>
            <Text style={styles.muted}>{userErrorMessage(listQuery.error, 'notif_load_failed')}</Text>
            <Button variant="outline" onPress={() => void listQuery.refetch()}>
              {t('common_retry')}
            </Button>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.muted}>{t('notif_empty')}</Text>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(n) => n.id}
            contentContainerStyle={styles.list}
            refreshing={listQuery.isRefetching}
            onRefresh={() => void listQuery.refetch()}
            renderItem={({ item }) => (
              <View
                style={[styles.card, !item.read && styles.cardUnread]}
                testID={`notif-item-${item.id}`}
              >
                <Pressable
                  onPress={() => {
                    if (!item.read) markRead.mutate(item.id);
                    const route = resolveNotificationDataToRoute(item.data);
                    if (route && onNavigate) {
                      onClose();
                      onNavigate(route.screen, route.params as never);
                    }
                  }}
                  style={styles.cardBody}
                >
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {item.title || t('notif_untitled')}
                  </Text>
                  {item.type && /STOCK_AVAILABLE/i.test(item.type) ? (
                    <Text style={styles.cardType}>{t('notif_type_stock_available')}</Text>
                  ) : null}
                  {item.message ? (
                    <Text style={styles.cardMsg} numberOfLines={4}>
                      {item.message}
                    </Text>
                  ) : null}
                  {item.createdAt ? (
                    <Text style={styles.cardMeta}>{formatWhen(item.createdAt)}</Text>
                  ) : null}
                </Pressable>
                <Pressable
                  onPress={() => confirmDelete(item)}
                  hitSlop={8}
                  accessibilityLabel={t('notif_delete_confirm')}
                  testID={`notif-delete-${item.id}`}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.destructive} />
                </Pressable>
              </View>
            )}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString();
  } catch {
    return iso;
  }
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      height: 56,
      paddingHorizontal: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.card,
    },
    title: { fontFamily: fonts.bold, fontSize: 17, color: colors.foreground },
    toolbar: { padding: spacing.md, paddingBottom: 0 },
    list: { padding: spacing.md, gap: 10 },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      padding: spacing.lg,
    },
    muted: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.mutedForeground,
      textAlign: 'center',
    },
    card: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      padding: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      marginBottom: 10,
    },
    cardUnread: { borderColor: colors.accent },
    cardBody: { flex: 1, gap: 4 },
    cardTitle: { fontFamily: fonts.medium, fontSize: 15, color: colors.foreground },
    cardType: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: colors.accent,
      textTransform: 'uppercase',
    },
    cardMsg: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground, lineHeight: 18 },
    cardMeta: { fontFamily: fonts.regular, fontSize: 11, color: colors.mutedForeground, marginTop: 4 },
  });
}
