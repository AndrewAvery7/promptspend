import { formatDay } from '@/lib/engine/format';
import { SEARCH_FEES, SEARCH_FEES_READ_ON } from '@/lib/pricing/tool-fees';
import { LIMITS } from '@/lib/url/scenario';
import type { useEstimator } from '@/state/useEstimator';
import { NumberBox } from './NumberBox';

/** Tools billed by the call, web search above all: a line no token price covers. */
export function ToolCallFields({
  estimator,
  per,
}: {
  estimator: ReturnType<typeof useEstimator>;
  per: string;
}) {
  const { scenario, updateNumber } = estimator;
  return (
    <>
      <div className="field">
        <div className="field__label">
          <label htmlFor="field-tool-calls">Paid tool calls per {per}</label>
          <NumberBox
            id="field-tool-calls"
            value={scenario.paidToolCalls}
            min={LIMITS.paidToolCalls[0]}
            max={LIMITS.paidToolCalls[1]}
            unit="calls"
            onChange={(value) => updateNumber('paidToolCalls', value)}
          />
        </div>
        <p className="field__note">Web searches, and any other tool billed by the call.</p>
      </div>
      {scenario.paidToolCalls > 0 && (
        <div className="field">
          <div className="field__label">
            <label htmlFor="field-tool-price">Price per 1,000 calls</label>
            <NumberBox
              id="field-tool-price"
              value={scenario.toolCallPrice}
              min={LIMITS.toolCallPrice[0]}
              max={LIMITS.toolCallPrice[1]}
              step={0.5}
              unit="US$"
              onChange={(value) => updateNumber('toolCallPrice', value)}
            />
          </div>
          <p className="field__note">
            Used for every model here. 1,000 web searches cost, as read on each vendor&rsquo;s page on{' '}
            {formatDay(SEARCH_FEES_READ_ON)}:
          </p>
          <ul className="fee-list">
            {SEARCH_FEES.map((fee) => (
              <li key={fee.vendor}>
                <a href={fee.url} target="_blank" rel="noopener">
                  {fee.vendor}
                </a>{' '}
                <b>${fee.perThousand}</b>. {fee.note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
