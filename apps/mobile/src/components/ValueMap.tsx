import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { effectivePricing, specialtyInfo, type Catalog, type Model } from '@promptspend/core';

import { AppText as Text } from '@/components/AppText';
import Icon from '@/components/Icon';
import { Card, useUiStyles } from '@/components/ui';
import { modelRateDisplay } from '@/lib/pricingDisplay';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

const HEIGHT = 252;

/** Three parts input to one part output, for a million tokens. */
function blendedPrice(model: Model, asOf: Date): number {
  const { input, output } = effectivePricing(model.pricing, asOf);
  return 0.75 * input + 0.25 * output;
}

/** Price across, a rough capability score up. Folded until asked for. */
export function ValueMap({
  asOf,
  catalog,
  onOpen,
  startOpen = false,
  selectedIds,
}: {
  asOf: Date;
  catalog: Catalog;
  onOpen: (model: Model) => void;
  /** Where it has a column to itself. */
  startOpen?: boolean;
  selectedIds: readonly string[];
}) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [open, setOpen] = useState(startOpen);
  const [width, setWidth] = useState(0);
  const points = useMemo(() => {
    // Specialized models are not compared with general-purpose ones.
    const scored = catalog.primaryModels.filter(
      (model) =>
        specialtyInfo(model) === undefined &&
        model.capabilityIndex !== undefined &&
        model.provenance.stale !== true &&
        blendedPrice(model, asOf) > 0,
    );
    const logs = scored.map((model) => Math.log10(blendedPrice(model, asOf)));
    const low = Math.min(...logs);
    const high = Math.max(...logs);
    return scored.map((model, index) => ({
      across: high === low ? 0.5 : (logs[index]! - low) / (high - low),
      model,
      up: (model.capabilityIndex ?? 0) / 100,
    }));
  }, [asOf, catalog]);
  if (points.length === 0) return null;

  return (
    <Card flush>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        style={({ pressed }) => [ui.row, pressed && ui.rowPressed]}
      >
        <Icon color={theme.accent} name="stats-chart-outline" size={22} />
        <View style={ui.flex}>
          <Text style={ui.rowTitle}>Value map</Text>
          <Text style={ui.note}>Price against a rough score for how capable each model is.</Text>
        </View>
        <Icon color={theme.mutedText} name={open ? 'chevron-up' : 'chevron-down'} size={18} />
      </Pressable>
      {open && (
        <View style={[ui.rowLine, styles.body]}>
          <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.chart}>
            <Text style={[ui.unit, styles.top]}>More capable</Text>
            {width > 0 &&
              points.map(({ across, model, up }) => {
                const selected = selectedIds.includes(model.id);
                return (
                  <Pressable
                    accessibilityHint="Opens this model's details"
                    accessibilityLabel={`${model.displayName}, score ${model.capabilityIndex} of 100, ${modelRateDisplay(model, asOf).accessibility}${selected ? ', in your comparison' : ''}`}
                    accessibilityRole="button"
                    key={model.id}
                    onPress={() => onOpen(model)}
                    style={[
                      styles.target,
                      { left: 2 + across * Math.max(0, width - 48), top: 14 + (1 - up) * (HEIGHT - 76) },
                    ]}
                  >
                    <View style={[styles.point, selected && styles.pointSelected]} />
                  </Pressable>
                );
              })}
            <Text style={[ui.unit, styles.bottom]}>Cheaper ← price → more expensive</Text>
          </View>
          <Text style={ui.note}>
            {points.length} models have a score. It is our own rough guide, not a test result. The models you
            compare are in color.
          </Text>
        </View>
      )}
    </Card>
  );
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    body: { gap: 10, padding: 16 },
    chart: { backgroundColor: theme.surfaceRaised, borderRadius: 12, height: HEIGHT, overflow: 'hidden' },
    top: { left: 10, position: 'absolute', top: 6 },
    bottom: { bottom: 6, left: 10, position: 'absolute' },
    target: {
      alignItems: 'center',
      height: 44,
      justifyContent: 'center',
      position: 'absolute',
      width: 44,
    },
    point: {
      backgroundColor: theme.mutedText,
      borderColor: theme.surfaceRaised,
      borderRadius: 8,
      borderWidth: 2,
      height: 14,
      width: 14,
    },
    pointSelected: { backgroundColor: theme.accent, height: 18, width: 18 },
  });
}
