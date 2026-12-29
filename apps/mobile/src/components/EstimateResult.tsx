import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  findNodeHandle,
  Pressable,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
  type HostInstance,
} from 'react-native';

import { AppText as Text } from '@/components/AppText';
import { CountryBadge } from '@/components/CountryBadge';
import { buildEstimateShareText, type CostBreakdown, type Model, type ScaledCost } from '@promptspend/core';

import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';
import { assertNumericDraftsValid } from '@/lib/numericDrafts';
import { trackEvent } from '@/lib/usageStats';
import { LiveView } from '@/components/Live';
import { formatMoney, formatPercent, formatCount } from '@/lib/format';
import { STACK_FROM_FONT_SCALE } from '@/theme/tokens';

interface EstimateResultProps {
  breakdown: CostBreakdown;
  model: Model;
  scaled: ScaledCost;
  country?: string | null;
  validateAction?: () => void;
}

export function EstimateResult({ breakdown, country, model, scaled, validateAction }: EstimateResultProps) {
  const { theme } = useMobileTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const stacked = useWindowDimensions().fontScale >= STACK_FROM_FONT_SCALE;
  const shareButtonRef = useRef<HostInstance>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const shareEstimate = async () => {
    if (isSharing) return;

    setIsSharing(true);
    try {
      assertNumericDraftsValid();
      validateAction?.();
      const anchor = findNodeHandle(shareButtonRef.current);
      await Share.share(
        {
          message: buildEstimateShareText({ breakdown, model, scaled }),
          title: 'PromptSpend estimate',
        },
        {
          dialogTitle: 'Share PromptSpend estimate',
          subject: `PromptSpend estimate for ${model.displayName}`,
          ...(anchor === null ? {} : { anchor }),
        },
      );
      trackEvent({ name: 'share', content: 'estimate', method: 'text' });
    } catch (error) {
      Alert.alert(
        'Sharing is unavailable',
        error instanceof Error ? error.message : 'The share menu could not open. Please try again.',
      );
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <View style={styles.resultCard}>
      <Text style={styles.eyebrow}>ESTIMATED AI COST</Text>
      <View
        accessible
        accessibilityLabel={`${formatMoney(scaled.perMonth)} per month, ${model.displayName}`}
        accessibilityRole="summary"
      >
        <Text style={styles.monthlyCost}>{formatMoney(scaled.perMonth)}</Text>
        <Text style={styles.monthlyLabel}>per month · {model.displayName}</Text>
      </View>

      <View style={styles.metrics}>
        <Metric
          stacked={stacked}
          label="Per conversation"
          value={formatMoney(breakdown.total)}
          styles={styles}
        />
        <Metric stacked={stacked} label="Per day" value={formatMoney(scaled.perDay)} styles={styles} />
        <Metric stacked={stacked} label="Per year" value={formatMoney(scaled.perYear)} styles={styles} />
        <Metric stacked={stacked} label="Per user" value={formatMoney(scaled.costPerUser)} styles={styles} />
        {scaled.margin !== null && (
          <Metric
            stacked={stacked}
            label="AI gross margin"
            value={formatPercent(scaled.margin, 1)}
            styles={styles}
          />
        )}
      </View>

      {[...breakdown.warnings, ...breakdown.notIncluded].map((warning) => (
        <LiveView accessibilityRole="alert" key={warning} style={styles.warningCard}>
          <Text style={styles.warningTitle}>
            {breakdown.notIncluded.includes(warning) ? 'Not included' : 'Scenario warning'}
          </Text>
          <Text style={styles.warningText}>{warning}</Text>
        </LiveView>
      ))}

      <Pressable
        accessibilityHint="Opens the system share menu with this estimate"
        accessibilityLabel={isSharing ? undefined : `Share estimate for ${model.displayName}`}
        accessibilityRole="button"
        accessibilityState={{ busy: isSharing, disabled: isSharing }}
        android_ripple={{ color: theme.accentSoft }}
        disabled={isSharing}
        onPress={() => void shareEstimate()}
        ref={shareButtonRef}
        style={({ pressed }) => [
          styles.shareButton,
          pressed && !isSharing && styles.pressed,
          isSharing && styles.disabled,
        ]}
      >
        <Text style={styles.shareButtonText}>{isSharing ? 'Opening share menu...' : 'Share estimate'}</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showDetails }}
        android_ripple={{ color: theme.accentSoft }}
        onPress={() => setShowDetails((current) => !current)}
        style={({ pressed }) => [styles.detailsButton, pressed && styles.pressed]}
      >
        <Text style={styles.detailsButtonText}>{showDetails ? 'Hide calculation' : 'Show calculation'}</Text>
      </Pressable>

      {showDetails && (
        <View style={styles.details}>
          <DetailRow label="Input" value={formatMoney(breakdown.inputCost)} styles={styles} />
          {breakdown.cacheWriteCost > 0 && (
            <DetailRow label="Cache write" value={formatMoney(breakdown.cacheWriteCost)} styles={styles} />
          )}
          <DetailRow label="Output" value={formatMoney(breakdown.outputCost)} styles={styles} />
          <DetailRow
            label="Monthly input"
            value={formatMoney(
              (breakdown.inputCost + breakdown.cacheWriteCost) *
                (scaled.perDay / Math.max(breakdown.total, Number.EPSILON)) *
                30,
            )}
            styles={styles}
          />
          <DetailRow
            label="Monthly output"
            value={formatMoney(
              breakdown.outputCost * (scaled.perDay / Math.max(breakdown.total, Number.EPSILON)) * 30,
            )}
            styles={styles}
          />
          <DetailRow label="Input tokens" value={formatCount(breakdown.inputTokens)} styles={styles} />
          <DetailRow
            label="Generated output tokens"
            value={formatCount(breakdown.outputTokens)}
            styles={styles}
          />
          {breakdown.billedOutputTokens !== breakdown.outputTokens && (
            <DetailRow
              label="Billed output tokens"
              value={formatCount(breakdown.billedOutputTokens)}
              styles={styles}
            />
          )}
          {breakdown.assumptions.length > 0 && (
            <View style={styles.assumptions}>
              <Text style={styles.assumptionsTitle}>Assumptions</Text>
              {breakdown.assumptions.map((assumption) => (
                <Text key={assumption} style={styles.assumptionText}>
                  · {assumption}
                </Text>
              ))}
            </View>
          )}
        </View>
      )}

      <CountryBadge country={country} />
    </View>
  );
}

function Metric({
  label,
  stacked,
  styles,
  value,
}: {
  label: string;
  stacked: boolean;
  styles: ReturnType<typeof createStyles>;
  value: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${value}`}
      style={[styles.metric, stacked && styles.metricStacked]}
    >
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function DetailRow({
  label,
  styles,
  value,
}: {
  label: string;
  styles: ReturnType<typeof createStyles>;
  value: string;
}) {
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    resultCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 16,
      borderWidth: 1,
      overflow: 'hidden',
      padding: 20,
    },
    eyebrow: {
      color: theme.accent,
      fontSize: 12,
      fontWeight: '800',
      letterSpacing: 1.2,
      lineHeight: 16,
    },
    monthlyCost: {
      color: theme.text,
      fontSize: 42,
      fontVariant: ['tabular-nums'],
      fontWeight: '800',
      letterSpacing: -1.5,
      lineHeight: 50,
      marginTop: 8,
    },
    monthlyLabel: {
      color: theme.mutedText,
      fontSize: 14,
      lineHeight: 20,
      marginTop: 2,
    },
    metrics: {
      borderTopColor: theme.border,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
      marginTop: 20,
      paddingTop: 16,
    },
    metric: {
      flexBasis: '29%',
      flexGrow: 1,
      gap: 3,
      minWidth: 0,
    },
    metricStacked: { flexBasis: '100%' },
    metricValue: {
      color: theme.text,
      fontSize: 15,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      lineHeight: 20,
    },
    metricLabel: {
      color: theme.mutedText,
      fontSize: 12,
      lineHeight: 16,
    },
    warningCard: {
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.warning,
      borderLeftWidth: 3,
      borderRadius: 8,
      gap: 4,
      marginTop: 16,
      padding: 12,
    },
    warningTitle: {
      color: theme.warning,
      fontSize: 13,
      fontWeight: '800',
      lineHeight: 18,
    },
    warningText: {
      color: theme.text,
      fontSize: 13,
      lineHeight: 19,
    },
    shareButton: {
      alignItems: 'center',
      backgroundColor: theme.accentSoft,
      borderColor: theme.accent,
      borderRadius: 10,
      borderWidth: 1,
      justifyContent: 'center',
      marginTop: 18,
      minHeight: 48,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    shareButtonText: {
      color: theme.accent,
      fontSize: 14,
      fontWeight: '800',
      lineHeight: 20,
    },
    detailsButton: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      justifyContent: 'center',
      marginLeft: -8,
      marginTop: 12,
      minHeight: 48,
      paddingHorizontal: 8,
    },
    detailsButtonText: {
      color: theme.accent,
      fontSize: 14,
      fontWeight: '700',
    },
    pressed: {
      opacity: 0.65,
    },
    disabled: {
      opacity: 0.5,
    },
    details: {
      borderTopColor: theme.border,
      borderTopWidth: StyleSheet.hairlineWidth,
      paddingTop: 8,
    },
    detailRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: 36,
    },
    detailLabel: {
      color: theme.mutedText,
      fontSize: 13,
    },
    detailValue: {
      color: theme.text,
      fontSize: 13,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
    },
    assumptions: {
      gap: 6,
      paddingTop: 12,
    },
    assumptionsTitle: {
      color: theme.text,
      fontSize: 13,
      fontWeight: '800',
    },
    assumptionText: {
      color: theme.mutedText,
      fontSize: 12,
      lineHeight: 18,
    },
  });
}
