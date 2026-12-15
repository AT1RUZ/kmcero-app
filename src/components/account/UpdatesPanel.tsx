/**
 * Sección de actualizaciones (C9): versión actual vs destino + controles Play/Pause OTA.
 * Embebible en AccountSettingsPanel; ForceUpdateScreen reutiliza el bloque de versiones.
 * Barra de progreso: `useUpdates().downloadProgress` (0–1) + MB si HEAD al manifest da tamaño.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUpdates } from 'expo-updates';
import { ApkReleasePanel } from './ApkReleasePanel';
import { fetchAppVersionPolicy, type AppVersionPolicy } from '../../auth/forceUpdate';
import { t } from '../../i18n';
import { showConfirmDialog, showMessageToast } from '../../lib/feedback';
import {
  APK_FILE_DOWNLOAD_SUPPORTED,
  checkAndFetchOtaUpdate,
  formatOtaError,
  estimateManifestDownloadBytes,
  formatOtaDownloadProgressLabel,
  formatVersionLabel,
  getAppDeploymentVersion,
  getOtaRuntimeInfo,
  reloadAfterOtaUpdate,
} from '../../lib/updates/otaUpdates';
import { logError } from '../../telemetry/logger';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { radius } from '../../theme/colors';
import { PushRegistrationStatus } from './PushRegistrationStatus';

export type TargetVersionInfo = {
  name?: string | null;
  code?: number | null;
};

type VersionCompareProps = {
  current?: TargetVersionInfo;
  target?: TargetVersionInfo | null;
  /** Si true y no hay target, muestra «desconocido» sin spinner. */
  targetKnown?: boolean;
  testID?: string;
};

/** Bloque reutilizable: actual vs a instalar (name/code). */
export function UpdateVersionCompare({
  current,
  target,
  targetKnown = true,
  testID = 'updates-version-compare',
}: VersionCompareProps) {
  const { colors } = useTheme();
  /** Settings: solo semver de deployment. Force-update puede pasar name/code. */
  const currentLabel = current
    ? formatVersionLabel({
        name: current.name?.trim() || getAppDeploymentVersion(),
        code: current.code,
      })
    : getAppDeploymentVersion();
  const hasTarget =
    target &&
    (Boolean(target.name?.trim()) ||
      (typeof target.code === 'number' && Number.isFinite(target.code)));

  return (
    <View style={styles.compare} testID={testID}>
      <Text style={[styles.row, { color: colors.foreground }]}>
        <Text style={[styles.rowLabel, { color: colors.mutedForeground }]}>
          {t('updates_current_label')}:{' '}
        </Text>
        <Text style={[styles.rowValue, { color: colors.foreground }]}>
          {currentLabel}
        </Text>
      </Text>
      <Text style={[styles.row, { color: colors.foreground }]}>
        <Text style={[styles.rowLabel, { color: colors.mutedForeground }]}>
          {t('updates_target_label')}:{' '}
        </Text>
        <Text style={[styles.rowValue, { color: colors.foreground }]}>
          {hasTarget
            ? formatVersionLabel({
                name: target?.name,
                code: target?.code,
              })
            : targetKnown
              ? t('updates_target_unknown')
              : t('updates_target_checking')}
        </Text>
      </Text>
    </View>
  );
}

type OtaPhase = 'idle' | 'busy' | 'ready';

type Props = {
  /** Destino fijo (p. ej. desde force-update). Si omitido, consulta GET /api/app/version fail-open. */
  target?: TargetVersionInfo | null;
  /** Mostrar nota de camino OTA (settings). */
  showOtaLimits?: boolean;
  /** Mostrar nota de camino store/APK externo (force update). */
  showStorePathNote?: boolean;
  updateUrl?: string | null;
  /** Controles Play/Pause para check→fetch / apply. Default true en settings. */
  showOtaControls?: boolean;
};

/**
 * Panel settings: compara versiones (política remota fail-open) + Play/Pause OTA.
 */
export function UpdatesPanel({
  target: targetProp,
  showOtaLimits = true,
  showStorePathNote = false,
  updateUrl,
  showOtaControls = true,
}: Props) {
  const { colors } = useTheme();
  const { downloadProgress, isDownloading } = useUpdates();
  const [remoteTarget, setRemoteTarget] = useState<TargetVersionInfo | null>(
    targetProp ?? null,
  );
  const [loading, setLoading] = useState(targetProp === undefined);
  const [release, setRelease] = useState<AppVersionPolicy | null>(null);
  const [phase, setPhase] = useState<OtaPhase>('idle');
  const [statusText, setStatusText] = useState<string | null>(null);
  const [totalBytes, setTotalBytes] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const ota = getOtaRuntimeInfo();

  const loadRemote = useCallback(() => {
    setLoading(true);
    const ac = new AbortController();
    void (async () => {
      try {
        const policy = await fetchAppVersionPolicy();
        if (ac.signal.aborted) return;
        setRelease(policy);
        if (!policy) {
          setRemoteTarget(null);
          return;
        }
        setRemoteTarget({
          name: policy.latestVersionName ?? null,
          code: policy.latestVersionCode,
        });
      } catch (err) {
        if (ac.signal.aborted) return;
        logError(err, 'updates.panel.version');
        setRemoteTarget(null);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [targetProp]);

  useEffect(() => {
    const cleanup = loadRemote();
    return () => {
      cleanup?.();
    };
  }, [loadRemote]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const target = targetProp !== undefined ? targetProp : remoteTarget;

  const progressFraction =
    phase === 'busy' && isDownloading && typeof downloadProgress === 'number'
      ? downloadProgress
      : phase === 'busy' && isDownloading
        ? 0
        : null;

  const progressLabel = useMemo(() => {
    if (phase !== 'busy') return null;
    if (progressFraction == null) return null;
    const formatted = formatOtaDownloadProgressLabel({
      progress: progressFraction,
      totalBytes,
    });
    if (formatted.downloadedMb && formatted.totalMb) {
      return t('updates_ota_progress_mb', {
        downloaded: formatted.downloadedMb,
        total: formatted.totalMb,
        percent: formatted.percent,
      });
    }
    return t('updates_ota_progress_pct', { percent: formatted.percent });
  }, [phase, progressFraction, totalBytes]);

  const progressBarWidth =
    progressFraction == null ? 0 : Math.min(100, Math.max(0, progressFraction * 100));

  const applyUpdate = useCallback(() => {
    showConfirmDialog({
      title: t('updates_title'),
      message: t('updates_ota_available_body'),
      confirmLabel: t('updates_ota_reload'),
      testID: 'ota-update-confirm',
      onConfirm: () => {
        setPhase('busy');
        setStatusText(t('updates_ota_applying'));
        void reloadAfterOtaUpdate().catch((err) => {
          logError(err, 'ota.reload');
          showMessageToast(t('updates_ota_failed'), 'error');
          setPhase('ready');
          setStatusText(t('updates_ota_ready'));
        });
      },
    });
  }, []);

  const onPlay = useCallback(() => {
    if (phase === 'busy') return;

    if (phase === 'ready') {
      applyUpdate();
      return;
    }

    if (!ota.enabled) {
      showMessageToast(t('updates_ota_disabled'), 'info');
      setStatusText(t('updates_ota_disabled'));
      loadRemote();
      return;
    }

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase('busy');
    setTotalBytes(null);
    setStatusText(t('updates_ota_busy'));

    void (async () => {
      try {
        const result = await checkAndFetchOtaUpdate({
          signal: ac.signal,
          onUpdateAvailable: async ({ manifest }) => {
            if (ac.signal.aborted) return;
            setStatusText(t('updates_ota_downloading'));
            // No bloquear el fetch: estimar tamaño en paralelo.
            void estimateManifestDownloadBytes(manifest, ac.signal).then((bytes) => {
              if (!ac.signal.aborted && bytes != null) setTotalBytes(bytes);
            });
          },
        });
        if (ac.signal.aborted || result.status === 'cancelled') {
          setPhase('idle');
          setTotalBytes(null);
          setStatusText(t('updates_ota_cancelled'));
          showMessageToast(t('updates_ota_cancelled'), 'info');
          return;
        }
        if (result.status === 'disabled') {
          setPhase('idle');
          setTotalBytes(null);
          setStatusText(t('updates_ota_disabled'));
          showMessageToast(t('updates_ota_disabled'), 'info');
          return;
        }
        loadRemote();
        if (result.status === 'up_to_date') {
          setPhase('idle');
          setTotalBytes(null);
          setStatusText(t('updates_ota_up_to_date'));
          showMessageToast(t('updates_ota_up_to_date'), 'success');
          return;
        }
        if (result.status === 'error') {
          setPhase('idle');
          setTotalBytes(null);
          setStatusText(formatOtaError(result.message));
          showMessageToast(formatOtaError(result.message), 'error');
          return;
        }
        setPhase('ready');
        setTotalBytes(null);
        setStatusText(t('updates_ota_ready'));
        showMessageToast(t('updates_ota_ready'), 'success');
      } catch (err) {
        if (ac.signal.aborted) {
          setPhase('idle');
          setTotalBytes(null);
          setStatusText(t('updates_ota_cancelled'));
          return;
        }
        logError(err, 'updates.panel.ota');
        setPhase('idle');
        setTotalBytes(null);
        setStatusText(t('updates_ota_failed'));
        showMessageToast(t('updates_ota_failed'), 'error');
      } finally {
        if (abortRef.current === ac) abortRef.current = null;
      }
    })();
  }, [applyUpdate, ota.enabled, phase, loadRemote]);

  const onPause = useCallback(() => {
    if (phase !== 'busy') return;
    // Cancela la sesión; el await de check/fetch resolverá como `cancelled`.
    abortRef.current?.abort();
  }, [phase]);

  const playDisabled = phase === 'busy';
  const pauseDisabled = phase !== 'busy';
  const showProgress =
    showOtaControls && phase === 'busy' && (isDownloading || progressFraction != null);

  return (
    <View style={styles.wrap} testID="updates-panel">
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
        {t('updates_section_title')}
      </Text>
      {loading ? (
        <ActivityIndicator color={colors.primary} testID="updates-version-loading" />
      ) : (
        <UpdateVersionCompare target={target} targetKnown={!loading} />
      )}

      {showOtaControls ? (
        <View style={styles.controls} testID="updates-ota-controls">
          <Pressable
            onPress={onPlay}
            disabled={playDisabled}
            accessibilityRole="button"
            accessibilityLabel={
              phase === 'ready' ? t('updates_ota_play_apply') : t('updates_ota_play')
            }
            accessibilityState={{ disabled: playDisabled }}
            style={[
              styles.controlBtn,
              {
                backgroundColor: colors.primary,
                opacity: playDisabled ? 0.45 : 1,
              },
            ]}
            testID="updates-ota-play"
          >
            <Ionicons
              name={phase === 'ready' ? 'refresh' : 'play'}
              size={20}
              color={colors.primaryForeground}
            />
          </Pressable>
          <Pressable
            onPress={onPause}
            disabled={pauseDisabled}
            accessibilityRole="button"
            accessibilityLabel={t('updates_ota_pause')}
            accessibilityState={{ disabled: pauseDisabled }}
            style={[
              styles.controlBtn,
              {
                backgroundColor: colors.secondary,
                borderWidth: 1,
                borderColor: colors.border,
                opacity: pauseDisabled ? 0.45 : 1,
              },
            ]}
            testID="updates-ota-pause"
          >
            <Ionicons name="pause" size={20} color={colors.foreground} />
          </Pressable>
          {phase === 'busy' && !isDownloading ? (
            <ActivityIndicator
              color={colors.primary}
              testID="updates-ota-busy-spinner"
            />
          ) : null}
        </View>
      ) : null}

      {showProgress ? (
        <View style={styles.progressBlock} testID="updates-ota-progress">
          <View
            style={[styles.progressTrack, { backgroundColor: colors.secondary }]}
            accessibilityRole="progressbar"
            accessibilityValue={{
              min: 0,
              max: 100,
              now: Math.round(progressBarWidth),
            }}
          >
            <View
              style={[
                styles.progressFill,
                {
                  backgroundColor: colors.primary,
                  width: `${progressBarWidth}%`,
                },
              ]}
              testID="updates-ota-progress-fill"
            />
          </View>
          {progressLabel ? (
            <Text
              style={[styles.progressLabel, { color: colors.mutedForeground }]}
              testID="updates-ota-progress-label"
            >
              {progressLabel}
            </Text>
          ) : null}
        </View>
      ) : null}

      {statusText ? (
        <Text
          style={[styles.status, { color: colors.foreground }]}
          testID="updates-ota-status"
        >
          {statusText}
        </Text>
      ) : null}

      {showOtaLimits ? (
        <Text style={[styles.note, { color: colors.mutedForeground }]} testID="updates-ota-limits">
          {t('updates_ota_limits')}
          {!ota.enabled ? `\n${t('updates_ota_disabled_hint')}` : ''}
        </Text>
      ) : null}
      {showStorePathNote ? (
        <Text style={[styles.note, { color: colors.mutedForeground }]} testID="updates-store-path">
          {APK_FILE_DOWNLOAD_SUPPORTED
            ? t('updates_apk_download_ready')
            : t('updates_apk_external_only')}
          {updateUrl ? `\n${t('updates_open_url_hint')}` : ''}
        </Text>
      ) : null}
      <ApkReleasePanel release={release} />
      <PushRegistrationStatus />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, alignSelf: 'stretch' },
  sectionTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  compare: { gap: 4, alignSelf: 'stretch' },
  row: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  rowLabel: { fontFamily: fonts.medium },
  rowValue: { fontFamily: fonts.medium },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: spacing.xs,
  },
  controlBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressBlock: {
    alignSelf: 'stretch',
    gap: 4,
  },
  progressTrack: {
    height: 6,
    borderRadius: radius.sm,
    overflow: 'hidden',
    alignSelf: 'stretch',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.sm,
  },
  progressLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  status: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  note: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.xs,
  },
});
