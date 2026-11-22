import React, { useState } from 'react';
import {
  Alert,
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  View,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { resetPassword, validatePasswordPolicy } from '../api/auth';
import { authErrorMessage } from '../auth/authNavigation';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardFooter, CardHeader } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { colors, radius } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['recuperarNueva'];
};

export function NewPasswordScreen({ onNavigate, params }: Props) {
  const [show1, setShow1] = useState(false);
  const [show2, setShow2] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [token, setToken] = useState(params?.token ?? '');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async () => {
    if (!token.trim()) {
      Alert.alert(
        'Token',
        'Falta el token del enlace. Ábrelo desde el correo o pégalo aquí.',
      );
      return;
    }
    if (password !== confirm) {
      Alert.alert('Contraseña', 'Las contraseñas no coinciden.');
      return;
    }
    const policy = validatePasswordPolicy(password);
    if (policy) {
      Alert.alert('Contraseña', policy);
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword({ token: token.trim(), newPassword: password });
      setSuccess(true);
    } catch (err) {
      Alert.alert('No se pudo guardar', authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.root}>
      <ImageBackground
        source={require('../../assets/background/kmcero.jpg')}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
      >
        <View style={styles.overlay} />
      </ImageBackground>

      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable
            onPress={() => onNavigate('login')}
            style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="arrow-back" size={16} color={colors.foreground} />
            <Text style={styles.backText}>Volver atrás</Text>
          </Pressable>

          <Card>
            {success ? (
              <>
                <CardHeader style={{ alignItems: 'flex-start' }}>
                  <Text style={styles.title}>
                    Contraseña actualizada. Ya puedes iniciar sesión.
                  </Text>
                </CardHeader>
                <CardFooter>
                  <Button onPress={() => onNavigate('login')}>
                    Volver al inicio de sesión
                  </Button>
                </CardFooter>
              </>
            ) : (
              <>
                <CardHeader style={{ alignItems: 'flex-start' }}>
                  <Text style={styles.title}>Nueva contraseña</Text>
                  <Text style={styles.desc}>
                    Elige una contraseña segura. El enlace del correo caduca en una hora.
                  </Text>
                </CardHeader>
                <CardContent>
                  {!params?.token ? (
                    <View>
                      <Label>Token del correo</Label>
                      <Input
                        value={token}
                        onChangeText={setToken}
                        placeholder="Pega el token del enlace"
                        autoCapitalize="none"
                        editable={!submitting}
                      />
                    </View>
                  ) : null}
                  <View>
                    <Label>Nueva contraseña</Label>
                    <Input
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!show1}
                      placeholder="••••••••"
                      editable={!submitting}
                      rightElement={
                        <Pressable onPress={() => setShow1((v) => !v)} hitSlop={8}>
                          <Ionicons
                            name={show1 ? 'eye-off-outline' : 'eye-outline'}
                            size={18}
                            color={colors.mutedForeground}
                          />
                        </Pressable>
                      }
                    />
                  </View>
                  <View>
                    <Label>Confirmar contraseña</Label>
                    <Input
                      value={confirm}
                      onChangeText={setConfirm}
                      secureTextEntry={!show2}
                      placeholder="••••••••"
                      editable={!submitting}
                      rightElement={
                        <Pressable onPress={() => setShow2((v) => !v)} hitSlop={8}>
                          <Ionicons
                            name={show2 ? 'eye-off-outline' : 'eye-outline'}
                            size={18}
                            color={colors.mutedForeground}
                          />
                        </Pressable>
                      }
                    />
                  </View>
                </CardContent>
                <CardFooter>
                  <Button onPress={() => void onSubmit()} loading={submitting}>
                    Guardar contraseña
                  </Button>
                </CardFooter>
              </>
            )}
          </Card>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primary },
  overlay: { ...(StyleSheet.absoluteFill as object), backgroundColor: colors.overlayLight },
  safe: { flex: 1 },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing['3xl'],
    gap: spacing.md,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  backBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(254,110,0,0.5)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  backText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.primaryForeground,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 24,
    color: colors.foreground,
  },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    lineHeight: 20,
  },
});
