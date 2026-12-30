/**
 * The Images section's three views: every image model by price, one model's
 * full price table, and the monthly estimator. Prices and sums come only from
 * the shared `@promptspend/core/images/estimate`, the same code behind
 * promptspend.com/images/, so the app and the website always agree.
 */
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text, TYPE_ROLES } from '@/components/AppText';
import { CountryBadge } from '@/components/CountryBadge';
import { CostBar } from '@/components/CostBars';
import { NumericField } from '@/components/NumericField';
import { Button, Card, Row } from '@/components/ui';
import { sourceHost } from '@/lib/mediaFormat';
import {
  DEFAULT_IMAGE_ESTIMATE,
  ESTIMATOR_QUALITIES,
  ESTIMATOR_SIZES,
  IMAGE_ESTIMATOR_SLOTS,
  IMAGES_PER_MONTH_MAX,
  INPUT_IMAGES_MAX,
  QUALITY_WORDS,
  defaultEstimatorIds,
  estimatorChoices,
  formatCheckDate,
  hasOneKPrice,
  imageModelsByPrice,
  providerOf,
  statusLabel,
  toggleEstimatorModel,
  wholeNumber,
} from '@/lib/imageModels';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import type { ImageCatalog, ImageModel } from '@promptspend/core';
import {
  formatImagePrice as usImagePrice,
  estimateImages,
  fromPrice,
  headlinePrice,
  sizesOf,
  type EstimatorQuality,
  type EstimatorSize,
} from '@promptspend/core/images/estimate';
import { LiveText, LiveView } from '@/components/Live';
import { formatCount, regional } from '@/lib/format';

const formatImagePrice = (usd: number): string => regional(usImagePrice(usd));

export { sourceHost };

function useStyles() {
  const { theme } = useMobileTheme();
  return { theme, styles: useMemo(() => createStyles(theme), [theme]) };
}

// ------------------------------------------------------------------ list

export function ImageModelList({
  catalog,
  onOpenModel,
}: {
  catalog: ImageCatalog;
  onOpenModel: (id: string) => void;
}) {
  const { styles } = useStyles();
  const models = useMemo(() => imageModelsByPrice(catalog), [catalog]);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.cardTitle}>
        Every image model, cheapest first
      </Text>
      <Text style={styles.muted}>
        Ordered by the price of one 1K image at standard quality. &ldquo;From&rdquo; is the cheapest image the
        vendor lists at any size.
      </Text>
      <View testID="image-model-list">
        {models.map((model) => {
          const provider = providerOf(catalog, model);
          const headline = headlinePrice(model);
          const status = statusLabel(model);
          return (
            <Pressable
              accessibilityHint="Opens every size and quality for this model"
              accessibilityLabel={`${model.displayName}, ${provider?.name ?? model.providerId}. ${
                hasOneKPrice(model) ? `${formatImagePrice(headline.usd)} per 1K image` : 'No 1K price'
              }, from ${formatImagePrice(fromPrice(model).usd)}.${status ? ` ${status}.` : ''}`}
              accessibilityRole="button"
              key={model.id}
              onPress={() => onOpenModel(model.id)}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              testID={`image-row-${model.id}`}
            >
              <View style={styles.rowMain}>
                <Text style={styles.rowName}>{model.displayName}</Text>
                <View style={styles.rowMeta}>
                  <Text style={styles.muted}>{provider?.name ?? model.providerId}</Text>
                  <CountryBadge country={provider?.country} />
                </View>
                {status ? <Text style={styles.status}>{status}</Text> : null}
              </View>
              <View style={styles.rowPrices}>
                <Text style={styles.price}>{hasOneKPrice(model) ? formatImagePrice(headline.usd) : '—'}</Text>
                <Text style={styles.priceUnit}>1K standard</Text>
                <Text style={styles.priceFrom}>from {formatImagePrice(fromPrice(model).usd)}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- detail

export function ImageModelDetail({
  catalog,
  model,
  onBack,
}: {
  catalog: ImageCatalog;
  model: ImageModel;
  onBack: () => void;
}) {
  const { styles, theme } = useStyles();
  const [linkError, setLinkError] = useState(false);
  const provider = providerOf(catalog, model);
  const status = statusLabel(model);
  const prices = useMemo(() => {
    const sizes = sizesOf(model);
    const rank = (q: string) => ['low', 'medium', 'standard', 'high'].indexOf(q);
    return [...model.prices].sort(
      (a, b) => sizes.indexOf(a.size) - sizes.indexOf(b.size) || rank(a.quality) - rank(b.quality),
    );
  }, [model]);
  const openSource = async () => {
    setLinkError(false);
    try {
      await WebBrowser.openBrowserAsync(model.provenance.verifiedUrl, {
        controlsColor: theme.accent,
        dismissButtonStyle: 'close',
        toolbarColor: theme.surface,
      });
    } catch {
      setLinkError(true);
    }
  };

  return (
    <View style={styles.card} testID="image-model-detail">
      <Pressable
        accessibilityLabel="Back to all image models"
        accessibilityRole="button"
        onPress={onBack}
        style={styles.backButton}
      >
        <Text style={styles.link}>‹ All image models</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.detailTitle}>
        {model.displayName}
      </Text>
      <View style={styles.rowMeta}>
        <Text style={styles.muted}>{provider?.name ?? model.providerId}</Text>
        <CountryBadge country={provider?.country} />
      </View>
      {model.aka ? <Text style={styles.muted}>Also called {model.aka}</Text> : null}
      <Text style={styles.muted}>API model id: {model.vendorModelId}</Text>
      {status ? (
        <Text style={styles.status}>
          {status}
          {model.shutdownDate ? `, shutting down ${formatCheckDate(model.shutdownDate)}` : ''}
        </Text>
      ) : null}
      {model.editOnly ? (
        <Text style={styles.muted}>Edits an input image; it cannot start from a prompt alone.</Text>
      ) : null}

      <Text accessibilityRole="header" style={styles.sectionTitle}>
        Price per image
      </Text>
      <View testID="image-price-table">
        {prices.map((price) => (
          <View key={`${price.size}/${price.quality}`} style={styles.priceRow}>
            <View style={styles.priceRowHead}>
              <Text style={styles.priceRowLabel}>
                {price.size === 'any' ? 'Any size' : price.size} · {QUALITY_WORDS[price.quality]}
              </Text>
              <Text style={styles.price}>{formatImagePrice(price.usd)}</Text>
            </View>
            {price.label ? <Text style={styles.muted}>{price.label}</Text> : null}
            {price.basis === 'vendor-stated' ? (
              <Text style={styles.muted}>The vendor&rsquo;s own per-image figure for its token price.</Text>
            ) : null}
            {price.basis === 'calculated' && price.working ? (
              <View style={styles.working}>
                <Text style={styles.workingTitle}>How we worked it out</Text>
                <Text style={styles.workingText}>{price.working}</Text>
              </View>
            ) : null}
          </View>
        ))}
      </View>

      {model.inputImage ? (
        <Text style={styles.muted}>
          Input images:{' '}
          {model.inputImage.usd === 0 ? 'free' : `${formatImagePrice(model.inputImage.usd)} each`}
          {model.inputImage.note ? ` (${model.inputImage.note})` : ''}
        </Text>
      ) : null}
      {model.batchFactor ? (
        <Text style={styles.muted}>
          Batch requests cost {Math.round(model.batchFactor * 100)}% of these prices.
        </Text>
      ) : null}
      {model.intro ? (
        <Text style={styles.muted}>
          Introductory rate: {Math.round(model.intro.factor * 100)}% of these prices until{' '}
          {formatCheckDate(model.intro.until)}
          {model.intro.note ? ` (${model.intro.note})` : ''}. Estimates use the full price.
        </Text>
      ) : null}
      {model.openPromo ? (
        <Text style={styles.muted}>
          Promotion with no end date: {model.openPromo.note}. Estimates use the full price.
        </Text>
      ) : null}

      <View style={styles.source}>
        <Text style={styles.muted}>
          Checked on the vendor&rsquo;s page {formatCheckDate(model.provenance.lastVerified)}.
        </Text>
        <Pressable
          accessibilityHint="Opens the vendor's pricing page in a browser"
          accessibilityLabel={`Source: ${sourceHost(model.provenance.verifiedUrl)}, the vendor's pricing page`}
          accessibilityRole="link"
          onPress={() => void openSource()}
          testID="image-source-link"
        >
          <Text style={styles.link}>Source: {sourceHost(model.provenance.verifiedUrl)} ›</Text>
        </Pressable>
        {model.provenance.needsReview ? (
          <Text style={styles.status}>Under review: {model.provenance.reviewNote}</Text>
        ) : null}
        {linkError ? (
          <LiveText style={styles.error}>
            This link could not open. Check your connection and try again.
          </LiveText>
        ) : null}
      </View>
    </View>
  );
}

// ------------------------------------------------------------- estimator

function Chip({
  label,
  onPress,
  selected,
  disabled = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  selected: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const { styles } = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected, disabled && styles.chipDisabled]}
      testID={testID}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function ImageEstimator({ catalog }: { catalog: ImageCatalog }) {
  const { styles } = useStyles();
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const choices = useMemo(() => estimatorChoices(catalog), [catalog]);
  const [selected, setSelected] = useState<string[]>(() => defaultEstimatorIds(catalog));
  const [images, setImages] = useState(DEFAULT_IMAGE_ESTIMATE.imagesPerMonth);
  const [refs, setRefs] = useState(DEFAULT_IMAGE_ESTIMATE.inputImagesPerImage);
  const [size, setSize] = useState<EstimatorSize>(DEFAULT_IMAGE_ESTIMATE.size);
  const [quality, setQuality] = useState<EstimatorQuality>(DEFAULT_IMAGE_ESTIMATE.quality);

  const rows = useMemo(() => {
    const models = selected
      .map((id) => choices.find((m) => m.id === id))
      .filter((m): m is ImageModel => m !== undefined);
    return estimateImages(models, {
      imagesPerMonth: wholeNumber(images, IMAGES_PER_MONTH_MAX),
      size,
      quality,
      inputImagesPerImage: wholeNumber(refs, INPUT_IMAGES_MAX),
    });
  }, [choices, images, quality, refs, selected, size]);

  const costs = rows.filter((row) => row.offered).map((row) => row.perMonth);
  const cheapest = Math.min(...costs);
  const dearest = Math.max(0, ...costs);
  const work = `${formatCount(wholeNumber(images, IMAGES_PER_MONTH_MAX))} images a month · ${size} · ${QUALITY_WORDS[quality]}`;

  return (
    <View style={styles.stack} testID="image-estimator">
      <Card flush>
        <Row
          accessibilityHint={editing ? 'Closes the settings' : 'Opens the settings behind these costs'}
          accessibilityLabel={`${work}. ${editing ? 'Done' : 'Edit'}`}
          accessibilityState={{ expanded: editing }}
          first
          onPress={() => setEditing((current) => !current)}
          title={work}
          trailing={<Text style={styles.link}>{editing ? 'Done' : 'Edit'}</Text>}
        />
        {editing && (
          <View style={styles.settings}>
            <NumericField
              accessibilityHint="How many images you generate each month"
              label="Images a month"
              max={IMAGES_PER_MONTH_MAX}
              onChange={setImages}
              step={1}
              suffix="images"
              value={images}
            />
            <Text style={styles.fieldLabel}>Size</Text>
            <View style={styles.chips}>
              {ESTIMATOR_SIZES.map((s) => (
                <Chip
                  key={s}
                  label={s}
                  onPress={() => setSize(s)}
                  selected={size === s}
                  testID={`size-${s}`}
                />
              ))}
            </View>
            <Text style={styles.fieldLabel}>Quality</Text>
            <View style={styles.chips}>
              {ESTIMATOR_QUALITIES.map((q) => (
                <Chip
                  key={q}
                  label={QUALITY_WORDS[q]}
                  onPress={() => setQuality(q)}
                  selected={quality === q}
                  testID={`quality-${q}`}
                />
              ))}
            </View>
            <NumericField
              accessibilityHint="Reference images sent with each generated image"
              label="Input images per image"
              max={INPUT_IMAGES_MAX}
              onChange={setRefs}
              step={1}
              suffix="each"
              value={refs}
            />
          </View>
        )}
      </Card>
      <Card>
        <LiveView
          announce={rows
            .filter((row) => row.offered)
            .map((row) => `${row.model.displayName}, ${formatImagePrice(row.perMonth)} per month`)
            .join('. ')}
          quiet
          style={styles.results}
          testID="image-estimate-results"
        >
          {rows.length === 0 ? <Text style={styles.muted}>Choose up to four models to compare.</Text> : null}
          {rows.map((row, index) => (
            <View
              key={row.model.id}
              style={[styles.resultRow, index === 0 && styles.resultFirst]}
              testID={`estimate-row-${row.model.id}`}
            >
              <View style={styles.priceRowHead}>
                <Text style={styles.rowName}>{row.model.displayName}</Text>
                <Text style={styles.price}>
                  {row.offered ? `${formatImagePrice(row.perMonth)} a month` : '—'}
                </Text>
              </View>
              {row.offered ? (
                <CostBar best={row.perMonth === cheapest} length={dearest > 0 ? row.perMonth / dearest : 0} />
              ) : null}
              {row.offered ? (
                <Text style={styles.muted}>
                  {formatImagePrice(row.perImage + row.inputPerImage)} per image ·{' '}
                  {formatImagePrice(row.perYear)} a year
                </Text>
              ) : null}
              {row.notes.map((note) => (
                <Text key={note} style={styles.note}>
                  {note}
                </Text>
              ))}
            </View>
          ))}
        </LiveView>
        <Button
          accessibilityState={{ expanded: picking }}
          label={picking ? 'Done choosing' : 'Change models'}
          onPress={() => setPicking((current) => !current)}
        />
        {picking && (
          <>
            <Text style={styles.fieldLabel}>
              Models ({selected.length} of {IMAGE_ESTIMATOR_SLOTS})
            </Text>
            <View style={styles.chips}>
              {choices.map((m) => {
                const on = selected.includes(m.id);
                return (
                  <Chip
                    disabled={!on && selected.length >= IMAGE_ESTIMATOR_SLOTS}
                    key={m.id}
                    label={m.displayName}
                    onPress={() => setSelected((current) => toggleEstimatorModel(current, m.id))}
                    selected={on}
                    testID={`pick-${m.id}`}
                  />
                );
              })}
            </View>
          </>
        )}
        <Text style={styles.muted}>
          Low is each company&rsquo;s cheapest setting and High its most expensive. If a company lists no
          price for a size, we say so.
        </Text>
      </Card>
    </View>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    stack: { gap: 16 },
    settings: { borderTopColor: theme.border, borderTopWidth: 1, gap: 12, padding: 16 },
    card: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 16,
      borderWidth: 1,
      gap: 12,
      padding: 16,
    },
    cardTitle: { color: theme.text, fontSize: 18, fontWeight: '700', lineHeight: 24 },
    detailTitle: { color: theme.text, fontSize: 22, fontWeight: '700', lineHeight: 28 },
    sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '700', lineHeight: 22, marginTop: 4 },
    muted: { color: theme.mutedText, ...TYPE_ROLES.caption },
    status: { color: theme.warning, ...TYPE_ROLES.caption, fontWeight: '700' },
    error: { color: theme.danger, ...TYPE_ROLES.caption },
    link: { color: theme.accent, ...TYPE_ROLES.label, fontWeight: '700' },
    backButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
    row: {
      alignItems: 'flex-start',
      borderTopColor: theme.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 12,
      minHeight: 44,
      paddingVertical: 12,
    },
    rowPressed: { backgroundColor: theme.accentSoft },
    rowMain: { flex: 1, gap: 4, minWidth: 0 },
    rowName: { color: theme.text, flexShrink: 1, fontSize: 15, fontWeight: '700', lineHeight: 20 },
    rowMeta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    rowPrices: { alignItems: 'flex-end', flexShrink: 0, gap: 2 },
    price: {
      color: theme.text,
      fontSize: 16,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      lineHeight: 22,
    },
    priceUnit: { color: theme.mutedText, fontSize: 12, lineHeight: 16 },
    priceFrom: { color: theme.mutedText, fontSize: 12, fontVariant: ['tabular-nums'], lineHeight: 16 },
    priceRow: { borderTopColor: theme.border, borderTopWidth: 1, gap: 4, paddingVertical: 10 },
    priceRowHead: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
    priceRowLabel: { color: theme.text, flexShrink: 1, ...TYPE_ROLES.label, fontWeight: '600' },
    working: {
      backgroundColor: theme.background,
      borderColor: theme.border,
      borderRadius: 10,
      borderWidth: 1,
      gap: 4,
      padding: 10,
    },
    workingTitle: { color: theme.text, fontSize: 12, fontWeight: '700', lineHeight: 16 },
    workingText: { color: theme.text, ...TYPE_ROLES.caption },
    source: { gap: 6 },
    fieldLabel: { color: theme.text, fontSize: 15, fontWeight: '600', lineHeight: 20 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: 'center',
      maxWidth: '100%',
      minHeight: 44,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    chipSelected: { backgroundColor: theme.accent, borderColor: theme.accent },
    chipDisabled: { opacity: 0.45 },
    chipText: { color: theme.text, fontSize: 14, fontWeight: '600', lineHeight: 18 },
    chipTextSelected: { color: theme.onAccent },
    results: { gap: 0 },
    resultFirst: { borderTopWidth: 0, paddingTop: 0 },
    resultRow: { borderTopColor: theme.border, borderTopWidth: 1, gap: 4, paddingVertical: 10 },
    note: { color: theme.mutedText, fontSize: 12, fontStyle: 'italic', lineHeight: 16 },
  });
}
