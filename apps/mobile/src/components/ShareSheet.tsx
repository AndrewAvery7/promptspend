import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  PixelRatio,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  View,
  type HostInstance,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';

import type { Catalog, ComparisonRow } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import { CostBar, SplitBar } from '@/components/CostBars';
import { BRAND_COLORS, Logo } from '@/components/Logo';
import { buildScenarioUrl, csvForRows } from '@/components/ScenarioActions';
import { Sheet } from '@/components/Sheet';
import { Button, useUiStyles } from '@/components/ui';
import { buildCostReceiptData, costReceiptAccessibilityLabel, type CostReceiptData } from '@/lib/costReceipt';
import { cleanOldCsvExports } from '@/lib/csvExports';
import { assertNumericDraftsValid } from '@/lib/numericDrafts';
import { workloadForModel, type PromptFieldKey } from '@/lib/promptInput';
import { trackEvent, type ShareContent, type ShareMethod } from '@/lib/usageStats';
import { useLaunchState } from '@/state/useLaunchState';

interface ShareSheetProps {
  asOf: Date;
  catalog: Catalog;
  /** The compared models, so a card about one model can name the cheapest of them. */
  compared: readonly ComparisonRow[];
  onClose: () => void;
  /** Says the figures are not final yet, by throwing. */
  validateAction?: () => void;
  visible: boolean;
}

/** Everything that leaves the phone from an estimate or a comparison. */
export function ShareSheet({ rows, ...props }: ShareSheetProps & { rows: readonly ComparisonRow[] }) {
  return props.visible && rows.length > 0 ? <OpenShare {...props} rows={rows} /> : null;
}

function OpenShare({
  asOf,
  catalog,
  compared,
  onClose,
  rows,
  validateAction,
}: ShareSheetProps & { rows: readonly ComparisonRow[] }) {
  const ui = useUiStyles();
  const launch = useLaunchState();
  const cardRef = useRef<HostInstance>(null);
  const [busy, setBusy] = useState<'csv' | 'picture' | null>(null);
  const first = rows[0]!;
  const single = rows.length === 1;
  const facts = useMemo(() => {
    const pastedFields = (Object.keys(launch.promptInputs) as PromptFieldKey[]).filter(
      (field) => launch.promptInputs[field].mode === 'text',
    );
    return {
      assumptions: launch.assumptions,
      batchEnabled: launch.batchEnabled,
      cacheShare: launch.cacheEnabled ? launch.cacheSharePercent / 100 : 0,
      catalog,
      cheapest: compared[0] && { of: compared.length, row: compared[0] },
      conversationsPerDay: launch.workload.conversationsPerDay,
      modelIds: rows.map((row) => row.model.id),
      monthlyActiveUsers: launch.workload.monthlyActiveUsers,
      pastedFields,
      pastedTextCounted: pastedFields.every((field) => launch.promptInputs[field].openAiTokens !== undefined),
      pricingAsOf: asOf,
      reasoningMultiplier: launch.reasoningMultiplier,
      revenuePerUserPerMonth: launch.workload.revenuePerUserPerMonth,
      rows,
      ...workloadForModel(first.model, launch.promptInputs, launch.workload),
    };
  }, [asOf, catalog, compared, first.model, launch, rows]);
  const card = useMemo(() => buildCostReceiptData(facts), [facts]);

  const check = () => {
    assertNumericDraftsValid();
    validateAction?.();
    launch.assertCurrentPricing();
  };
  const send = async (content: ShareContent, method: ShareMethod, share: () => Promise<unknown>) => {
    try {
      check();
      await share();
      trackEvent({ name: 'share', content, method });
    } catch (error) {
      Alert.alert(
        'Sharing is unavailable',
        error instanceof Error ? error.message : 'The share menu could not open. Please try again.',
      );
    } finally {
      setBusy(null);
    }
  };
  const inApp = async () => {
    if (Platform.OS === 'web') throw new Error('Files are shared from the installed iOS and Android apps.');
    if (!(await Sharing.isAvailableAsync())) throw new Error('The file share menu is unavailable.');
  };

  const sharePicture = () => {
    if (busy || !cardRef.current) return;
    setBusy('picture');
    void send('estimate_receipt', 'image', async () => {
      await inApp();
      const ratio = PixelRatio.get();
      const uri = await captureRef(cardRef, {
        fileName: `promptspend-cost-card-${Date.now()}`,
        format: 'png',
        height: 1350 / ratio,
        quality: 1,
        result: 'tmpfile',
        width: 1080 / ratio,
      });
      check();
      await Sharing.shareAsync(uri, {
        dialogTitle: 'Share cost card',
        mimeType: 'image/png',
        UTI: 'public.png',
      });
    });
  };
  const shareText = () =>
    void send(single ? 'estimate' : 'comparison', 'text', () =>
      Share.share({ message: card!.shareText, title: 'PromptSpend' }),
    );
  const shareLink = () =>
    void send('scenario', 'text', () =>
      Share.share({
        message: `Open this PromptSpend estimate:\r\n${buildScenarioUrl(facts)}`,
        title: 'PromptSpend estimate',
      }),
    );
  const shareCsv = () => {
    if (busy) return;
    setBusy('csv');
    void send('scenario', 'csv', async () => {
      await inApp();
      cleanOldCsvExports();
      const file = new File(Paths.cache, `promptspend-estimate-${Date.now()}.csv`);
      file.write(csvForRows(facts));
      await Sharing.shareAsync(file.uri, {
        dialogTitle: 'Save or share the spreadsheet',
        mimeType: 'text/csv',
        UTI: 'public.comma-separated-values-text',
      });
    });
  };

  if (!card) return null;
  return (
    <Sheet onClose={onClose} prices title={single ? 'Share this estimate' : 'Share this comparison'} visible>
      <ScrollView contentContainerStyle={styles.content}>
        <CostCard card={card} cardRef={cardRef} />
        <View style={styles.buttons}>
          <Button
            accessibilityState={{ busy: busy === 'picture', disabled: busy !== null }}
            disabled={busy !== null}
            icon="image-outline"
            kind="primary"
            label={busy === 'picture' ? 'Making the picture…' : 'Share cost card'}
            onPress={sharePicture}
          />
          <Button
            icon="text-outline"
            label={single ? 'Share as text' : `Share comparison of ${rows.length} models as text`}
            onPress={shareText}
          />
          <Button icon="link-outline" label="Share a link that opens it" onPress={shareLink} />
          <Button
            accessibilityState={{ busy: busy === 'csv', disabled: busy !== null }}
            disabled={busy !== null}
            icon="grid-outline"
            label={busy === 'csv' ? 'Making the spreadsheet…' : 'Export a spreadsheet (CSV)'}
            onPress={shareCsv}
          />
        </View>
        <Text style={ui.note}>
          Text you pasted is never shared. Only its counts, the models and your settings are.
        </Text>
      </ScrollView>
    </Sheet>
  );
}

const INK = { muted: '#5F6B78', savings: '#0B6B3A', track: '#DCE2EB' } as const;
const BARS = { accent: BRAND_COLORS.mark, savings: INK.savings, track: INK.track };

/** The picture: 4 by 5, brand colors whatever the phone's theme, nothing under 9 points. */
export function CostCard({
  card,
  cardRef,
}: {
  card: CostReceiptData;
  cardRef?: React.RefObject<HostInstance | null>;
}) {
  return (
    <View
      accessibilityLabel={costReceiptAccessibilityLabel(card)}
      accessibilityRole="image"
      accessible
      style={picture.frame}
    >
      <View collapsable={false} ref={cardRef} style={picture.card}>
        <View style={picture.top}>
          <Logo fixed markSize={30} textSize={16} />
          <Text allowFontScaling={false} style={picture.badge}>
            {card.freshnessLabel}
          </Text>
        </View>
        <Text allowFontScaling={false} numberOfLines={2} style={picture.title}>
          {card.title}
        </Text>
        <View>
          <Text allowFontScaling={false} numberOfLines={1} style={picture.cost}>
            {card.headline.replace(' a month', '')}
          </Text>
          <Text allowFontScaling={false} style={picture.body}>
            a month{card.single ? ` · ${card.rows[0]!.perConversation}` : ''}
          </Text>
        </View>
        {card.single ? (
          <View style={picture.rows}>
            <SplitBar
              inputColor={BRAND_COLORS.mark}
              outputColor={INK.savings}
              share={card.single.inputShare}
            />
            <View style={picture.line}>
              <Text allowFontScaling={false} style={[picture.strong, { color: BRAND_COLORS.mark }]}>
                Input {card.single.input}
              </Text>
              <Text allowFontScaling={false} style={[picture.strong, { color: INK.savings }]}>
                Output {card.single.output}
              </Text>
            </View>
            <Text allowFontScaling={false} style={picture.strong}>
              {card.single.year}
            </Text>
            {card.single.alternative && (
              <Text allowFontScaling={false} style={picture.body}>
                {card.single.alternative}
              </Text>
            )}
          </View>
        ) : (
          <View style={picture.rows}>
            {card.rows.map((row, index) => (
              <View key={`${row.modelName}-${index}`} style={picture.row}>
                <View style={picture.line}>
                  <Text allowFontScaling={false} numberOfLines={1} style={[picture.strong, picture.name]}>
                    {row.modelName}
                  </Text>
                  <Text allowFontScaling={false} style={picture.number}>
                    {row.monthly}
                  </Text>
                </View>
                <CostBar best={row.isLowest} colors={BARS} length={row.length} />
                <Text allowFontScaling={false} style={picture.small}>
                  {row.providerName}
                  {row.deltaLabel ? ` · ${row.deltaLabel}` : ' · Cheapest'}
                  {row.promotional ? ' · Intro price' : ''}
                </Text>
              </View>
            ))}
          </View>
        )}
        <View style={picture.foot}>
          <Text allowFontScaling={false} style={picture.small}>
            {card.assumptionLines.join(' · ')}
          </Text>
          <Text allowFontScaling={false} style={picture.url}>
            promptspend.com
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, padding: 20, paddingTop: 4 },
  buttons: { gap: 8 },
});

const picture = StyleSheet.create({
  frame: { alignItems: 'center' },
  card: {
    aspectRatio: 4 / 5,
    backgroundColor: '#FFFFFF',
    borderColor: INK.track,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
    maxWidth: 340,
    padding: 20,
    width: '100%',
  },
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  badge: { color: INK.savings, fontSize: 10, fontWeight: '600', lineHeight: 14 },
  title: { color: BRAND_COLORS.word, fontSize: 18, fontWeight: '700', lineHeight: 23 },
  cost: {
    color: BRAND_COLORS.word,
    fontSize: 38,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
    letterSpacing: -1,
    lineHeight: 46,
  },
  body: { color: INK.muted, fontSize: 13, lineHeight: 18 },
  rows: { gap: 9 },
  row: { gap: 3 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  name: { flex: 1 },
  strong: { color: BRAND_COLORS.word, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  number: {
    color: BRAND_COLORS.word,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
    lineHeight: 18,
  },
  small: { color: INK.muted, fontSize: 9.5, lineHeight: 13 },
  foot: { gap: 6, marginTop: 'auto' },
  url: { color: BRAND_COLORS.word, fontSize: 11, fontWeight: '700', lineHeight: 15 },
});
