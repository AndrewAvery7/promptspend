import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  hasChartableMove,
  modelHistory,
  RATE_LABEL,
  type PriceHistory,
  type RateChange,
  type StepPoint,
} from '@promptspend/core/pricing/history';

import { AppText as Text } from '@/components/AppText';
import { LiveText } from '@/components/Live';
import { loadPriceHistory } from '@/data/priceHistory';
import { formatCount, formatDate, formatNumber, formatRate } from '@/lib/format';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

const CHART_HEIGHT = 88;
const LINE = 3;
const RECENT_CHANGES = 3;

/** What this model's published rates have done since PromptSpend began recording them. */
export function PriceHistoryBlock({ modelId }: { modelId: string }) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [history, setHistory] = useState<PriceHistory | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    void loadPriceHistory().then(
      (value) => live && setHistory(value),
      () => live && setHistory('failed'),
    );
    return () => {
      live = false;
    };
  }, []);

  const view = useMemo(
    () => (history && history !== 'failed' ? modelHistory(history, modelId) : null),
    [history, modelId],
  );

  return (
    <View style={styles.block}>
      <Text accessibilityRole="header" style={styles.title}>
        Price history
      </Text>
      {history === null && <Text style={styles.body}>Loading the price history…</Text>}
      {history === 'failed' && (
        <LiveText style={styles.body}>
          The price history could not load. Check your connection, then open these details again.
        </LiveText>
      )}
      {view && !view.listedOn && <Text style={styles.body}>No history is recorded for this model yet.</Text>}
      {view?.listedOn && view.changes.length === 0 && (
        <Text style={styles.body}>
          No change recorded since {day(view.listedOn)}, when PromptSpend first listed it.
        </Text>
      )}
      {view?.listedOn && history && history !== 'failed' && hasChartableMove(view) && (
        <>
          <StepChart
            from={view.listedOn}
            label="Input"
            points={view.series.input}
            styles={styles}
            to={view.delistedOn ?? history.lastDate}
          />
          <StepChart
            from={view.listedOn}
            label="Output"
            points={view.series.output}
            styles={styles}
            to={view.delistedOn ?? history.lastDate}
          />
          <Text style={styles.note}>
            Per million tokens, standard rate, {day(view.listedOn)} to{' '}
            {day(view.delistedOn ?? history.lastDate)}. Each chart starts at zero.
          </Text>
        </>
      )}
      {view && view.changes.length > 0 && (
        <>
          <Text style={styles.subtitle}>
            {view.changes.length > RECENT_CHANGES
              ? `Last ${RECENT_CHANGES} of ${view.changes.length} changes`
              : 'Changes'}
          </Text>
          {view.changes
            .slice(-RECENT_CHANGES)
            .reverse()
            .map((change) => (
              <Text key={`${change.date}-${change.field}`} style={styles.body}>
                {describeChange(change)}
              </Text>
            ))}
        </>
      )}
    </View>
  );
}

/** One rate as a staircase: it holds its value until the next change. */
function StepChart({
  from,
  label,
  points,
  styles,
  to,
}: {
  from: string;
  label: string;
  points: readonly StepPoint[];
  styles: ReturnType<typeof createStyles>;
  to: string;
}) {
  const steps = chartSteps(points, from, to);
  const last = steps[steps.length - 1];
  if (!last) return null;
  return (
    <View
      accessible
      accessibilityLabel={`${label} price. ${points
        .map(({ date, value }) => `${formatRate(value)} from ${day(date)}`)
        .join(', ')}.`}
      accessibilityRole="image"
      style={styles.chartRow}
    >
      <View style={styles.chartHead}>
        <Text style={styles.chartLabel}>{label}</Text>
        <Text style={styles.chartValue}>{formatRate(last.value)}</Text>
      </View>
      <View style={styles.chart}>
        {steps.map((step, index) => {
          const previous = steps[index - 1];
          return (
            <View key={step.left} style={StyleSheet.absoluteFill}>
              <View
                style={[
                  styles.line,
                  {
                    bottom: step.height * (CHART_HEIGHT - LINE),
                    height: LINE,
                    left: `${step.left * 100}%`,
                    width: `${step.width * 100}%`,
                  },
                ]}
              />
              {previous && (
                <View
                  style={[
                    styles.line,
                    {
                      bottom: Math.min(previous.height, step.height) * (CHART_HEIGHT - LINE),
                      height: Math.abs(previous.height - step.height) * (CHART_HEIGHT - LINE) + LINE,
                      left: `${step.left * 100}%`,
                      width: LINE,
                    },
                  ]}
                />
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

export interface ChartStep {
  /** All between 0 and 1: distance from the left edge, length, and height above zero. */
  left: number;
  width: number;
  height: number;
  value: number;
}

export function chartSteps(points: readonly StepPoint[], from: string, to: string): ChartStep[] {
  const time = (date: string) => Date.parse(`${date}T00:00:00Z`);
  // The day of the last change still needs some width to be seen.
  const span = Math.max(1, time(to) - time(from)) * 1.04;
  const top = Math.max(...points.map(({ value }) => value), 0);
  if (top <= 0) return [];
  // A day with two changes ends on the second.
  const daily = points.filter((point, index) => points[index + 1]?.date !== point.date);
  return daily.map((point, index) => {
    const next = daily[index + 1];
    const left = (time(point.date) - time(from)) / span;
    return {
      left,
      width: (next ? (time(next.date) - time(from)) / span : 1) - left,
      height: point.value / top,
      value: point.value,
    };
  });
}

export function describeChange(change: RateChange): string {
  const rate = RATE_LABEL[change.field] ?? change.field;
  const moved = `${day(change.date)}: ${rate} went from ${figure(change.from, change.unit)} to ${figure(change.to, change.unit)}`;
  return change.kind === 'correction' ? `${moved}. PromptSpend corrected its record.` : `${moved}.`;
}

function figure(raw: string, unit: string): string {
  if (raw === '') return 'not recorded';
  if (unit === 'date') return day(raw);
  const value = Number(raw);
  if (unit === 'multiplier') return `×${formatNumber(value)}`;
  if (unit === 'tokens') return `${formatCount(value)} tokens`;
  return formatRate(value);
}

function day(date: string): string {
  const [year, month, dayOfMonth] = date.split('-').map(Number);
  return year && month && dayOfMonth ? formatDate(new Date(year, month - 1, dayOfMonth)) : date;
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    block: { borderColor: theme.border, borderTopWidth: 1, gap: 10, paddingTop: 16 },
    title: { color: theme.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
    subtitle: { color: theme.text, fontSize: 14, fontWeight: '700', lineHeight: 20 },
    body: { color: theme.mutedText, fontSize: 14, lineHeight: 20 },
    note: { color: theme.mutedText, fontSize: 12, lineHeight: 17 },
    chartRow: { gap: 6 },
    chartHead: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
    chartLabel: { color: theme.text, fontSize: 13, fontWeight: '600', lineHeight: 18 },
    chartValue: { color: theme.text, fontSize: 13, fontVariant: ['tabular-nums'], lineHeight: 18 },
    chart: { borderBottomColor: theme.border, borderBottomWidth: 1, height: CHART_HEIGHT },
    line: { backgroundColor: theme.accent, position: 'absolute' },
  });
}
