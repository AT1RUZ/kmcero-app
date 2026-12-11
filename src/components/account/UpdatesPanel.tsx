/**
 * Sección de actualizaciones (C9): versión actual vs destino + límites OTA/APK.
 * Embebible en AccountSettingsPanel; ForceUpdateScreen reutiliza el bloque de versiones.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { fetchAppVersionPolicy } from '../../auth/forceUpdate';
import { t } from '../../i18n';
import {
  APK_FILE_DOWNLOAD_SUPPORTED,
  formatVersionLabel,
  getInstalledAppVersion,
  getOtaRuntimeInfo,
} from '../../lib/updates/otaUpdates';
import { logError } from '../../telemetry/logger';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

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
  const installed = current ?? getInstalledAppVersion();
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
          {formatVersionLabel(installed)}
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

type Props = {
  /** Destino fijo (p. ej. desde force-update). Si omitido, consulta GET /api/app/version fail-open. */
  target?: TargetVersionInfo | null;
  /** Mostrar nota de camino OTA (settings). */
  showOtaLimits?: boolean;
  /** Mostrar nota de camino store/APK externo (force update). */
  showStorePathNote?: boolean;
  updateUrl?: string | null;
};

/**
 * Panel settings: compara versiones (política remota fail-open) + límites del camino OTA.
 */
export function UpdatesPanel({
  target: targetProp,
  showOtaLimits = true,
  showStorePathNote = false,
  updateUrl,
}: Props) {
  const { colors } = useTheme();
  const [remoteTarget, setRemoteTarget] = useState<TargetVersionInfo | null>(
    targetProp ?? null,
  );
  const [loading, setLoading] = useState(targetProp === undefined);
  const ota = getOtaRuntimeInfo();

  const loadRemote = useCallback(() => {
    if (targetProp !== undefined) {
      setRemoteTarget(targetProp);
      setLoading(false);
      return;
    }
    setLoading(true);
    void (async () => {
      try {
        const policy = await fetchAppVersionPolicy();
        if (!policy) {
          setRemoteTarget(null);
          return;
        }
        setRemoteTarget({
          name: policy.latestVersionName ?? null,
          code: policy.latestVersionCode,
        });
      } catch (err) {
        logError(err, 'updates.panel.version');
        setRemoteTarget(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [targetProp]);

  useEffect(() => {
    loadRemote();
  }, [loadRemote]);

  const target = targetProp !== undefined ? targetProp : remoteTarget;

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
  note: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.xs,
  },
});
