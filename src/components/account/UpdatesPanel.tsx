/**
 * Sección de actualizaciones: versión actual vs última build activa.
 * La OTA se aplica sola (expo-updates) y además hay un botón manual «Buscar actualizaciones»;
 * aquí solo se descarga la APK cuando hay versión nueva.
 * Pausar/Continuar viven dentro de ApkReleasePanel y solo aparecen durante la descarga.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { ApkReleasePanel } from './ApkReleasePanel';
import { fetchAppVersionPolicy, type AppVersionPolicy } from '../../auth/forceUpdate';
import { APP_VERSION_CODE } from '../../api/config';
import { t } from '../../i18n';
import { promptManualOtaUpdate } from '../../lib/updates/promptManualOtaUpdate';
import {
  formatVersionLabel,
  getAppDeploymentVersion,
  getOtaRuntimeInfo,
} from '../../lib/updates/otaUpdates';
import { Button } from '../ui/Button';
import { logError } from '../../telemetry/logger';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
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

type Props = {
  /** Destino fijo (p. ej. desde force-update). Si omitido, consulta GET /api/app/version fail-open. */
  target?: TargetVersionInfo | null;
  /** Force-update ya pinta su propio comparador. */
  showCompare?: boolean;
};

/** Panel: versión actual vs última build activa + descarga de APK si hay nueva versión. */
export function UpdatesPanel({ target: targetProp, showCompare = true }: Props) {
  const { colors } = useTheme();
  const [remoteTarget, setRemoteTarget] = useState<TargetVersionInfo | null>(
    targetProp ?? null,
  );
  const [loading, setLoading] = useState(targetProp === undefined);
  const [release, setRelease] = useState<AppVersionPolicy | null>(null);
  const [checking, setChecking] = useState(false);
  /** Guarda síncrona: dos pulsaciones en el mismo tick no lanzan dos checks. */
  const checkInFlight = useRef(false);
  const otaInfo = useMemo(() => getOtaRuntimeInfo(), []);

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

  /**
   * Botón «Buscar actualizaciones»: comprueba/descarga la OTA (con confirm + reload)
   * y, al terminar, refresca la política del APK para que la comparación no quede vieja.
   */
  const checkUpdates = useCallback(() => {
    if (checkInFlight.current) return;
    checkInFlight.current = true;
    setChecking(true);
    void (async () => {
      try {
        await promptManualOtaUpdate();
      } catch (err) {
        logError(err, 'updates.panel.ota');
      } finally {
        checkInFlight.current = false;
        setChecking(false);
        loadRemote();
      }
    })();
  }, [loadRemote]);

  const target = targetProp !== undefined ? targetProp : remoteTarget;
  const targetCode =
    typeof target?.code === 'number' && Number.isFinite(target.code) ? target.code : null;
  const hasUpdate = targetCode != null && targetCode > APP_VERSION_CODE;

  return (
    <View style={styles.wrap} testID="updates-panel">
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
        {t('updates_section_title')}
      </Text>
      {loading ? (
        <ActivityIndicator color={colors.primary} testID="updates-version-loading" />
      ) : showCompare ? (
        <UpdateVersionCompare target={target} targetKnown={!loading} />
      ) : null}

      {!loading && target ? (
        hasUpdate ? (
          <ApkReleasePanel release={release} />
        ) : (
          <Text
            style={[styles.status, { color: colors.foreground }]}
            testID="updates-up-to-date"
          >
            {t('updates_ota_up_to_date')}
          </Text>
        )
      ) : null}

      <Button
        variant="outline"
        onPress={checkUpdates}
        loading={checking}
        disabled={checking}
        testID="updates-ota-check"
      >
        {t('updates_ota_check')}
      </Button>

      {otaInfo.enabled && otaInfo.channel ? (
        <Text
          style={[styles.note, { color: colors.mutedForeground }]}
          testID="updates-ota-channel"
        >
          {`OTA: ${otaInfo.channel}`}
          {otaInfo.updateId ? ` · ${otaInfo.updateId.slice(0, 8)}…` : ''}
        </Text>
      ) : null}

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
