import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  createProductReview,
  fetchProductReviews,
  type ProductReviewItem,
} from '../../../api/shop';
import { useAuth } from '../../../auth/AuthContext';
import { InlineError } from '../../feedback/InlineError';
import { t, userErrorMessage } from '../../../i18n';
import { showMessageToast } from '../../../lib/feedback';
import { type ColorTokens, radius } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';
import { Button } from '../../ui/Button';

type Props = {
  productId: string;
  /** Rating agregado del catálogo (averageRating). */
  rating?: number;
  reviewCount?: number;
  active?: boolean;
  /** Navegar a login cuando hace falta sesión para escribir. */
  onRequireLogin?: () => void;
  testID?: string;
};

/** null = todas; resto = estrellas exactas (5→1). */
const RATING_FILTER_OPTIONS = [null, 5, 4, 3, 2, 1] as const;

function Stars({
  value,
  colors,
  size = 14,
  onSelect,
}: {
  value: number;
  colors: ColorTokens;
  size?: number;
  onSelect?: (n: number) => void;
}) {
  const full = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = (
          <Ionicons
            key={n}
            name={n <= full ? 'star' : 'star-outline'}
            size={size}
            color={n <= full ? colors.star : colors.starEmpty}
          />
        );
        if (!onSelect) return icon;
        return (
          <Pressable
            key={n}
            onPress={() => onSelect(n)}
            accessibilityRole="button"
            accessibilityLabel={`${n}`}
            hitSlop={6}
            testID={`product-review-star-${n}`}
          >
            {icon}
          </Pressable>
        );
      })}
    </View>
  );
}

function ReviewRow({
  review,
  colors,
  styles,
}: {
  review: ProductReviewItem;
  colors: ColorTokens;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.reviewCard} testID={`product-review-${review.id}`}>
      <View style={styles.reviewHeader}>
        <Stars value={review.rating} colors={colors} />
        <Text style={styles.reviewMeta} numberOfLines={1}>
          {review.authorName}
          {review.createdAtLabel ? ` · ${review.createdAtLabel}` : ''}
        </Text>
      </View>
      {review.title ? <Text style={styles.reviewTitle}>{review.title}</Text> : null}
      {review.comment ? <Text style={styles.reviewBody}>{review.comment}</Text> : null}
    </View>
  );
}

/** Sección de reseñas: ver listado + escribir (createReview) con auth. */
export function ProductReviewsSection({
  productId,
  rating,
  reviewCount,
  active = true,
  onRequireLogin,
  testID = 'product-reviews-section',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const auth = useAuth();
  const loggedIn = auth.hasToken && auth.status === 'authenticated';

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [reviews, setReviews] = useState<ProductReviewItem[]>([]);
  const [listOpen, setListOpen] = useState(false);
  /** null = todas las valoraciones */
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);
  const [writeOpen, setWriteOpen] = useState(false);
  const [draftRating, setDraftRating] = useState(0);
  const [draftSubject, setDraftSubject] = useState('');
  const [draftComment, setDraftComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState(false);
  const writeScrollRef = useRef<ScrollView>(null);
  const fieldOffsetY = useRef({ subject: 0, comment: 0 });

  /** Tras abrir el teclado, lleva el input enfocado a la zona visible del sheet. */
  const scrollFieldIntoView = useCallback((field: 'subject' | 'comment') => {
    const y = fieldOffsetY.current[field];
    const delay = Platform.OS === 'ios' ? 80 : 120;
    setTimeout(() => {
      writeScrollRef.current?.scrollTo({
        y: Math.max(0, y - spacing.md),
        animated: true,
      });
    }, delay);
  }, []);

  const filteredReviews = useMemo(() => {
    if (ratingFilter == null) return reviews;
    return reviews.filter((r) => Math.round(r.rating) === ratingFilter);
  }, [reviews, ratingFilter]);

  const reload = useCallback(() => {
    if (!productId) return;
    setLoading(true);
    setError(false);
    fetchProductReviews(productId, { limit: 20, offset: 0 })
      .then((list) => setReviews(list))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [productId]);

  useEffect(() => {
    if (!active || !productId) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    setReviews([]);
    setListOpen(false);
    setRatingFilter(null);
    setWriteOpen(false);
    setDraftRating(0);
    setDraftSubject('');
    setDraftComment('');
    setFormError(null);
    setSuccessBanner(false);
    fetchProductReviews(productId, { limit: 20, offset: 0 })
      .then((list) => {
        if (!cancelled) setReviews(list);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active, productId]);

  const summaryCount =
    typeof reviewCount === 'number'
      ? reviewCount
      : reviews.length > 0
        ? reviews.length
        : undefined;

  const openWrite = () => {
    if (!loggedIn) {
      showMessageToast(t('product_modal_review_login_body'), 'info');
      onRequireLogin?.();
      return;
    }
    // No hard-block con canReviewProduct: respuestas null/desconocidas o gates
    // del backend mal interpretados bloqueaban el formulario. createReview es la
    // fuente de verdad; si no está permitido, el submit mostrará el error.
    setDraftRating(0);
    setDraftSubject('');
    setDraftComment('');
    setFormError(null);
    setWriteOpen(true);
  };

  const submitReview = async () => {
    if (draftRating < 1 || draftRating > 5) {
      const msg = t('product_modal_review_rating_required');
      setFormError(msg);
      showMessageToast(msg, 'error');
      return;
    }
    const comment = draftComment.trim();
    if (!comment) {
      const msg = t('product_modal_review_comment_required');
      setFormError(msg);
      showMessageToast(msg, 'error');
      return;
    }
    const title = draftSubject.trim();
    setSubmitting(true);
    setFormError(null);
    try {
      await createProductReview({
        productId,
        rating: draftRating,
        comment,
        ...(title ? { title } : {}),
      });
      setWriteOpen(false);
      setDraftRating(0);
      setDraftSubject('');
      setDraftComment('');
      setSuccessBanner(true);
      reload();
      showMessageToast(t('product_modal_review_submit_success'), 'success');
    } catch (err) {
      const msg = userErrorMessage(err, 'product_modal_review_submit_failed');
      setFormError(msg);
      showMessageToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
    <View style={styles.wrap} testID={testID}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>{t('product_modal_reviews_title')}</Text>
        {typeof rating === 'number' && (summaryCount ?? 0) > 0 ? (
          <View style={styles.summary}>
            <Ionicons name="star" size={14} color={colors.star} />
            <Text style={styles.summaryText}>{rating.toFixed(1)}</Text>
            {typeof summaryCount === 'number' ? (
              <Text style={styles.summaryCount}>
                {t('product_reviews', { count: summaryCount })}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      {successBanner ? (
        <Text style={styles.successBanner} testID={`${testID}-success`}>
          {t('product_modal_review_submit_success')}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <Button
          variant="outline"
          size="sm"
          onPress={() => setListOpen(true)}
          style={styles.actionBtn}
          testID={`${testID}-view`}
        >
          {t('product_modal_reviews_view')}
        </Button>
        <Button
          variant="accent"
          size="sm"
          onPress={openWrite}
          style={styles.actionBtn}
          testID={`${testID}-write`}
        >
          {t('product_modal_reviews_write')}
        </Button>
      </View>
    </View>

      {/* List/write sheets fuera del wrap: Modales portal nativo (evita anidar UI en el scroll del ProductModal). */}
      <Modal
        visible={listOpen && active}
        animationType="slide"
        transparent
        onRequestClose={() => {
          setListOpen(false);
          setRatingFilter(null);
        }}
      >
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheet} testID={`${testID}-list-sheet`}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{t('product_modal_reviews_list_title')}</Text>
              <Pressable
                onPress={() => {
                  setListOpen(false);
                  setRatingFilter(null);
                }}
                accessibilityRole="button"
                accessibilityLabel={t('common_close')}
                testID={`${testID}-list-close`}
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color={colors.foreground} />
              </Pressable>
            </View>
            {loading ? (
              <View style={styles.center} testID={`${testID}-loading`}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : error ? (
              <Text style={styles.empty} testID={`${testID}-error`}>
                {t('product_modal_reviews_error')}
              </Text>
            ) : reviews.length === 0 ? (
              <Text style={styles.empty} testID={`${testID}-empty`}>
                {t('product_modal_reviews_empty')}
              </Text>
            ) : (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.filterChips}
                  style={styles.filterChipsScroll}
                  testID={`${testID}-rating-filters`}
                >
                  {RATING_FILTER_OPTIONS.map((option) => {
                    const selected = ratingFilter === option;
                    const label =
                      option == null
                        ? t('product_modal_reviews_filter_all')
                        : t('product_modal_reviews_filter_stars', { n: option });
                    return (
                      <Pressable
                        key={option == null ? 'all' : String(option)}
                        style={[styles.filterChip, selected && styles.filterChipActive]}
                        onPress={() => setRatingFilter(option)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={label}
                        testID={
                          option == null
                            ? `${testID}-filter-all`
                            : `${testID}-filter-${option}`
                        }
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            selected && styles.filterChipTextActive,
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                {filteredReviews.length === 0 ? (
                  <Text style={styles.empty} testID={`${testID}-filter-empty`}>
                    {t('product_modal_reviews_filter_empty')}
                  </Text>
                ) : (
                  <ScrollView showsVerticalScrollIndicator={false} style={styles.sheetScroll}>
                    <View style={styles.list}>
                      {filteredReviews.map((r) => (
                        <ReviewRow key={r.id} review={r} colors={colors} styles={styles} />
                      ))}
                    </View>
                  </ScrollView>
                )}
              </>
            )}
          </View>
        </View>
      </Modal>

      {/*
        Modal hermano (portal nativo), no “otro sheet” distinto: es el que abre
        el botón Escribir reseña desde ProductModal → ProductReviewsSection.
        Orden fijo como la web: rating → título/asunto opcional → cuerpo.
      */}
      <Modal
        visible={writeOpen && active}
        animationType="slide"
        transparent
        statusBarTranslucent
        onRequestClose={() => !submitting && setWriteOpen(false)}
      >
        {/* Mismo patrón que AddressFormModal: backdrop → KAV → sheet → ScrollView. */}
        <View style={styles.sheetBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
            style={styles.writeKeyboard}
          >
            <View style={styles.writeSheet} testID={`${testID}-write-sheet`}>
              <View style={styles.sheetHeader}>
                <View style={styles.writeTitleBlock}>
                  <Text style={styles.sheetTitle}>{t('product_modal_review_write_title')}</Text>
                  <Text style={styles.verifiedBuyer} testID={`${testID}-verified-buyer`}>
                    {t('product_modal_review_verified_buyer')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => !submitting && setWriteOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel={t('common_close')}
                  testID={`${testID}-write-close`}
                  hitSlop={8}
                >
                  <Ionicons name="close" size={22} color={colors.foreground} />
                </Pressable>
              </View>

              <ScrollView
                ref={writeScrollRef}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.writeScrollContent}
                style={styles.writeScroll}
                bounces={false}
              >
                <Text style={styles.fieldLabel}>{t('product_modal_review_rating_label')}</Text>
                <Stars value={draftRating} colors={colors} size={28} onSelect={setDraftRating} />

                {/* Asunto/título opcional — siempre montado en este sheet (sin condicionales). */}
                <View
                  collapsable={false}
                  style={styles.subjectBlock}
                  testID={`${testID}-subject-block`}
                  onLayout={(e) => {
                    fieldOffsetY.current.subject = e.nativeEvent.layout.y;
                  }}
                >
                  <TextInput
                    style={styles.subjectInput}
                    value={draftSubject}
                    onChangeText={(v) => {
                      setDraftSubject(v);
                      if (formError) setFormError(null);
                    }}
                    onFocus={() => scrollFieldIntoView('subject')}
                    placeholder={t('product_modal_review_subject_placeholder')}
                    placeholderTextColor={colors.mutedForeground}
                    maxLength={120}
                    editable={!submitting}
                    returnKeyType="next"
                    blurOnSubmit
                    testID={`${testID}-subject`}
                    accessibilityLabel={t('product_modal_review_subject_label')}
                  />
                </View>

                <View
                  collapsable={false}
                  onLayout={(e) => {
                    fieldOffsetY.current.comment = e.nativeEvent.layout.y;
                  }}
                >
                  <TextInput
                    style={styles.commentInput}
                    value={draftComment}
                    onChangeText={(v) => {
                      setDraftComment(v);
                      if (formError) setFormError(null);
                    }}
                    onFocus={() => scrollFieldIntoView('comment')}
                    placeholder={t('product_modal_review_comment_placeholder')}
                    placeholderTextColor={colors.mutedForeground}
                    multiline
                    maxLength={2000}
                    editable={!submitting}
                    testID={`${testID}-comment`}
                    accessibilityLabel={t('product_modal_review_comment_label')}
                  />
                </View>

                {formError ? (
                  <InlineError
                    message={formError}
                    style={{ marginTop: spacing.md }}
                    testID={`${testID}-form-error`}
                  />
                ) : null}

                <Button
                  onPress={() => {
                    void submitReview();
                  }}
                  loading={submitting}
                  disabled={submitting}
                  style={{ marginTop: spacing.md }}
                  testID={`${testID}-submit`}
                >
                  {t('product_modal_review_submit')}
                </Button>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: {
      marginTop: spacing.md,
      paddingTop: spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: spacing.sm,
    },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: colors.mutedForeground,
    },
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    summaryText: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.foreground,
    },
    summaryCount: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    successBanner: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.success,
      marginBottom: spacing.sm,
    },
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    actionBtn: {
      flexGrow: 1,
      minWidth: 140,
    },
    center: {
      paddingVertical: spacing.lg,
      alignItems: 'center',
    },
    empty: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      fontStyle: 'italic',
      paddingVertical: spacing.sm,
    },
    list: {
      gap: spacing.sm,
      paddingBottom: spacing.lg,
    },
    reviewCard: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.secondary,
      padding: spacing.md,
      gap: 6,
    },
    reviewHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      flexWrap: 'wrap',
    },
    reviewMeta: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      flexShrink: 1,
    },
    reviewTitle: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
    },
    reviewBody: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.foreground,
    },
    sheetBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.45)',
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '88%',
      backgroundColor: colors.card,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      padding: spacing.lg,
      paddingBottom: spacing['3xl'],
    },
    writeKeyboard: {
      width: '100%',
      justifyContent: 'flex-end',
    },
    writeSheet: {
      maxHeight: '94%',
      backgroundColor: colors.card,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.md,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
      gap: 12,
    },
    writeTitleBlock: {
      flex: 1,
      gap: 4,
    },
    sheetTitle: {
      fontFamily: fonts.semibold,
      fontSize: 18,
      color: colors.foreground,
    },
    verifiedBuyer: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
    },
    sheetScroll: {
      flexGrow: 0,
    },
    writeScroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    writeScrollContent: {
      paddingBottom: spacing['3xl'],
    },
    filterChipsScroll: {
      flexGrow: 0,
      marginBottom: spacing.sm,
    },
    filterChips: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingBottom: 2,
    },
    filterChip: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.secondary,
      borderRadius: radius.full,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    filterChipActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    filterChipText: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    filterChipTextActive: {
      color: colors.accentForeground,
      fontFamily: fonts.semibold,
    },
    fieldLabel: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.mutedForeground,
      marginBottom: 8,
    },
    subjectBlock: {
      marginTop: spacing.lg,
      marginBottom: spacing.md,
    },
    subjectInput: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.background,
      paddingHorizontal: 14,
      paddingVertical: Platform.OS === 'ios' ? 12 : 10,
      fontFamily: fonts.regular,
      fontSize: 15,
      color: colors.foreground,
      height: 48,
      width: '100%',
    },
    commentInput: {
      minHeight: 120,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.background,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontFamily: fonts.regular,
      fontSize: 15,
      color: colors.foreground,
      textAlignVertical: 'top',
      width: '100%',
    },
  });
}
