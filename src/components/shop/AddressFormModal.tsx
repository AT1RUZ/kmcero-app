/**
 * Alta/edición de dirección (carnet cubano + FUC opcional). Mutations vía shop.ts → graphqlClient.
 * Errores de validación/API se muestran inline en el sheet (no solo toast detrás del modal).
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  type AddressFieldErrors,
  type AddressFormField,
  mapAddressSaveError,
} from '../../api/addressSaveErrors';
import {
  DEFAULT_ADDRESS_COUNTRY,
  DEFAULT_ADDRESS_LATITUDE,
  DEFAULT_ADDRESS_LONGITUDE,
  DEFAULT_ADDRESS_ZIP_CODE,
  isCubanIdCardFormat,
  isValidAddressCoords,
  normalizeCubanMobilePhone,
} from '../../api/addressValidation';
import { fucLookupUserMessage, lookupFuc, type BuyerAddress } from '../../api/shop';
import { InlineError } from '../feedback/InlineError';
import { t, userErrorMessage } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import {
  useCreateAddressMutation,
  useUpdateAddressMutation,
} from '../../query/shopQueries';
import { logError } from '../../telemetry/logger';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

type Coords = { latitude: number; longitude: number };

function resolveInitialCoords(initial?: BuyerAddress | null): Coords | null {
  if (isValidAddressCoords(initial?.latitude, initial?.longitude)) {
    return { latitude: initial!.latitude!, longitude: initial!.longitude! };
  }
  return null;
}

function formatCoord(n: number): string {
  return n.toFixed(4);
}

type Props = {
  visible: boolean;
  initial?: BuyerAddress | null;
  onClose: () => void;
  onSaved: (id: string) => void;
};

export function AddressFormModal({ visible, initial, onClose, onSaved }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const createMutation = useCreateAddressMutation();
  const updateMutation = useUpdateAddressMutation();
  /** Solo update si hay id; evita create accidental al editar. */
  const editingId = initial?.id?.trim() || null;

  const [label, setLabel] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [municipality, setMunicipality] = useState('');
  const [province, setProvince] = useState('');
  // C20: CP oculto en UI; API recibe default (String! en prod).
  const [carnet, setCarnet] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [fucBusy, setFucBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<AddressFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setLabel(initial?.label ?? '');
    setFullName(initial?.fullName ?? '');
    setPhone(initial?.phone ?? '');
    setLine1(initial?.line1 ?? '');
    setMunicipality(initial?.municipality ?? '');
    setProvince(initial?.province ?? '');
    setCarnet(initial?.identityDocumentNumber ?? '');
    setIsDefault(Boolean(initial?.isDefault));
    // Edición: conserva coords del servidor. Alta: null hasta confirmar ubicación.
    setCoords(resolveInitialCoords(initial));
    setFieldErrors({});
    setFormError(null);
  }, [visible, initial]);

  const busy = createMutation.isPending || updateMutation.isPending;
  const locationOk = isValidAddressCoords(coords?.latitude, coords?.longitude);

  const clearFieldError = (field: AddressFormField) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (formError) setFormError(null);
  };

  const clearAllErrors = () => {
    setFieldErrors({});
    setFormError(null);
  };

  const applyDefaultLocation = () => {
    clearFieldError('location');
    setCoords({
      latitude: DEFAULT_ADDRESS_LATITUDE,
      longitude: DEFAULT_ADDRESS_LONGITUDE,
    });
  };

  const runFucLookup = async () => {
    if (fucBusy) return;
    const digits = carnet.replace(/\D/g, '');
    if (!isCubanIdCardFormat(digits)) {
      setFieldErrors((prev) => ({ ...prev, carnet: t('address_carnet_invalid') }));
      setFormError(null);
      return;
    }
    setFucBusy(true);
    clearFieldError('carnet');
    try {
      const res = await lookupFuc(digits);
      if (res.fullName) {
        setFullName(res.fullName);
        clearFieldError('fullName');
      }
    } catch (err) {
      logError(err, 'address.fucLookup');
      setFieldErrors((prev) => ({ ...prev, carnet: fucLookupUserMessage(err) }));
      setFormError(null);
    } finally {
      setFucBusy(false);
    }
  };

  const validateClient = (): { ok: true; phone: string; digits: string; coords: Coords } | { ok: false } => {
    const next: AddressFieldErrors = {};
    const digits = carnet.replace(/\D/g, '');
    if (!isCubanIdCardFormat(digits)) next.carnet = t('address_carnet_invalid');

    if (!fullName.trim()) next.fullName = t('address_field_required');

    const normalizedPhone = normalizeCubanMobilePhone(phone);
    if (!phone.trim()) next.phone = t('address_field_required');
    else if (!normalizedPhone) next.phone = t('checkout_phone_invalid');

    if (!line1.trim()) next.line1 = t('address_field_required');
    if (!municipality.trim()) next.municipality = t('address_field_required');
    if (!province.trim()) next.province = t('address_field_required');

    if (!isValidAddressCoords(coords?.latitude, coords?.longitude)) {
      next.location = t('address_location_missing');
    }

    if (Object.keys(next).length > 0) {
      setFieldErrors(next);
      setFormError(null);
      return { ok: false };
    }

    return {
      ok: true,
      phone: normalizedPhone!,
      digits,
      coords: { latitude: coords!.latitude, longitude: coords!.longitude },
    };
  };

  const submit = async () => {
    if (busy) return;
    clearAllErrors();
    const checked = validateClient();
    if (!checked.ok) return;

    const input = {
      name: label.trim() || null,
      recipient: fullName.trim(),
      phone: checked.phone,
      street: line1.trim(),
      city: municipality.trim(),
      state: province.trim(),
      // C20: UI sin CP; default (String!); '' también cae a DEFAULT en shop.ts
      zipCode: DEFAULT_ADDRESS_ZIP_CODE,
      country: initial?.country?.trim() || DEFAULT_ADDRESS_COUNTRY,
      // Prod Float!; UI de ubicación (o defaults Cuba al confirmar)
      latitude: checked.coords.latitude,
      longitude: checked.coords.longitude,
      identityDocumentType: 'ID_CARD' as const,
      identityCard: checked.digits,
      isDefault,
    };

    try {
      if (editingId) {
        const addr = await updateMutation.mutateAsync({ id: editingId, ...input });
        showMessageToast(t('address_saved'), 'success');
        onSaved(addr.id);
        onClose();
        return;
      }
      const addr = await createMutation.mutateAsync(input);
      showMessageToast(t('address_saved'), 'success');
      onSaved(addr.id);
      onClose();
    } catch (err) {
      logError(err, 'address.save');
      const mapped = mapAddressSaveError(err);
      setFieldErrors(mapped.fieldErrors);
      setFormError(
        mapped.formError ||
          (Object.keys(mapped.fieldErrors).length === 0
            ? userErrorMessage(err, 'address_save_failed')
            : null),
      );
    }
  };

  const fieldHint = (field: AddressFormField) =>
    fieldErrors[field] ? (
      <Text style={styles.fieldError} testID={`address-error-${field}`}>
        {fieldErrors[field]}
      </Text>
    ) : null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
          style={styles.keyboard}
        >
          <View style={styles.sheet}>
            <View style={styles.header}>
              <Text style={styles.title}>
                {editingId ? t('address_edit_title') : t('address_new_title')}
              </Text>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('common_close')}
                hitSlop={10}
                testID="address-close"
              >
                <Ionicons name="close" size={22} color={colors.foreground} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
              {formError ? (
                <InlineError message={formError} testID="address-form-error" />
              ) : null}

              <Text style={styles.label}>{t('address_label_optional')}</Text>
              <Input
                value={label}
                onChangeText={(v) => {
                  clearFieldError('label');
                  setLabel(v);
                }}
                placeholder={t('address_label_placeholder')}
                maxLength={40}
                error={Boolean(fieldErrors.label)}
                testID="address-label"
              />
              {fieldHint('label')}

              <Text style={styles.label}>{t('address_carnet')}</Text>
              <Input
                value={carnet}
                onChangeText={(v) => {
                  clearFieldError('carnet');
                  setCarnet(v);
                }}
                keyboardType="number-pad"
                maxLength={11}
                placeholder={t('address_carnet_placeholder')}
                error={Boolean(fieldErrors.carnet)}
                testID="address-carnet"
              />
              {fieldHint('carnet')}
              <Button
                variant="outline"
                size="sm"
                onPress={() => void runFucLookup()}
                loading={fucBusy}
                disabled={busy}
                testID="address-fuc-lookup"
              >
                {t('address_fuc_lookup')}
              </Button>

              <Text style={styles.label}>{t('address_full_name')}</Text>
              <Input
                value={fullName}
                onChangeText={(v) => {
                  clearFieldError('fullName');
                  setFullName(v);
                }}
                placeholder={t('address_full_name_placeholder')}
                autoComplete="name"
                maxLength={120}
                error={Boolean(fieldErrors.fullName)}
                testID="address-full-name"
              />
              {fieldHint('fullName')}

              <Text style={styles.label}>{t('address_phone')}</Text>
              <Input
                value={phone}
                onChangeText={(v) => {
                  clearFieldError('phone');
                  setPhone(v);
                }}
                keyboardType="phone-pad"
                placeholder="5xxxxxxx"
                maxLength={16}
                error={Boolean(fieldErrors.phone)}
                testID="address-phone"
              />
              {fieldHint('phone')}

              <Text style={styles.label}>{t('address_line1')}</Text>
              <Input
                value={line1}
                onChangeText={(v) => {
                  clearFieldError('line1');
                  setLine1(v);
                }}
                placeholder={t('address_line1_placeholder')}
                maxLength={200}
                error={Boolean(fieldErrors.line1)}
                testID="address-line1"
              />
              {fieldHint('line1')}

              <Text style={styles.label}>{t('address_municipality')}</Text>
              <Input
                value={municipality}
                onChangeText={(v) => {
                  clearFieldError('municipality');
                  setMunicipality(v);
                }}
                maxLength={80}
                error={Boolean(fieldErrors.municipality)}
                testID="address-municipality"
              />
              {fieldHint('municipality')}

              <Text style={styles.label}>{t('address_province')}</Text>
              <Input
                value={province}
                onChangeText={(v) => {
                  clearFieldError('province');
                  setProvince(v);
                }}
                maxLength={80}
                error={Boolean(fieldErrors.province)}
                testID="address-province"
              />
              {fieldHint('province')}

              <Text style={styles.label}>{t('address_location')}</Text>
              <Text style={styles.hint}>{t('address_location_hint')}</Text>
              <View
                style={[
                  styles.locationBox,
                  fieldErrors.location ? styles.locationBoxError : null,
                ]}
                testID="address-location"
              >
                <Ionicons
                  name={locationOk ? 'location' : 'location-outline'}
                  size={20}
                  color={fieldErrors.location ? colors.destructive : colors.primary}
                />
                <Text
                  style={[
                    styles.locationText,
                    fieldErrors.location ? { color: colors.destructive } : null,
                  ]}
                >
                  {locationOk
                    ? t('address_location_set', {
                        lat: formatCoord(coords!.latitude),
                        lng: formatCoord(coords!.longitude),
                      })
                    : t('address_location_missing')}
                </Text>
              </View>
              {fieldHint('location')}
              <Button
                variant="outline"
                size="sm"
                onPress={applyDefaultLocation}
                disabled={busy}
                testID="address-location-default"
              >
                {t('address_location_use_default')}
              </Button>

              <Pressable
                style={styles.checkRow}
                onPress={() => setIsDefault((v) => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isDefault }}
                testID="address-default"
              >
                <Ionicons
                  name={isDefault ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={colors.primary}
                />
                <Text style={styles.checkText}>{t('address_use_default')}</Text>
              </Pressable>

              <Button onPress={() => void submit()} loading={busy} testID="address-submit">
                {editingId ? t('address_save_changes') : t('address_create')}
              </Button>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'flex-end',
    },
    keyboard: {
      width: '100%',
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '94%',
      backgroundColor: colors.card,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    title: { fontFamily: fonts.bold, fontSize: 16, color: colors.foreground },
    body: { padding: spacing.lg, gap: 8, paddingBottom: spacing['3xl'] },
    label: { fontFamily: fonts.medium, fontSize: 13, color: colors.mutedForeground, marginTop: 4 },
    hint: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      lineHeight: 16,
      marginTop: -2,
    },
    fieldError: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.destructive,
      marginTop: -2,
      marginBottom: 2,
    },
    locationBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      backgroundColor: colors.secondary,
    },
    locationBoxError: {
      borderColor: colors.destructive,
    },
    locationText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.foreground,
      lineHeight: 18,
    },
    checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 6 },
    checkText: { fontFamily: fonts.regular, fontSize: 14, color: colors.foreground },
  });
}
