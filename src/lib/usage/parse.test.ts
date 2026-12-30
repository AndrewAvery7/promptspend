import { describe, expect, it } from 'vitest';
import { OPENAI_ACTIVITY } from './openai-activity.fixture';
import { readNumber } from './number';
import { parseUsage, UsageError } from './parse';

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
      unread: [],
      gaps: [],
      notes: [],
      sure: 'exact',
      tiers: [],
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
    ['PK\u0003\u0004\u0014\0', 'looks like an Excel file'],
    ['m\0o\0d\0e\0l\0', 'CSV UTF-8'],
    ['model,input,output\ngpt-6-luna,-5,1', 'No row could be read'],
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

  /** The input column of one row beside a plain one, or what the parser said about it. */
  const input = (cell: string, delimiter = ',', more = ''): number | string => {
    const row = ['m', `"${cell}"`, '1'].join(delimiter);
    const parsed = parseUsage(
      `model,input,output\n${row}${more}\nother,7,7`.replaceAll(/,(?=input|output|7)/g, delimiter),
    );
    return parsed.lines.find(({ model }) => model === 'm')?.input ?? parsed.unread[0]!.why;
  };

  it.each([
    ['2.4E+08', ',', 240_000_000],
    ['1.234E+06', ',', 1_234_000],
    ['5E+09', ',', 5_000_000_000],
    ['2,4E+08', ';', 240_000_000],
    ['1,234,567', ',', 1_234_567],
    ['12,34,567', ',', 1_234_567],
    ['1.234.567', ';', 1_234_567],
    ['1.234', ';', 1_234],
    ['1 234 567', ',', 1_234_567],
    ["1'234'567", ',', 1_234_567],
    ['1.1M', ',', 1_100_000],
    ['1,5M', ';', 1_500_000],
    ['12.0', ',', 12],
    ['-', ',', 0],
    ['', ',', 0],
  ])('reads a token count written %j between %j', (cell, delimiter, value) => {
    expect(input(cell, delimiter)).toBe(value);
  });

  it.each([
    // One thousand or one and a bit: nothing in this file says.
    ['1.234', ','],
    ['12.5', ','],
    ['-5000000', ','],
    ['(5000)', ','],
    ['about 5', ','],
    ['1,23,4', ','],
    ['#######', ','],
  ])('leaves out a row whose count is written %j, and says so', (cell, delimiter) => {
    const why = input(cell, delimiter);
    expect(why).toMatch(/“/);
    const parsed = parseUsage(`model,input,output\nm,"${cell}",1\nother,7,7`);
    expect(parsed.unread).toEqual([{ where: 'row 2', why }]);
    expect(parsed.lines.map(({ model }) => model)).toEqual(['other']);
  });

  it('lets the rest of the file settle a separator that could mean two things', () => {
    const read = (text: string) => {
      const { lines, unread } = parseUsage(text);
      return [lines.map((line) => line.input), unread.length];
    };
    // 1.000.000 shows that this file writes thousands with a full stop.
    expect(read('model\tinput\toutput\na\t1.234\t0\nb\t1.000.000\t0')).toEqual([[1_000_000, 1_234], 0]);
    // 0.5 in the cost column shows that it does not.
    expect(read('model,input,output,cost\na,1.234,0,0.5\nb,5,0,0.5')).toEqual([[5], 1]);
    // Both ways in one file: nothing ambiguous is read.
    expect(read('model\tinput\toutput\na\t1.234\t0\nb\t1.000.000\t0\nc\t1,000,000\t0')).toEqual([
      [1_000_000, 1_000_000],
      1,
    ]);
  });

  it('leaves out a row that commas inside a number have split', () => {
    const parsed = parseUsage('model,input,output\na,2,400,000,12\nb,1,1');
    expect(parsed.unread).toEqual([{ where: 'row 2', why: expect.stringContaining('commas') }]);
  });

  it('counts Anthropic’s cached tokens beside the input, and OpenAI’s inside it', () => {
    const row = 'x,3000000,2000000,40000000,1500000';
    expect(
      parseUsage(
        `model,input_tokens,cache_creation_input_tokens,cache_read_input_tokens,output_tokens\n${row}`,
      ).lines[0],
    ).toMatchObject({ input: 3e6, cacheWrite: 2e6, cacheRead: 40e6, output: 1.5e6 });
    expect(
      parseUsage('model,input_tokens,cached_input_tokens,output_tokens\nx,50,40,1').lines[0],
    ).toMatchObject({ input: 10, cacheRead: 40 });
    expect(parseUsage('model,input,cached,output\nx,10,40,1\ny,1,0,1').unread[0]!.why).toBe(
      'more cached tokens than input tokens',
    );
  });

  it('says when a file does not tell whether cached tokens are inside the input', () => {
    const parsed = parseUsage('model,input,cache_read,output\nx,50,40,1');
    expect(parsed).toMatchObject({ sure: 'at most', lines: [{ input: 50, cacheRead: 40 }] });
    expect(parsed.notes[0]).toContain('does not say');
    // More cached than input can only be beside it.
    expect(parseUsage('model,input,cache_read,output\nx,50,400,1')).toMatchObject({
      sure: 'exact',
      notes: [],
    });
  });

  it('leaves out a total row, and says so', () => {
    const parsed = parseUsage('model,input,output\na,5,5\nTotal,5,5');
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.notes).toEqual([expect.stringContaining('“Total” row')]);
  });

  it('says that it cannot read a date, and which columns it did not count', () => {
    const parsed = parseUsage('date,model,input,output,reasoning_tokens\n12/28/2026,a,5,5,3');
    expect(parsed.days).toBeNull();
    expect(parsed.notes.join(' ')).toMatch(/reasoning_tokens.*“12\/28\/2026”/);
    expect(parseUsage('model,input\na,5').gaps).toEqual([expect.stringContaining('no output column')]);
  });

  it('does not compare a cost column with holes in it', () => {
    const parsed = parseUsage('model,input,output,cost\na,5,5,1.50\nb,5,5,free');
    expect(parsed.billed).toBeNull();
    expect(parsed.notes.join()).toContain('no cost we can read');
  });

  it('reads OpenAI’s activity export: every tier, and no column twice', () => {
    const parsed = parseUsage(OPENAI_ACTIVITY);
    expect(parsed).toMatchObject({ source: 'OpenAI', days: 3, unread: [], notes: [], sure: 'exact' });
    expect(parsed.lines).toEqual([
      // 9M tokens in: 6M new, 2M cached, 1M written, a quarter of that for 12 hours.
      {
        model: 'gpt-6.2-sol',
        input: 6_000_000,
        output: 1_000_000,
        cacheRead: 2_000_000,
        cacheWrite: 750_000,
        cacheWriteLong: 250_000,
        batch: false,
      },
      { ...zero, model: 'gpt-6-luna-2026-09-01', input: 5_000_000, output: 2_000_000 },
      { ...zero, model: 'gpt-6.2-sol', input: 1_000_000, output: 200_000, batch: true },
    ]);
    expect(parsed.tiers.map(({ name, lines }) => [name, lines.length])).toEqual([
      ['default', 2],
      ['incentivized-tier', 1],
      ['batch', 1],
    ]);
  });

  it('says when OpenAI’s parts do not add up to its total, and still names a column it cannot price', () => {
    const rows = OPENAI_ACTIVITY.split('\n').slice(0, 2);
    const at = rows[0]!.split(',').indexOf('input_tokens');
    const audio = rows[0]!.split(',').indexOf('input_audio_tokens');
    const cells = rows[1]!.split(',');
    cells[at] = '9000001';
    cells[audio] = '40';
    const said = parseUsage([rows[0], cells.join(',')].join('\n')).notes.join(' ');
    expect(said).toContain('In one row the new, cached and written input do not add up to “input_tokens”');
    expect(said).toContain('Not counted: input_audio_tokens.');
  });

  it('leaves out a row with more 12-hour writes than writes', () => {
    const text =
      'model,input_uncached_tokens,output_tokens,input_cache_write_tokens,input_cache_write_12h_tokens\na,5,5,2,3\nb,5,5,3,2';
    expect(parseUsage(text)).toMatchObject({
      unread: [{ where: 'row 2', why: 'more 12-hour cache writes than cache writes' }],
      lines: [{ model: 'b', cacheWrite: 1, cacheWriteLong: 2 }],
    });
  });
});
