import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { fetchCaptcha } from '../api/auth';
import type { CaptchaPurpose } from '../api/types';

export function useCaptcha(purpose: CaptchaPurpose = 'login', autoLoad = true) {
  const [captchaId, setCaptchaId] = useState('');
  const [captchaSvg, setCaptchaSvg] = useState<string | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [devAnswer, setDevAnswer] = useState<string | undefined>();

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchCaptcha(purpose);
      setCaptchaId(res.captchaId);
      setCaptchaSvg(res.svg);
      setCaptchaAnswer('');
      setDevAnswer(res.devAnswer);
    } catch (err) {
      setCaptchaId('');
      setCaptchaSvg(null);
      Alert.alert(
        'Captcha',
        err instanceof Error ? err.message : 'No se pudo cargar el código de seguridad.',
      );
    } finally {
      setLoading(false);
    }
  }, [purpose]);

  useEffect(() => {
    if (autoLoad) void reload();
  }, [autoLoad, reload]);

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
