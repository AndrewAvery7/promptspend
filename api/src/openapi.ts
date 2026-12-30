import { DATA_LICENSE } from '../../src/lib/license';
import { CHANGE_KINDS, type ChangeRow, type PriceRow } from './catalog';
import { ERROR_CODES, type ErrorCode } from './http';
import { API_PER_MINUTE, MCP_PER_MINUTE } from './limits';

interface Field {
  type: string | string[];
  description: string;
  format?: string;
  enum?: readonly string[];
}

/**
 * Every column of a `/v1/prices` row, in the order returned. The hub's field
 * table is built from this too, and `Record<keyof PriceRow>` makes a field
 * added to the row without a description a compile error.
 */
export const PRICE_FIELDS: Record<keyof PriceRow, Field> = {
  id: { type: 'string', description: 'Stable model id. Use it in /v1/models/{id}.' },
  provider: { type: 'string', description: 'Provider id, as listed by /v1/providers.' },
  displayName: { type: 'string', description: 'Name to show a person.' },
  input: { type: 'number', description: 'Input rate in force today, promotion included.' },
  output: { type: 'number', description: 'Output rate in force today, promotion included.' },
  cachedInput: { type: ['number', 'null'], description: 'Rate for input read from the prompt cache.' },
  cacheWrite: { type: ['number', 'null'], description: 'Rate for writing the prompt cache.' },
  cacheWrite1h: { type: ['number', 'null'], description: 'Cache write kept for one hour, where sold.' },
  cacheStoragePerMillionTokenHour: {
    type: ['number', 'null'],
    description: 'Separate charge for keeping a cache, per million tokens per hour.',
  },
  contextWindow: { type: 'integer', description: 'Total input and output context, in tokens.' },
  maxInput: { type: ['integer', 'null'], description: 'Separate input ceiling, when known.' },
  maxOutput: { type: ['integer', 'null'], description: 'Largest reply, in tokens, when known.' },
  limitsSource: {
    type: ['string', 'null'],
    format: 'uri',
    description: 'Vendor page the token limits came from.',
  },
  status: {
    type: 'string',
    enum: ['current', 'legacy', 'deprecated'],
    description: 'current, legacy or deprecated.',
  },
  lastVerified: {
    type: 'string',
    format: 'date',
    description: 'Day the price was last confirmed against its source.',
  },
  promotionalUntil: {
    type: ['string', 'null'],
    format: 'date',
    description: 'Last day of a promotional rate now in force.',
  },
  standardInput: { type: ['number', 'null'], description: 'Input rate after the promotion ends.' },
  standardOutput: { type: ['number', 'null'], description: 'Output rate after the promotion ends.' },
  specialty: {
    type: ['string', 'null'],
    description:
      'Specialized-model group (healthcare, legal, life-sciences, cybersecurity), or null for a general-purpose model.',
  },
  basedOn: {
    type: ['string', 'null'],
    description: 'General model a specialized configuration is based on.',
  },
  access: { type: ['string', 'null'], description: 'Who can use a specialized model.' },
  limitsEstimated: { type: 'boolean', description: 'True when the token limits are an estimate.' },
  source: {
    type: 'string',
    enum: ['vendor', 'litellm', 'openrouter'],
    description:
      "Where the price was read: vendor (the vendor's own page), litellm or openrouter (community catalogs).",
  },
  needsReview: {
    type: 'boolean',
    description: 'True while the price awaits a human check. Do not present it as settled.',
  },
  lastChanged: {
    type: ['string', 'null'],
    format: 'date',
    description: 'Day the published rate last moved. Null means no change is on record.',
  },
  hasLongContextRates: {
    type: 'boolean',
    description: 'True when a long request is billed at higher rates; /v1/models has them.',
  },
};

const CHANGE_FIELDS: Record<keyof ChangeRow, Field> = {
  date: { type: 'string', format: 'date', description: 'UTC day PromptSpend published the change.' },
  model: { type: 'string', description: 'Model id.' },
  displayName: { type: ['string', 'null'], description: 'Name at the time.' },
  provider: { type: ['string', 'null'], description: 'Provider id.' },
  change: {
    type: 'string',
    enum: CHANGE_KINDS,
    description:
      'price: the vendor moved a rate. correction: PromptSpend’s own record was wrong; the vendor did not reprice. listed and delisted: the model entered or left the catalog. coverage: a rate started or stopped being recorded.',
  },
  field: { type: 'string', description: 'Which rate, dotted for nested tiers, e.g. longContext.input.' },
  from: {
    type: ['number', 'string', 'null'],
    description: 'Value before. Null means not on record: not zero, not free.',
  },
  to: { type: ['number', 'string', 'null'], description: 'Value after. Null means not on record.' },
  unit: { type: ['string', 'null'], description: 'Unit of from and to.' },
  source: { type: ['string', 'null'], description: 'Where the value was read.' },
  sourceUrl: { type: ['string', 'null'], description: 'Vendor page it was read from, when there is one.' },
};

const warningsField = {
  type: 'array',
  items: { type: 'string' },
  description: 'Present only when part of the request was ignored, such as an unknown parameter.',
};

/**
 * The OpenAPI description, generated from the origin the request arrived on.
 *
 * Hard-coding the server URL would break the moment this Worker ran anywhere
 * else — a `workers.dev` preview, a staging hostname, `wrangler dev` on
 * localhost — and the failure is the worst kind: generated clients would
 * silently point at production.
 */
export function openApiDocument(origin: string): unknown {
  const model = {
    type: 'object',
    required: [
      'id',
      'providerId',
      'displayName',
      'status',
      'contextWindow',
      'pricing',
      'tokenizer',
      'capabilities',
      'provenance',
    ],
    properties: {
      id: { type: 'string', example: 'claude-opus-5' },
      providerId: { type: 'string', example: 'anthropic' },
      displayName: { type: 'string', example: 'Claude Opus 5' },
      status: { type: 'string', enum: ['current', 'legacy', 'deprecated'] },
      aliasOf: {
        type: 'string',
        description: 'Present when this id is a routing alias for another entry.',
      },
      contextWindow: { type: 'integer', example: 1_000_000, description: 'Total input and output context.' },
      maxInput: { type: 'integer', example: 872_000, description: 'Separate input ceiling, when known.' },
      maxOutput: { type: 'integer', example: 128_000 },
      limitsSource: { type: 'string', format: 'uri', description: 'Vendor documentation for token limits.' },
      limitsEstimated: {
        type: 'boolean',
        description: 'True when the token limits are an estimate because the vendor has not published them.',
      },
      limitsNote: {
        type: 'string',
        description: 'Where the token limits come from, when not the vendor page.',
      },
      specialty: {
        type: 'string',
        example: 'healthcare',
        description:
          "Present on a specialized model, one sold for one field (OpenAI's Specialized models): 'healthcare', 'legal', 'life-sciences' or 'cybersecurity'. A later group may add a value. Never suggest a specialized model as a swap for a general one, or the other way round.",
      },
      basedOn: {
        type: 'string',
        example: 'gpt-6-luna',
        description: 'The general model this specialized configuration is based on, when known.',
      },
      access: {
        type: 'string',
        description: 'Who can use this specialized model, in one line.',
      },
      releaseDate: { type: 'string', format: 'date' },
      capabilityIndex: {
        type: 'number',
        description: 'Rough 0–100 estimate. Absent means unscored; do not substitute a number.',
      },
      pricing: {
        type: 'object',
        required: ['input', 'output'],
        description: 'USD per 1,000,000 tokens.',
        properties: {
          input: { type: 'number', example: 5 },
          output: { type: 'number', example: 25 },
          cachedInput: { type: 'number' },
          cacheWrite: { type: 'number' },
          cacheWrite1h: {
            type: 'number',
            description: 'Cache write with a one-hour lifetime, where sold beside the default (cacheWrite).',
          },
          cacheStoragePerMillionTokenHour: {
            type: 'number',
            description: 'Separate cache-residency charge; not included in token-only estimates.',
          },
          scheduled: {
            type: 'object',
            description:
              'A price change the vendor has announced: the rates that change, and the first day they apply.',
            required: ['from'],
            properties: {
              from: { type: 'string', format: 'date' },
              input: { type: 'number' },
              output: { type: 'number' },
              cachedInput: { type: 'number' },
              cacheWrite: { type: 'number' },
            },
          },
          ratesApply: {
            type: 'string',
            description: 'When the rates here apply, for a vendor that bills by time of day.',
          },
          rateOptions: {
            type: 'array',
            description:
              'Other published ways to buy the same tokens, each a multiple of the standard rates. Estimates do not use them.',
            items: {
              type: 'object',
              required: ['label', 'when', 'multiplier', 'applies'],
              properties: {
                label: { type: 'string', example: 'Off-peak' },
                when: { type: 'string' },
                multiplier: { type: 'number', example: 0.5 },
                applies: { type: 'string', enum: ['all', 'cacheWrite'] },
              },
            },
          },
          batchDiscount: {
            type: 'number',
            description:
              'Multiplier, e.g. 0.5 for half price. When absent, no batch rate is on file; that is not a statement that the vendor offers none.',
          },
          batchCachedInputDiscount: {
            type: 'number',
            description:
              'Multiplier for cached input in batch, where it differs from batchDiscount. 1 means no further discount.',
          },
          noBatchDiscount: {
            type: 'boolean',
            description: "True only when the vendor's own page shows this model has no batch discount.",
          },
          noCachedInputPrice: {
            type: 'boolean',
            description:
              "True only when the vendor's own price table shows no cached-input price for this model. The price is not published; it is not free. Added 2026-12-29.",
          },
          intro: {
            type: 'object',
            required: ['input', 'output', 'until'],
            description: 'Promotional rates, valid through the named UTC date.',
            properties: {
              input: { type: 'number' },
              output: { type: 'number' },
              cachedInput: { type: 'number' },
              cacheWrite: { type: 'number' },
              cacheStoragePerMillionTokenHour: { type: 'number' },
              until: { type: 'string', format: 'date' },
            },
          },
          longContext: {
            type: 'object',
            required: ['thresholdTokens', 'input', 'output'],
            description:
              'Rates that replace the base ones once a single request exceeds thresholdTokens. The whole request is billed at these rates, not just the excess.',
            properties: {
              thresholdTokens: { type: 'integer' },
              thresholdInclusive: {
                type: 'boolean',
                description:
                  'True when a request of exactly thresholdTokens is already billed at these rates.',
              },
              input: { type: 'number' },
              output: { type: 'number' },
              cachedInput: { type: 'number' },
              cacheWrite: { type: 'number' },
            },
          },
        },
      },
      capabilities: {
        type: 'object',
        properties: { reasoning: { type: 'boolean' }, vision: { type: 'boolean' } },
      },
      tokenizer: {
        type: 'object',
        required: ['kind'],
        description: 'Either an exact tiktoken encoding or a characters-per-token estimate.',
        properties: {
          kind: { type: 'string', enum: ['tiktoken', 'approx'] },
          encoding: { type: 'string', description: 'With kind tiktoken: the encoding to use.' },
          charsPerToken: {
            type: 'number',
            description:
              'With kind approx: average characters per token. Where proseCharsPerToken and codeCharsPerToken are given, a middle figure for mixed text, for when the text itself is not read.',
          },
          proseCharsPerToken: {
            type: 'number',
            description: 'With kind approx, where it was measured: characters per token of plain English.',
          },
          codeCharsPerToken: {
            type: 'number',
            description:
              'With kind approx, where it was measured: characters per token of source code and JSON.',
          },
          cjkCharsPerToken: {
            type: 'number',
            description:
              'With kind approx: the same for Chinese characters and punctuation, and for Japanese when japaneseCharsPerToken is absent.',
          },
          japaneseCharsPerToken: {
            type: 'number',
            description:
              'With kind approx, where it was measured: the same for the Chinese-script and kana characters of a text that contains kana.',
          },
          note: { type: 'string', description: 'Where the estimate comes from.' },
        },
      },
      provenance: {
        type: 'object',
        required: ['source', 'lastVerified'],
        properties: {
          source: { type: 'string', enum: ['vendor', 'litellm', 'openrouter'] },
          lastVerified: {
            type: 'string',
            format: 'date',
            description:
              "With source 'vendor', the day the price was last read on the vendor's own page. With any other source, only the day that feed last listed it.",
          },
          lastChanged: { type: 'string', format: 'date' },
          verifiedUrl: { type: 'string', format: 'uri' },
          needsReview: { type: 'boolean' },
          reviewNote: { type: 'string' },
          reviewCodes: { type: 'array', items: { type: 'string' } },
          pendingChange: {
            type: 'object',
            description:
              'A new price one feed reports and no second source confirms yet. The row keeps the last confirmed price until one does.',
            required: ['input', 'output', 'reportedOn'],
            properties: {
              input: { type: 'number' },
              output: { type: 'number' },
              cachedInput: { type: 'number' },
              reportedOn: { type: 'string', format: 'date' },
            },
          },
          stale: { type: 'boolean' },
          statusBeforeStale: {
            type: 'string',
            enum: ['current', 'legacy', 'deprecated'],
            description: 'Original status retained while an upstream-missing row is demoted.',
          },
        },
      },
    },
  };

  const provider = {
    type: 'object',
    required: ['id', 'name', 'country', 'models'],
    properties: {
      id: { type: 'string', example: 'anthropic' },
      name: { type: 'string', example: 'Anthropic' },
      country: { type: 'string', example: 'US', description: 'ISO 3166 two-letter code.' },
      pricingUrl: { type: 'string', format: 'uri', description: "The provider's own price page." },
      models: { type: 'integer', description: 'How many models it has here, aliases included.' },
    },
  };

  const sharedHeaders = {
    ETag: {
      schema: { type: 'string' },
      description: 'Changes when the body does. Send it back as If-None-Match to get a 304.',
    },
    Link: { schema: { type: 'string' }, description: `The license, ${DATA_LICENSE.name}, as rel="license".` },
    'X-PromptSpend-Warning': {
      schema: { type: 'string' },
      description: 'Present when part of the request was ignored, such as an unknown parameter.',
    },
  };
  const freshnessHeaders = {
    ...sharedHeaders,
    'X-PromptSpend-Generated-At': {
      schema: { type: 'string', format: 'date-time' },
      description: 'When the underlying catalog was generated.',
    },
    'X-PromptSpend-Stale': {
      schema: { type: 'string', enum: ['true'] },
      description:
        'Present when a retained copy is served, the catalog exceeds the 48-hour ceiling, or the daily check is degraded.',
    },
  };

  const listParams = [
    {
      name: 'provider',
      in: 'query',
      schema: { type: 'string' },
      description: 'Restrict to one provider id, e.g. `anthropic`.',
    },
    {
      name: 'status',
      in: 'query',
      schema: { type: 'string', enum: ['current', 'legacy', 'deprecated'] },
    },
    {
      name: 'aliases',
      in: 'query',
      schema: { type: 'string', enum: ['include', 'exclude'], default: 'exclude' },
      description: 'Routing aliases are excluded by default so one product is not counted twice.',
    },
  ];
  const jsonBody = (schema: unknown) => ({ 'application/json': { schema } });
  const error = {
    type: 'object',
    required: ['error', 'code', 'docs'],
    properties: {
      error: { type: 'string', description: 'What went wrong, for a person. The wording may change.' },
      code: {
        type: 'string',
        enum: Object.keys(ERROR_CODES),
        description: 'What went wrong, for a program. Fixed.',
      },
      docs: { type: 'string', format: 'uri' },
    },
  };
  /** The error responses an endpoint can really give, one entry per status. */
  const errors = (...codes: ErrorCode[]) => {
    const all: ErrorCode[] = [...codes, 'method_not_allowed', 'rate_limited', 'internal_error'];
    const responses: Record<string, unknown> = {};
    for (const code of all) {
      const { status, meaning } = ERROR_CODES[code];
      responses[status] = {
        description: `${code}: ${meaning}`,
        ...(status === 429
          ? { headers: { 'Retry-After': { schema: { type: 'integer' }, description: 'Seconds to wait.' } } }
          : {}),
        content: jsonBody(error),
      };
    }
    return responses;
  };
  const notModified = {
    '304': { description: 'Your copy is current: If-None-Match matched. No body.' },
  };
  const list = (key: string, item: unknown, extra: Record<string, unknown> = {}) => ({
    type: 'object',
    required: [...Object.keys(extra), 'count', key],
    properties: {
      ...extra,
      count: { type: 'integer' },
      [key]: { type: 'array', items: item },
      warnings: warningsField,
    },
  });
  const generatedAt = { type: 'string', format: 'date-time', description: 'When the catalog was built.' };
  const priceRow = { type: 'object', required: Object.keys(PRICE_FIELDS), properties: PRICE_FIELDS };
  const change = { type: 'object', required: Object.keys(CHANGE_FIELDS), properties: CHANGE_FIELDS };
  const historySpan = {
    through: { type: 'string', format: 'date', description: 'Last day the published history covers.' },
    historyBegins: { type: 'string', format: 'date', description: 'First day on record.' },
  };
  const idParam = (description: string) => [
    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description },
  ];
  const health = {
    type: 'object',
    required: ['ok', 'generatedAt', 'fetchedAt', 'stale', 'catalogAgeHours', 'models', 'providers'],
    properties: {
      ok: { type: 'boolean' },
      generatedAt,
      fetchedAt: { type: 'string', format: 'date-time' },
      stale: { type: 'boolean' },
      catalogAgeHours: { type: 'number' },
      syncOutcome: { type: 'string', description: 'Result of the last daily check, or unknown.' },
      syncSucceededAt: { type: ['string', 'null'], format: 'date-time' },
      reason: { type: ['string', 'null'] },
      models: { type: 'integer' },
      providers: { type: 'integer' },
      needsReview: { type: 'integer', description: 'How many prices await a human check.' },
    },
  };

  return {
    openapi: '3.1.0',
    info: {
      title: 'PromptSpend Pricing API',
      version: '1.1.0',
      summary: 'Current published API prices for large language models.',
      description: [
        'A read-only, unauthenticated, CORS-open view of the pricing catalog behind promptspend.com.',
        '',
        'The catalog is re-checked every morning against each vendor and two independent third-party',
        'sources; every row records which source it came from and when it was last confirmed. Prices are',
        'standard-tier, global-endpoint list prices in USD per 1,000,000 tokens. Regional premiums,',
        'priority tiers, server-side tool fees and negotiated discounts are not included.',
        '',
        `No key and no account. Fair use is ${API_PER_MINUTE} requests a minute per address (${MCP_PER_MINUTE} at /mcp);`,
        'past that the answer is 429 with Retry-After.',
        '',
        `The data is ${DATA_LICENSE.name}: use it for anything, including commercially, and credit PromptSpend`,
        `where you show it, for example "${DATA_LICENSE.credit}". The code is MIT.`,
      ].join('\n'),
      license: { name: DATA_LICENSE.name, url: DATA_LICENSE.url },
      contact: { name: 'PromptSpend', url: 'https://github.com/AndrewAvery7/promptspend' },
    },
    servers: [{ url: origin }],
    paths: {
      '/v1/models': {
        get: {
          summary: 'Every model, in full',
          operationId: 'listModels',
          parameters: listParams,
          responses: {
            '200': {
              description: 'The catalog.',
              headers: freshnessHeaders,
              content: jsonBody(list('models', model, { generatedAt })),
            },
            ...notModified,
            ...errors('invalid_parameter', 'catalog_unavailable'),
          },
        },
      },
      '/v1/models/{id}': {
        get: {
          summary: 'One model',
          operationId: 'getModel',
          parameters: idParam('A model id from /v1/models.'),
          responses: {
            '200': { description: 'The model.', headers: freshnessHeaders, content: jsonBody(model) },
            ...notModified,
            ...errors('invalid_model_id', 'model_not_found', 'catalog_unavailable'),
          },
        },
      },
      '/v1/models/{id}/history': {
        get: {
          summary: 'Every recorded price change for one model, oldest first',
          operationId: 'getModelHistory',
          parameters: idParam('A model id, including one that has since been retired.'),
          responses: {
            '200': {
              description:
                'What PromptSpend published for this model and when. The first rows are the day it was first tracked, which is not a launch date.',
              headers: sharedHeaders,
              content: jsonBody(list('changes', change, { model: { type: 'string' }, ...historySpan })),
            },
            ...notModified,
            ...errors('invalid_model_id', 'model_not_found', 'history_unavailable'),
          },
        },
      },
      '/v1/changes': {
        get: {
          summary: 'What changed since a day, newest first',
          operationId: 'listChanges',
          parameters: [
            {
              name: 'since',
              in: 'query',
              schema: { type: 'string', format: 'date' },
              description: 'First UTC day to include, YYYY-MM-DD. Default: the last 30 days.',
            },
            {
              name: 'change',
              in: 'query',
              schema: { type: 'string', enum: CHANGE_KINDS },
              description: 'Only this kind of change. Use `price` for vendor repricing alone.',
            },
            listParams[0],
          ],
          responses: {
            '200': {
              description: 'One row for each rate that appeared, moved, was corrected or went away.',
              headers: sharedHeaders,
              content: jsonBody(
                list('changes', change, { since: { type: 'string', format: 'date' }, ...historySpan }),
              ),
            },
            ...notModified,
            ...errors('invalid_parameter', 'history_unavailable'),
          },
        },
      },
      '/v1/providers': {
        get: {
          summary: 'Every provider, with a model count',
          operationId: 'listProviders',
          responses: {
            '200': {
              description: 'The providers.',
              headers: freshnessHeaders,
              content: jsonBody(list('providers', provider, { generatedAt })),
            },
            ...notModified,
            ...errors('catalog_unavailable'),
          },
        },
      },
      '/v1/prices': {
        get: {
          summary: 'Flat price rows: the numbers and where they came from',
          operationId: 'listPrices',
          parameters: listParams,
          responses: {
            '200': {
              description:
                'One row per model. `input` and `output` are the rates in force today: where a ' +
                'promotional rate applies it is quoted here, and `promotionalUntil`, ' +
                '`standardInput` and `standardOutput` say when it lapses and what follows. Those ' +
                'three are null otherwise. Use /v1/models for the full pricing object.',
              headers: freshnessHeaders,
              content: jsonBody(list('prices', priceRow, { generatedAt, unit: { type: 'string' } })),
            },
            ...notModified,
            ...errors('invalid_parameter', 'catalog_unavailable'),
          },
        },
      },
      '/v1/prices.csv': {
        get: {
          summary: 'The same rows as CSV, for a spreadsheet',
          operationId: 'listPricesCsv',
          parameters: listParams,
          responses: {
            '200': {
              description:
                'CSV, RFC 4180, with a header row. The same fields as /v1/prices. New columns are only ever ' +
                'added at the end, so read by name or by position. A text cell that a spreadsheet would run ' +
                'as a formula starts with an apostrophe.',
              headers: freshnessHeaders,
              content: { 'text/csv': { schema: { type: 'string' } } },
            },
            ...notModified,
            ...errors('invalid_parameter', 'catalog_unavailable'),
          },
        },
      },
      '/v1/health': {
        get: {
          summary: 'Whether this API can see a valid, current catalog',
          operationId: 'health',
          responses: {
            '200': { description: 'Prices are fresh.', headers: freshnessHeaders, content: jsonBody(health) },
            ...notModified,
            ...errors(),
            '503': {
              description:
                'Either prices are out of date (the health body, with ok false) or the catalog could not be read at all (the error body, catalog_unavailable). The other endpoints keep answering 200 with X-PromptSpend-Stale while prices are out of date.',
              content: jsonBody({ anyOf: [health, error] }),
            },
          },
        },
      },
      '/badge/{id}.svg': {
        get: {
          summary: "One model's price and confirmation date, as an image",
          operationId: 'badgeSvg',
          parameters: idParam('A model id. An unknown one draws a gray "model not found" badge.'),
          responses: {
            '200': {
              description: 'Always 200, so an embedded image never breaks.',
              content: { 'image/svg+xml': { schema: { type: 'string' } } },
            },
          },
        },
      },
      '/badge/{id}.json': {
        get: {
          summary: 'The same badge for img.shields.io/endpoint',
          operationId: 'badgeJson',
          parameters: idParam('A model id.'),
          responses: {
            '200': {
              description: 'The shields.io endpoint format.',
              content: jsonBody({
                type: 'object',
                required: ['schemaVersion', 'label', 'message', 'color'],
                properties: {
                  schemaVersion: { type: 'integer' },
                  label: { type: 'string' },
                  message: { type: 'string' },
                  color: { type: 'string' },
                },
              }),
            },
          },
        },
      },
    },
  };
}
