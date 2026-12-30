/**
 * The Video section's three views: every video model by its price per second,
 * one model's full price table, and the monthly estimator. Prices and sums come
 * only from the shared `@promptspend/core/video/estimate`, the same code behind
 * promptspend.com/video/, so the app and the website always agree.
 *
 * Every figure here is a price per second of generated video.
 */
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text, TYPE_ROLES } from '@/components/AppText';
import { CountryBadge } from '@/components/CountryBadge';
import { CostBar } from '@/components/CostBars';
import { NumericField } from '@/components/NumericField';
import { Button, Card, Row } from '@/components/ui';
import { formatCheckDate, sourceHost, wholeNumber } from '@/lib/mediaFormat';
import {
  CLIPS_PER_MONTH_MAX,
  DEFAULT_VIDEO_ESTIMATE,
  ESTIMATOR_RESOLUTIONS,
  ESTIMATOR_SOUND,
  EXAMPLE_SECONDS,
  SECONDS_MAX,
  SOUND_WORDS,
  VIDEO_ESTIMATOR_SLOTS,
  billingSentence,
  defaultEstimatorIds,
  estimatorChoices,
  fromPerSecond,
  percentOff,
  pricesForPage,
  providerOf,
  resolutionWord,
  sevenTwentyPrices,
  shutdownWords,
  soundWord,
  statusLabel,
  toggleEstimatorModel,
  videoModelsByPrice,
} from '@/lib/videoModels';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import type { VideoCatalog, VideoModel, VideoResolution } from '@promptspend/core';
import {
  formatVideoPrice as usVideoPrice,
  estimateVideo,
  resolutionsOf,
  type EstimatorResolution,
  type EstimatorSound,
} from '@promptspend/core/video/estimate';
import { LiveText, LiveView } from '@/components/Live';
import { formatCount, regional } from '@/lib/format';

const formatVideoPrice = (usd: number): string => regional(usVideoPrice(usd));

function useStyles() {
  const { theme } = useMobileTheme();
  return { theme, styles: useMemo(() => createStyles(theme), [theme]) };
}

/** "$0.10 a second at 720p with sound, $0.08 silent", for a screen reader. */
function rowSummary(model: VideoModel): string {
  const { withSound, silent } = sevenTwentyPrices(model);
  const parts: string[] = [];
  if (withSound !== undefined) parts.push(`${formatVideoPrice(withSound)} a second at 720p with sound`);
  if (silent !== undefined)
    parts.push(
      withSound !== undefined
        ? `${formatVideoPrice(silent)} silent`
        : `${formatVideoPrice(silent)} a second at 720p silent`,
    );
  if (parts.length === 0) parts.push('No 720p price');
  return `${parts.join(', ')}, from ${formatVideoPrice(fromPerSecond(model))} a second`;
}

// ------------------------------------------------------------------ list

export function VideoModelList({
  catalog,
  onOpenModel,
}: {
  catalog: VideoCatalog;
  onOpenModel: (id: string) => void;
}) {
  const { styles } = useStyles();
  const models = useMemo(() => videoModelsByPrice(catalog), [catalog]);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.cardTitle}>
        Every video model, cheapest at 720p first
      </Text>
      <Text style={styles.muted}>
        Prices are per second of video. The 720p figures are like for like where a vendor offers them;
        &ldquo;from&rdquo; is the lowest price a model lists at any resolution.
      </Text>
      <View testID="video-model-list">
        {models.map((model) => {
          const provider = providerOf(catalog, model);
          const { withSound, silent } = sevenTwentyPrices(model);
          const status = statusLabel(model);
          const resolutions = resolutionsOf(model)
            .map((r) => (r === 'any' ? 'Any' : r))
            .join(' · ');
          return (
            <Pressable
              accessibilityHint="Opens every resolution and sound price for this model"
              accessibilityLabel={`${model.displayName}, ${provider?.name ?? model.providerId}. ${rowSummary(
                model,
              )}.${status ? ` ${status}.` : ''}`}
              accessibilityRole="button"
              key={model.id}
              onPress={() => onOpenModel(model.id)}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              testID={`video-row-${model.id}`}
            >
              <View style={styles.rowMain}>
                <Text style={styles.rowName}>{model.displayName}</Text>
                <View style={styles.rowMeta}>
                  <Text style={styles.muted}>{provider?.name ?? model.providerId}</Text>
                  <CountryBadge country={provider?.country} />
                </View>
                <Text style={styles.muted}>{resolutions}</Text>
                {status ? <Text style={styles.status}>{status}</Text> : null}
              </View>
              <View style={styles.rowPrices}>
                <Text style={styles.price}>
                  {withSound !== undefined ? formatVideoPrice(withSound) : '—'}
                </Text>
                <Text style={styles.priceUnit}>a second, 720p sound</Text>
                <Text style={styles.priceFrom}>
                  silent {silent !== undefined ? formatVideoPrice(silent) : '—'}
                </Text>
                <Text style={styles.priceFrom}>from {formatVideoPrice(fromPerSecond(model))}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- detail

export function VideoModelDetail({
  catalog,
  model,
  onBack,
}: {
  catalog: VideoCatalog;
  model: VideoModel;
  onBack: () => void;
}) {
  const { styles, theme } = useStyles();
  const [linkError, setLinkError] = useState(false);
  const provider = providerOf(catalog, model);
  const status = statusLabel(model);
  const prices = useMemo(() => pricesForPage(model), [model]);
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
  const input = model.inputVideo;

  return (
    <View style={styles.card} testID="video-model-detail">
      <Pressable
        accessibilityLabel="Back to all video models"
        accessibilityRole="button"
        onPress={onBack}
        style={styles.backButton}
      >
        <Text style={styles.link}>‹ All video models</Text>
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
          {model.status === 'deprecated' && model.shutdownDate
            ? `, ${shutdownWords(model.shutdownDate)}`
            : ''}
        </Text>
      ) : null}
      {model.editOnly ? (
        <Text style={styles.muted}>Transforms an input video; it cannot start from a prompt alone.</Text>
      ) : null}
      <Text style={styles.muted}>{billingSentence(model, provider)}</Text>
      {/* Before the table: a vendor note can refer to "the price below". */}
      {model.note ? <Text style={styles.muted}>{model.note}</Text> : null}

      <Text accessibilityRole="header" style={styles.sectionTitle}>
        Price per second
      </Text>
      <Text style={styles.muted}>
        Each vendor&rsquo;s standard rate, and the cost of one {EXAMPLE_SECONDS}-second clip.
      </Text>
      <View testID="video-price-table">
        {prices.map((price) => (
          <View
            key={`${price.resolution}/${price.audio}`}
            style={styles.priceRow}
            testID={`video-price-${price.resolution}-${price.audio}`}
          >
            <View style={styles.priceRowHead}>
              <Text style={styles.priceRowLabel}>
                {resolutionWord(price.resolution)} · {soundWord(model, price)}
              </Text>
              <Text style={styles.price}>{formatVideoPrice(price.usdPerSecond)}/s</Text>
            </View>
            <Text style={styles.muted}>
              {EXAMPLE_SECONDS}-second clip: {formatVideoPrice(price.usdPerSecond * EXAMPLE_SECONDS)}
            </Text>
            {price.label ? <Text style={styles.muted}>{price.label}</Text> : null}
            {price.basis === 'vendor-stated' ? (
              <Text style={styles.muted}>The vendor&rsquo;s own per-second figure.</Text>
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

      {input ? (
        <Text style={styles.muted}>
          Input video:{' '}
          {input.usdPerSecond !== undefined
            ? input.usdPerSecond === 0
              ? 'free'
              : `${formatVideoPrice(input.usdPerSecond)} a second`
            : input.atOutputRate
              ? 'each input second costs the same as an output second'
              : Object.entries(input.byResolution ?? {})
                  .map(
                    ([res, usd]) =>
                      `${resolutionWord(res as VideoResolution)} ${formatVideoPrice(usd ?? 0)} a second`,
                  )
                  .join(', ')}
          .{input.note ? ` ${input.note}` : ''}
        </Text>
      ) : null}
      {model.inputImageUsd !== undefined ? (
        <Text style={styles.muted}>
          Input images: {model.inputImageUsd === 0 ? 'free' : `${formatVideoPrice(model.inputImageUsd)} each`}
        </Text>
      ) : null}
      {model.maxSeconds !== undefined ? (
        <Text style={styles.muted}>The longest clip one request returns is {model.maxSeconds} seconds.</Text>
      ) : null}
      {model.batchFactor ? (
        <Text style={styles.muted}>
          Batch requests cost {Math.round(model.batchFactor * 100)}% of these prices.
        </Text>
      ) : null}
      {model.intro ? (
        <Text style={styles.muted} testID="video-intro">
          Introductory offer until {formatCheckDate(model.intro.until)}: {percentOff(model.intro.factor)}% off
          the standard prices shown, which apply again afterwards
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
          Checked on the vendor&rsquo;s page {formatCheckDate(model.provenance.lastVerified)}
          {model.provenance.lastChanged
            ? `; prices last moved ${formatCheckDate(model.provenance.lastChanged)}`
            : ''}
          .
        </Text>
        <Pressable
          accessibilityHint="Opens the vendor's pricing page in a browser"
          accessibilityLabel={`Source: ${sourceHost(model.provenance.verifiedUrl)}, the vendor's pricing page`}
          accessibilityRole="link"
          onPress={() => void openSource()}
          testID="video-source-link"
        >
          <Text style={styles.link}>Source: {sourceHost(model.provenance.verifiedUrl)} ›</Text>
        </Pressable>
        {model.provenance.needsReview ? (
          <Text style={styles.status}>
            We are double-checking this price: {model.provenance.reviewNote} Check the vendor&rsquo;s own page
            before relying on it.
          </Text>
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

export function VideoEstimator({ catalog }: { catalog: VideoCatalog }) {
  const { styles } = useStyles();
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const choices = useMemo(() => estimatorChoices(catalog), [catalog]);
  const [selected, setSelected] = useState<string[]>(() => defaultEstimatorIds(catalog));
  const [clips, setClips] = useState(DEFAULT_VIDEO_ESTIMATE.clipsPerMonth);
  const [seconds, setSeconds] = useState(DEFAULT_VIDEO_ESTIMATE.secondsPerClip);
  const [inputSeconds, setInputSeconds] = useState(DEFAULT_VIDEO_ESTIMATE.inputSecondsPerClip);
  const [resolution, setResolution] = useState<EstimatorResolution>(DEFAULT_VIDEO_ESTIMATE.resolution);
  const [sound, setSound] = useState<EstimatorSound>(DEFAULT_VIDEO_ESTIMATE.sound);

  const rows = useMemo(() => {
    const models = selected
      .map((id) => choices.find((m) => m.id === id))
      .filter((m): m is VideoModel => m !== undefined);
    return estimateVideo(models, {
      clipsPerMonth: wholeNumber(clips, CLIPS_PER_MONTH_MAX),
      secondsPerClip: wholeNumber(seconds, SECONDS_MAX),
      resolution,
      sound,
      inputSecondsPerClip: wholeNumber(inputSeconds, SECONDS_MAX),
    });
  }, [choices, clips, inputSeconds, resolution, seconds, selected, sound]);

  const costs = rows.filter((row) => row.offered).map((row) => row.perMonth);
  const cheapest = Math.min(...costs);
  const dearest = Math.max(0, ...costs);
  const work = `${formatCount(wholeNumber(clips, CLIPS_PER_MONTH_MAX))} clips a month · ${formatCount(wholeNumber(seconds, SECONDS_MAX))} seconds · ${resolution} · ${SOUND_WORDS[sound]}`;

  return (
    <View style={styles.stack} testID="video-estimator">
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
              accessibilityHint="How many clips you generate each month"
              label="Clips a month"
              max={CLIPS_PER_MONTH_MAX}
              onChange={setClips}
              step={10}
              suffix="clips"
              value={clips}
            />
            <NumericField
              accessibilityHint="How long each generated clip is"
              label="Seconds per clip"
              max={SECONDS_MAX}
              min={1}
              onChange={setSeconds}
              step={1}
              suffix="sec"
              value={seconds}
            />
            <Text style={styles.fieldLabel}>Resolution</Text>
            <View style={styles.chips}>
              {ESTIMATOR_RESOLUTIONS.map((r) => (
                <Chip
                  key={r}
                  label={r}
                  onPress={() => setResolution(r)}
                  selected={resolution === r}
                  testID={`resolution-${r}`}
                />
              ))}
            </View>
            <Text style={styles.fieldLabel}>Sound</Text>
            <View style={styles.chips}>
              {ESTIMATOR_SOUND.map((s) => (
                <Chip
                  key={s}
                  label={SOUND_WORDS[s]}
                  onPress={() => setSound(s)}
                  selected={sound === s}
                  testID={`sound-${s}`}
                />
              ))}
            </View>
            <NumericField
              accessibilityHint="Seconds of video you send in with each clip to edit or extend"
              label="Input video per clip"
              max={SECONDS_MAX}
              onChange={setInputSeconds}
              step={1}
              suffix="sec"
              value={inputSeconds}
            />
          </View>
        )}
      </Card>
      <Card>
        <LiveView
          announce={rows
            .filter((row) => row.offered)
            .map((row) => `${row.model.displayName}, ${formatVideoPrice(row.perMonth)} per month`)
            .join('. ')}
          quiet
          style={styles.results}
          testID="video-estimate-results"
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
                  {row.offered ? `${formatVideoPrice(row.perMonth)} a month` : '—'}
                </Text>
              </View>
              {row.offered ? (
                <CostBar best={row.perMonth === cheapest} length={dearest > 0 ? row.perMonth / dearest : 0} />
              ) : null}
              {row.offered ? (
                <Text style={styles.muted}>
                  {formatVideoPrice(row.perSecond)} a second · {formatVideoPrice(row.perClip)} a clip ·{' '}
                  {formatVideoPrice(row.perYear)} a year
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
              Models ({selected.length} of {VIDEO_ESTIMATOR_SLOTS})
            </Text>
            <View style={styles.chips}>
              {choices.map((m) => {
                const on = selected.includes(m.id);
                return (
                  <Chip
                    disabled={!on && selected.length >= VIDEO_ESTIMATOR_SLOTS}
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
          A resolution or sound setting a vendor lists no price for is shown as such, never guessed. Input
          video is footage you send in to edit or extend.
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
    rowPrices: { alignItems: 'flex-end', flexShrink: 0, gap: 2, maxWidth: '45%' },
    price: {
      color: theme.text,
      fontSize: 16,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      lineHeight: 22,
    },
    priceUnit: { color: theme.mutedText, fontSize: 12, lineHeight: 16, textAlign: 'right' },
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
