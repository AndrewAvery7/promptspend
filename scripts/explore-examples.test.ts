import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sessionTokens } from '@/lib/engine/cost';
import { EXAMPLE_WORKLOADS } from '@/lib/example-workloads';

/**
 * The calculator on Claude Explore (`tools/explore-artifact/`) is one file that
 * cannot import anything, so its examples are a copy, written as single
 * requests. This is what keeps the copy equal to the list.
 */
const template = readFileSync(resolve(__dirname, '../tools/explore-artifact/template.html'), 'utf8');

describe('the Claude Explore calculator', () => {
  it.each(Object.entries(EXAMPLE_WORKLOADS))('has the site’s %s example', (id, example) => {
    const { label, workload, conversationsPerDay } = example;
    const { inputTokens } = sessionTokens(workload);
    const requests = conversationsPerDay * workload.turns;
    const numbers = `req:${requests}, tin:${inputTokens / workload.turns}, tout:${workload.outputTokens}, cache:0, batch:false`;
    expect(template).toContain(`{id:'${id}', label:'${label}', ${numbers}}`);
    // It opens on the first one, as the site does.
    if (id === 'chatbot') expect(template).toContain(`{preset:'${id}', model:null, ${numbers},`);
  });

  it('has no other examples', () => {
    expect(template.match(/^ {2}\{id:'/gm)).toHaveLength(Object.keys(EXAMPLE_WORKLOADS).length);
  });
});
