import { useMemo } from 'react';

import { AppText as Text } from '@/components/AppText';
import { Button, Card, useUiStyles } from '@/components/ui';
import { renderEmphasis, type ComparisonRow, type Workload } from '@promptspend/core';
import { buildInsights } from '@promptspend/core/engine/insights';

import { formatMoney, formatPercent, regional } from '@/lib/format';

const REGIONAL = {
  money: formatMoney,
  percent: formatPercent,
  times: (value: number) => regional(value.toFixed(1)),
};

/** The website's own sentences about this scenario, from the shared core. */
export function ScenarioInsights({
  onLearn,
  revenuePerUser,
  rows,
  workload,
}: {
  onLearn: () => void;
  revenuePerUser: number;
  rows: readonly ComparisonRow[];
  workload: Workload;
}) {
  const ui = useUiStyles();
  const insights = useMemo(
    () => buildInsights(rows, workload, revenuePerUser, REGIONAL),
    [revenuePerUser, rows, workload],
  );
  if (insights.length === 0) return null;
  return (
    <Card title="What drives this cost">
      {insights.map((insight) => (
        <Text key={insight.id} style={ui.body}>
          {renderEmphasis(insight.text).map((part, index) => (
            <Text
              key={index}
              style={
                part.emphasis === 'strong'
                  ? { fontWeight: '600' }
                  : part.emphasis === 'em'
                    ? { fontStyle: 'italic' }
                    : undefined
              }
            >
              {part.text}
            </Text>
          ))}
        </Text>
      ))}
      <Button kind="plain" label="Learn why these costs move" onPress={onLearn} />
    </Card>
  );
}
