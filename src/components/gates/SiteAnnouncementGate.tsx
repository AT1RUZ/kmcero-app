import { useTheme } from '../../theme/ThemeProvider';
/**
 * Cola modal de avisos del sitio (P5.3).
 * GET active → mostrar por prioridad → POST ack al cerrar.
 * Paridad web `site-announcement-gate.tsx`. Fail-open si la API falla.
 */

import React, { useCallback, useEffect, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  ackAnnouncement,
  fetchActiveAnnouncements,
  type SiteAnnouncement,
  type SiteAnnouncementKind,
} from '../../api/announcements';
import { Button } from '../ui/Button';
import { t } from '../../i18n';
import { logError } from '../../telemetry/logger';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  /** Solo tras CI resuelto (orden web: CI → avisos). */
  enabled: boolean;
};

function kindIcon(kind: SiteAnnouncementKind): keyof typeof Ionicons.glyphMap {
  const k = String(kind).toUpperCase();
  if (k === 'ALERT') return 'alert-circle';
  if (k === 'WARNING') return 'warning';
  return 'newspaper-outline';
}

function kindColor(kind: SiteAnnouncementKind, colors: ColorTokens): string {
  const k = String(kind).toUpperCase();
  if (k === 'ALERT') return colors.destructive;
  if (k === 'WARNING') return colors.warning;
  return colors.accent;
}

function kindLabel(kind: SiteAnnouncementKind): string {
  const k = String(kind).toUpperCase();
  if (k === 'ALERT') return t('announcement_kind_alert');
  if (k === 'WARNING') return t('announcement_kind_warning');
  return t('announcement_kind_news');
}

export function SiteAnnouncementGate({ enabled }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [queue, setQueue] = useState<SiteAnnouncement[]>([]);
  const [loading, setLoading] = useState(false);
  const [acking, setAcking] = useState(false);
  const [loadedForSession, setLoadedForSession] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchActiveAnnouncements({ withAuth: true });
      setQueue(items);
    } catch (err) {
      // Fail-open: no bloquear la sesión buyer si avisos fallan.
      logError(err, 'gates.announcements.fetch');
      setQueue([]);
    } finally {
      setLoading(false);
      setLoadedForSession(true);
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setQueue([]);
      setLoadedForSession(false);
      return;
    }
    if (loadedForSession) return;
    void load();
  }, [enabled, loadedForSession, load]);

  const current = queue[0] ?? null;

  const acknowledge = async () => {
    if (!current || acking) return;
    setAcking(true);
    try {
      await ackAnnouncement(current.id);
    } catch (err) {
      logError(err, 'gates.announcements.ack');
      // Avanzar igual para no atrapar al usuario si ack falla de red.
    } finally {
      setQueue((prev) => prev.slice(1));
      setAcking(false);
    }
  };

  const visible = enabled && Boolean(current);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={() => {
        void acknowledge();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card} testID="site-announcement-gate">
          {loading && !current ? (
            <ActivityIndicator color={colors.accent} />
          ) : current ? (
            <>
              <View style={styles.header}>
                <Ionicons
                  name={kindIcon(current.kind)}
                  size={28}
                  color={kindColor(current.kind, colors)}
                />
                <Text style={[styles.kind, { color: kindColor(current.kind, colors) }]}>
                  {kindLabel(current.kind)}
                </Text>
              </View>
              <Text style={styles.title}>{current.title}</Text>
              <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.bodyContent}>
                <Text style={styles.body}>{current.body || t('announcement_empty_body')}</Text>
              </ScrollView>
              <Button
                onPress={() => void acknowledge()}
                loading={acking}
                testID="announcement-ack"
              >
                {t('announcement_ack')}
              </Button>
              {queue.length > 1 ? (
                <Text style={styles.remaining}>
                  {t('announcement_remaining', { count: queue.length - 1 })}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.sm,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
    maxHeight: '80%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  kind: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.foreground,
  },
  bodyScroll: { flexGrow: 0, maxHeight: 280 },
  bodyContent: { paddingBottom: 4 },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.mutedForeground,
    lineHeight: 20,
  },
  remaining: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
});
}
