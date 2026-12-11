import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { fetchCaptcha } from '../api/auth';
import type { CaptchaPurpose } from '../api/types';
import { formatCaptchaLoadFailedAlert, t } from '../i18n';
import { diag, logError } from '../telemetry/logger';

/**
 * Carga un captcha SVG. Una sola petición estable por montaje / autoLoad:
 * - no refetch por re-render;
 * - respuestas stale se ignoran (evita id visible ≠ id válido tras multi-fetch);
 * - al desmontar (Strict Mode) se invalida el in-flight;
 * - al iniciar reload se limpia id/answer (no enviar captcha viejo mientras carga);
 * - `reload()` explícito tras fallo de login / botón refresh.
 */
export function useCaptcha(purpose: CaptchaPurpose = 'login', autoLoad = true) {
  const [captchaId, setCaptchaId] = useState('');
  const [captchaSvg, setCaptchaSvg] = useState<string | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [devAnswer, setDevAnswer] = useState<string | undefined>();

  /** Incrementar descarta cualquier respuesta en vuelo (race / unmount). */
  const requestSeqRef = useRef(0);
  const purposeRef = useRef(purpose);
  purposeRef.current = purpose;

  const reload = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    // Evita submit con id viejo + SVG nuevo (o al revés) mientras llega la respuesta.
    setCaptchaId('');
    setCaptchaAnswer('');
    setDevAnswer(undefined);
    try {
      const res = await fetchCaptcha(purposeRef.current);
      if (seq !== requestSeqRef.current) return;
      setCaptchaId(res.captchaId);
      setCaptchaSvg(res.svg);
      setCaptchaAnswer('');
      setDevAnswer(res.devAnswer);
      // Solo consola (__DEV__); nunca mostrar en UI.
      if (res.devAnswer) diag('captcha', 'devAnswer', { value: res.devAnswer });
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setCaptchaId('');
      setCaptchaSvg(null);
      setDevAnswer(undefined);
      logError(err, 'captcha.load');
      // Release: no Metro → Alert con captcha_load_failed + purpose/fase/código (sin secretos).
      Alert.alert(
        t('captcha_label'),
        formatCaptchaLoadFailedAlert(err, { purpose: purposeRef.current }),
      );
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!autoLoad) return undefined;
    void reload();
    return () => {
      // Strict Mode / cambio de purpose / autoLoad off: no aplicar el fetch viejo.
      requestSeqRef.current += 1;
    };
  }, [autoLoad, purpose, reload]);

  return {
    captchaId,
    captchaSvg,
    captchaAnswer,
    setCaptchaAnswer,
    loading,
    reload,
    /** Solo en entornos no productivos del servidor. */
    devAnswer,
  };
}
