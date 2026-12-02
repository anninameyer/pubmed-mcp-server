/**
 * @fileoverview Exercises the Wrangler bundle in workerd, with all outbound
 * requests replaced at the HTTP boundary. No Cloudflare account is used.
 * @module tests/workers/worker.test
 */
import { readFileSync } from 'node:fs';
import {
  convertV4MiniflareOptions,
  Miniflare,
  type Request as WorkerRequest,
  Response as WorkerResponse,
} from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let worker: Miniflare;
const outbound: URL[] = [];
const article = readFileSync('tests/corpus/fixtures/pubmed/pmid34116029/source.xml', 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

async function rpc(method: string, params: object = {}) {
  const response = await worker.dispatchFetch('https://literature.example/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-11-25',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = await response.text();
  expect(response.status, body).toBe(200);
  const event = body.split('\n').find((line) => line.startsWith('data:'));
  return JSON.parse(event ? event.slice(5) : body);
}

beforeAll(async () => {
  worker = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: '.wrangler/build/worker.js',
      compatibilityDate: '2026-07-01',
      compatibilityFlags: ['nodejs_compat'],
      bindings: {
        ENVIRONMENT: 'production',
        LOG_LEVEL: 'error',
        MCP_AUTH_MODE: 'none',
        MCP_HTTP_ENDPOINT_PATH: '/mcp',
        STORAGE_PROVIDER_TYPE: 'in-memory',
        OTEL_ENABLED: 'false',
        NCBI_API_KEY: 'test-key-not-a-secret',
        NCBI_REQUEST_DELAY_MS: '50',
        NCBI_MAX_RETRIES: '0',
        EUROPEPMC_ENABLED: 'true',
        EUROPEPMC_MAX_RETRIES: '0',
        OPENAI_APPS_CHALLENGE: 'exact-public-challenge-token',
      },
      outboundService(request: WorkerRequest) {
        const url = new URL(request.url);
        outbound.push(url);
        if (url.pathname.endsWith('/esearch.fcgi')) {
          return new WorkerResponse(
            '<eSearchResult><Count>1</Count><RetMax>1</RetMax><RetStart>0</RetStart><IdList><Id>34116029</Id></IdList><QueryTranslation>sourdough fermentation</QueryTranslation></eSearchResult>',
            { headers: { 'Content-Type': 'application/xml' } },
          );
        }
        if (url.pathname.endsWith('/efetch.fcgi')) {
          return new WorkerResponse(article, { headers: { 'Content-Type': 'application/xml' } });
        }
        if (url.hostname === 'www.ebi.ac.uk' && url.pathname.endsWith('/search')) {
          return new WorkerResponse(
            JSON.stringify({
              hitCount: 1,
              request: { queryString: 'sourdough' },
              resultList: {
                result: [
                  {
                    id: '34116029',
                    source: 'MED',
                    pmid: '34116029',
                    title: 'Fermentation study',
                    authorString: 'Example A',
                    pubYear: '2021',
                    abstractText: 'A fermentation abstract.',
                  },
                ],
              },
            }),
            { headers: { 'Content-Type': 'application/json' } },
          );
        }
        throw new Error(`Unexpected outbound request: ${url.origin}${url.pathname}`);
      },
    }),
  );
  await worker.ready;
});

afterAll(async () => {
  await worker?.dispose();
});

describe('Workers runtime', () => {
  it('serves the exact OpenAI token as plain text without initializing MCP', async () => {
    const before = outbound.length;
    const response = await worker.dispatchFetch(
      'https://literature.example/.well-known/openai-apps-challenge',
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.text()).toBe('exact-public-challenge-token');
    expect(outbound).toHaveLength(before);
    const head = await worker.dispatchFetch(
      'https://literature.example/.well-known/openai-apps-challenge',
      { method: 'HEAD' },
    );
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    const post = await worker.dispatchFetch(
      'https://literature.example/.well-known/openai-apps-challenge',
      { method: 'POST' },
    );
    expect(post.status).toBe(405);
  });

  it('initializes the native MCP transport for Dough-Pro without a session', async () => {
    const reply = await rpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'worker-test', version: '1.0.0' },
    });
    expect(reply.error).toBeUndefined();
    expect(reply.result.serverInfo.name).toBe('pubmed-mcp-server');
    expect(reply.result.serverInfo.version).toBe(pkg.version);
    expect(reply.result.instructions).toContain('Dough-Pro');
  });

  it('advertises read-only tools and Worker bounds without Node-only tools', async () => {
    const { result } = await rpc('tools/list');
    expect(result.tools).toHaveLength(10);
    for (const tool of result.tools) {
      expect(tool.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      });
    }
    expect(result.tools.map((tool: { name: string }) => tool.name)).not.toContain(
      'pubmed_fetch_fulltext',
    );
    expect(result.tools.map((tool: { name: string }) => tool.name)).not.toContain(
      'pubmed_find_related',
    );
    const search = result.tools.find(
      (tool: { name: string }) => tool.name === 'pubmed_search_articles',
    );
    expect(search.inputSchema.properties.maxResults.maximum).toBe(5);
  });

  it('searches and retrieves abstracts through the existing NCBI services', async () => {
    const search = await rpc('tools/call', {
      name: 'pubmed_search_articles',
      arguments: { query: 'sourdough fermentation' },
    });
    expect(search.result.isError).not.toBe(true);
    expect(search.result.structuredContent.pmids).toEqual(['34116029']);
    const fetch = await rpc('tools/call', {
      name: 'pubmed_fetch_articles',
      arguments: { pmids: ['34116029'] },
    });
    expect(fetch.result.isError).not.toBe(true);
    expect(fetch.result.structuredContent.articles[0].pmid).toBe('34116029');
    expect(
      fetch.result.content.some((block: { text?: string }) => block.text?.includes('34116029')),
    ).toBe(true);
    expect(
      outbound.find((url) => url.pathname.endsWith('/esearch.fcgi'))?.searchParams.get('api_key'),
    ).toBe('test-key-not-a-secret');
  });

  it('reuses Europe PMC retrieval in the Workers runtime', async () => {
    const search = await rpc('tools/call', {
      name: 'pubmed_europepmc_search',
      arguments: { query: 'sourdough' },
    });
    expect(search.result.isError).not.toBe(true);
    const fetch = await rpc('tools/call', {
      name: 'pubmed_europepmc_fetch',
      arguments: { records: [{ source: 'MED', epmcId: '34116029' }] },
    });
    expect(fetch.result.isError).not.toBe(true);
    expect(fetch.result.structuredContent.records[0].abstract).toContain('fermentation');
  });

  it('rejects oversized batches before sending an upstream request', async () => {
    const before = outbound.length;
    const reply = await rpc('tools/call', {
      name: 'pubmed_fetch_articles',
      arguments: { pmids: ['1', '2', '3', '4', '5', '6'] },
    });
    expect(reply.result?.isError === true || reply.error !== undefined).toBe(true);
    expect(outbound).toHaveLength(before);
  });

  it('keeps verification independent of MCP auth and returns 404 when unset', async () => {
    const verification = new Miniflare(
      convertV4MiniflareOptions({
        modules: true,
        scriptPath: '.wrangler/build/worker.js',
        compatibilityDate: '2026-07-01',
        compatibilityFlags: ['nodejs_compat'],
        bindings: { MCP_AUTH_MODE: 'jwt', OPENAI_APPS_CHALLENGE: 'public-token' },
      }),
    );
    try {
      const url = 'https://literature.example/.well-known/openai-apps-challenge';
      const response = await verification.dispatchFetch(url);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('public-token');
      await verification.setOptions(
        convertV4MiniflareOptions({
          modules: true,
          scriptPath: '.wrangler/build/worker.js',
          compatibilityDate: '2026-07-01',
          compatibilityFlags: ['nodejs_compat'],
          bindings: { MCP_AUTH_MODE: 'jwt' },
        }),
      );
      expect((await verification.dispatchFetch(url)).status).toBe(404);
    } finally {
      await verification.dispose();
    }
  });
});
