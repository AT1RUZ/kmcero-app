/**
 * Alta/edición de dirección (carnet cubano + FUC opcional). Mutations vía shop.ts → graphqlClient.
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
  DEFAULT_ADDRESS_COUNTRY,
  DEFAULT_ADDRESS_ZIP_CODE,
  isCubanIdCardFormat,
  normalizeCubanMobilePhone,
} from '../../api/addressValidation';
import { fucLookupUserMessage, lookupFuc, type BuyerAddress } from '../../api/shop';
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
  // const [zipCode, setZipCode] = useState(DEFAULT_ADDRESS_ZIP_CODE);
  const [carnet, setCarnet] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [fucBusy, setFucBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLabel(initial?.label ?? '');
    setFullName(initial?.fullName ?? '');
    setPhone(initial?.phone ?? '');
    setLine1(initial?.line1 ?? '');
    setMunicipality(initial?.municipality ?? '');
    setProvince(initial?.province ?? '');
    // setZipCode(initial?.zipCode?.trim() || DEFAULT_ADDRESS_ZIP_CODE);
    setCarnet(initial?.identityDocumentNumber ?? '');
    setIsDefault(Boolean(initial?.isDefault));
  }, [visible, initial]);

  const busy = createMutation.isPending || updateMutation.isPending;

  const runFucLookup = async () => {
    if (fucBusy) return;
    const digits = carnet.replace(/\D/g, '');
    if (!isCubanIdCardFormat(digits)) {
      showMessageToast(t('address_carnet_invalid'), 'info');
      return;
    }
    setFucBusy(true);
    try {
      const res = await lookupFuc(digits);
      if (res.fullName) setFullName(res.fullName);
    } catch (err) {
      logError(err, 'address.fucLookup');
      showMessageToast(fucLookupUserMessage(err), 'error');
    } finally {
      setFucBusy(false);
    }
  };

  const submit = async () => {
    if (busy) return;
    const digits = carnet.replace(/\D/g, '');
    if (!isCubanIdCardFormat(digits)) {
      showMessageToast(t('address_carnet_invalid'), 'info');
      return;
    }
    const normalizedPhone = normalizeCubanMobilePhone(phone);
    if (!fullName.trim() || !normalizedPhone || !line1.trim() || !municipality.trim() || !province.trim()) {
      showMessageToast(
        !normalizeCubanMobilePhone(phone) && phone.trim()
          ? t('checkout_phone_invalid')
          : t('address_required'),
        'info',
      );
      return;
    }

    const input = {
      name: label.trim() || null,
      recipient: fullName.trim(),
      phone: normalizedPhone,
      street: line1.trim(),
      city: municipality.trim(),
      state: province.trim(),
      // C20: UI sin CP; default (String!); '' también cae a DEFAULT en shop.ts
      zipCode: DEFAULT_ADDRESS_ZIP_CODE,
      country: initial?.country?.trim() || DEFAULT_ADDRESS_COUNTRY,
      identityDocumentType: 'ID_CARD' as const,
      identityCard: digits,
      isDefault,
    };

    try {
      if (editingId) {
        const addr = await updateMutation.mutateAsync({ id: editingId, ...input });
        onSaved(addr.id);
        onClose();
        return;
      }
      const addr = await createMutation.mutateAsync(input);
      onSaved(addr.id);
      onClose();
    } catch (err) {
      logError(err, 'address.save');
      showMessageToast(userErrorMessage(err, 'address_save_failed'), 'error');
    }
  };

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
            <Text style={styles.label}>{t('address_label_optional')}</Text>
            <Input
              value={label}
              onChangeText={setLabel}
              placeholder={t('address_label_placeholder')}
              maxLength={40}
              testID="address-label"
            />

            <Text style={styles.label}>{t('address_carnet')}</Text>
            <Input
              value={carnet}
              onChangeText={setCarnet}
              keyboardType="number-pad"
              maxLength={11}
              placeholder={t('address_carnet_placeholder')}
              testID="address-carnet"
            />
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
              onChangeText={setFullName}
              placeholder={t('address_full_name_placeholder')}
              autoComplete="name"
              maxLength={120}
              testID="address-full-name"
            />

            <Text style={styles.label}>{t('address_phone')}</Text>
            <Input
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="5xxxxxxx"
              maxLength={16}
              testID="address-phone"
            />

            <Text style={styles.label}>{t('address_line1')}</Text>
            <Input
              value={line1}
              onChangeText={setLine1}
              placeholder={t('address_line1_placeholder')}
              maxLength={200}
              testID="address-line1"
            />

            <Text style={styles.label}>{t('address_municipality')}</Text>
            <Input
              value={municipality}
              onChangeText={setMunicipality}
              maxLength={80}
              testID="address-municipality"
            />

            <Text style={styles.label}>{t('address_province')}</Text>
            <Input
              value={province}
              onChangeText={setProvince}
              maxLength={80}
              testID="address-province"
            />

            {/* C20: código postal oculto; se envía '' → DEFAULT_ADDRESS_ZIP_CODE en API */}
            {/* <Text style={styles.label}>{t('address_zip')}</Text>
            <Input
              value={zipCode}
              onChangeText={setZipCode}
              keyboardType="number-pad"
              maxLength={5}
              placeholder={t('address_zip_placeholder')}
              testID="address-zip"
            /> */}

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
    checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 6 },
    checkText: { fontFamily: fonts.regular, fontSize: 14, color: colors.foreground },
  });
}
