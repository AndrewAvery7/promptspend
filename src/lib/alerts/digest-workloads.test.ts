import { describe, expect, it } from 'vitest';
import { WORKLOAD_PROFILES } from '@/lib/seo/workloads';
import { DIGEST_WORKLOADS } from '../../../worker/src/workloads';

describe('the workloads in the weekly email', () => {
  it('are the three the site uses, so the two never quote different bills', () => {
    expect(DIGEST_WORKLOADS).toEqual(
      WORKLOAD_PROFILES.map(({ label, workload, scale }) => ({
        label,
        workload,
        conversationsPerDay: scale.conversationsPerDay,
      })),
    );
  });
});
