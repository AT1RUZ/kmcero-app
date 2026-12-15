import React, { useEffect, useState } from 'react';
import { AppState, Platform, Text, View } from 'react-native';
import { APP_VERSION_CODE } from '../../api/config';
import type { AppVersionPolicy } from '../../auth/forceUpdate';
import { t } from '../../i18n';
import { apkDownloader, canInstallApk, openInstallSettings, validApkRelease } from '../../lib/updates/apkDownload';
import { formatBytesAsMb } from '../../lib/updates/otaUpdates';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../ui/Button';

export function ApkReleasePanel({ release }: { release: AppVersionPolicy | null }) {
  const { colors } = useTheme();
  const [state, setState] = useState(apkDownloader.state);
  const [error, setError] = useState<string>();
  useEffect(() => {
    const unsubscribe = apkDownloader.subscribe(setState);
    void apkDownloader.restore().catch((e) => setError(String(e)));
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active' && ['downloading', 'retrying'].includes(apkDownloader.state.phase)) void apkDownloader.pause();
    });
    return () => { unsubscribe(); sub.remove(); };
  }, []);
  const currentRelease = state.phase !== 'idle' && state.release ? state.release : release;
  if (Platform.OS !== 'android' || !currentRelease || currentRelease.latestVersionCode <= APP_VERSION_CODE) return null;
  const run = (action: () => Promise<unknown>) => { setError(undefined); void action().catch((e) => setError(e instanceof Error ? e.message : String(e))); };
  const busy = ['downloading', 'retrying', 'verifying', 'installing'].includes(state.phase);
  const percent = Math.min(100, Math.max(0, Math.round(state.written / (state.total || 1) * 100)));
  const labels = {
    idle: 'apk_idle', downloading: 'apk_downloading', paused: 'apk_paused', retrying: 'apk_retrying', verifying: 'apk_verifying', ready: 'apk_ready', installing: 'apk_installing', error: 'apk_error',
  } as const;
  return <View style={{ gap: 10, alignSelf: 'stretch' }} testID="apk-release-panel">
    {(currentRelease.highlights ?? []).map((feature, index) => <Text key={index} style={{ color: colors.foreground }}>• {feature}</Text>)}
    <Text style={{ color: colors.foreground }}>{t(labels[state.phase], { attempt: state.retry })}</Text>
    {state.total > 0 && <>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} style={{ height: 6, backgroundColor: colors.secondary, borderRadius: 3 }}>
        <View style={{ height: 6, width: `${percent}%`, backgroundColor: colors.primary, borderRadius: 3 }} />
      </View>
      <Text style={{ color: colors.mutedForeground }}>{percent}% · {formatBytesAsMb(state.written)} / {formatBytesAsMb(state.total)}</Text>
    </>}
    {!canInstallApk() && <Text selectable style={{ color: colors.mutedForeground }}>{t('apk_native_required')}{'\n'}{currentRelease.updateUrl}</Text>}
    {(error || state.error) && <Text accessibilityRole="alert" style={{ color: colors.foreground }}>{error || state.error}</Text>}
    {state.phase === 'ready' ? <>
      <Button disabled={!canInstallApk()} onPress={() => run(() => apkDownloader.install())}>{t('apk_install')}</Button>
      <Button variant="outline" onPress={() => run(openInstallSettings)}>{t('apk_settings')}</Button>
    </> : <Button disabled={busy || !validApkRelease(currentRelease)} onPress={() => run(() => apkDownloader.start(currentRelease))} testID="apk-download">{state.phase === 'idle' ? t('apk_download') : t('apk_resume')}</Button>}
    {['downloading', 'retrying'].includes(state.phase) && <Button variant="outline" onPress={() => run(() => apkDownloader.pause())}>{t('apk_pause')}</Button>}
    {state.phase !== 'idle' && state.phase !== 'installing' && <Button variant="outline" onPress={() => run(() => apkDownloader.cancel())}>{t('cancel')}</Button>}
  </View>;
}
