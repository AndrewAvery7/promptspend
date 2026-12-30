import { describe, expect, it } from 'vitest';
import { parseUsage, readNumber, UsageError } from './parse';

const zero = { cacheRead: 0, cacheWrite: 0, cacheWriteLong: 0, batch: false };

describe('reading a usage file', () => {
  it('reads the Claude Console export, which counts cached tokens beside the input', () => {
    const parsed = parseUsage(
      [
        'usage_date_utc,model_version,api_key,workspace,usage_type,context_window,usage_input_tokens_no_cache,usage_input_tokens_cache_write_5m,usage_input_tokens_cache_write_1h,usage_input_tokens_cache_read,usage_output_tokens,web_search_count',
        '2026-12-01,claude-sonnet-5-6,key,Default,standard,≤ 200k,1000,200,30,5000,400,0',
        '2026-12-10,claude-sonnet-5-6,key,Default,standard,≤ 200k,500,0,0,1000,100,0',
        '2026-12-10,claude-sonnet-5-6,key,Default,batch,≤ 200k,70,0,0,0,7,0',
      ].join('\n'),
    );
    expect(parsed).toEqual({
      source: 'Claude',
      days: 10,
      billed: null,
      skipped: 0,
      lines: [
        {
          model: 'claude-sonnet-5-6',
          input: 1500,
          output: 500,
          cacheRead: 6000,
          cacheWrite: 200,
          cacheWriteLong: 30,
          batch: false,
        },
        { ...zero, model: 'claude-sonnet-5-6', input: 70, output: 7, batch: true },
      ],
    });
  });

  it('reads the same export with semicolons, as a spreadsheet saves it', () => {
    const parsed = parseUsage(
      'usage_date_utc;model_version;usage_input_tokens_no_cache;usage_input_tokens_cache_read;usage_output_tokens\r\n2026-12-01;claude-haiku-5-5;10;20;30\r\n',
    );
    expect(parsed.lines).toEqual([
      { ...zero, model: 'claude-haiku-5-5', input: 10, output: 30, cacheRead: 20 },
    ]);
    expect(parsed.days).toBe(1);
  });

  it('takes the cached tokens out of OpenAI’s input, and bills batch and flex rows as batch', () => {
    const parsed = parseUsage(
      [
        'start_time,end_time,start_time_iso,project_id,num_model_requests,model,batch,service_tier,input_tokens,output_tokens,input_cached_tokens',
        '1796083200,1796169600,2026-12-01T00:00:00Z,"proj, one",12,gpt-6.2-sol,false,default,10000,900,4000',
        '1796169600,1796256000,2026-12-02T00:00:00Z,"proj, one",3,gpt-6.2-sol,true,default,500,50,0',
        '1796169600,1796256000,2026-12-02T00:00:00Z,"proj, one",3,gpt-6.2-sol,false,flex,500,50,0',
        '1796256000,1796342400,2026-12-03T00:00:00Z,"proj, one",0,,,,0,0,0',
      ].join('\n'),
    );
    expect(parsed.source).toBe('OpenAI');
    expect(parsed.days).toBe(2);
    expect(parsed.skipped).toBe(1);
    expect(parsed.lines).toEqual([
      { ...zero, model: 'gpt-6.2-sol', input: 6000, output: 900, cacheRead: 4000 },
      { ...zero, model: 'gpt-6.2-sol', input: 1000, output: 100, batch: true },
    ]);
  });

  it('reads ccusage, with the cost it worked out', () => {
    const day = (date: string, cost: number) => ({
      date,
      inputTokens: 1,
      modelBreakdowns: [
        {
          modelName: 'claude-opus-5-6',
          inputTokens: 100,
          outputTokens: 200,
          cacheCreationTokens: 300,
          cacheReadTokens: 400,
          cost,
        },
      ],
    });
    const parsed = parseUsage(JSON.stringify({ daily: [day('2026-12-01', 1.5), day('2026-12-04', 2)] }));
    expect(parsed).toMatchObject({ source: 'ccusage', days: 4, billed: 3.5 });
    expect(parsed.lines).toEqual([
      { ...zero, model: 'claude-opus-5-6', input: 200, output: 400, cacheRead: 800, cacheWrite: 600 },
    ]);
  });

  it('reads totals typed by hand', () => {
    const parsed = parseUsage(
      'Model, Input, Cached, Output, Cost (USD)\nGemini 3.8 Flash, 12M, 2M, "1,500,000", $9.10',
    );
    expect(parsed.lines).toEqual([
      { ...zero, model: 'Gemini 3.8 Flash', input: 10_000_000, output: 1_500_000, cacheRead: 2_000_000 },
    ]);
    expect(parsed).toMatchObject({ source: 'table', days: null, billed: 9.1 });
  });

  it.each([
    ['', 'Paste your usage'],
    ['hello there', 'No model column'],
    ['model,cost\ngpt-6-luna,3', 'No token columns'],
    ['model,input,output\ngpt-6-luna,0,0', 'No rows'],
    ['{"daily": [', 'cut off'],
    ['{"totals": {}}', 'ccusage daily --json'],
  ])('says what is wrong with %j', (text, reason) => {
    expect(() => parseUsage(text)).toThrow(UsageError);
    expect(() => parseUsage(text)).toThrow(reason);
  });

  it('reads numbers as people type them, and nothing else as a number', () => {
    expect([readNumber('1,234'), readNumber('1.2M'), readNumber('3k'), readNumber('$4.50')]).toEqual([
      1234, 1_200_000, 3000, 4.5,
    ]);
    for (const text of ['', 'none', '1.2.3', '-5']) expect(readNumber(text)).toBeNaN();
  });
});
