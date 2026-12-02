/**
 * @fileoverview Bounded literature tools for the Workers Free deployment. The
 * Node entry point continues to register the original, unrestricted definitions.
 * @module worker-tools
 */

import { z } from '@cyanheads/mcp-ts-core';
import { convertIdsTool } from './mcp-server/tools/definitions/convert-ids.tool.js';
import { fetchArticlesTool } from './mcp-server/tools/definitions/fetch-articles.tool.js';
import { fetchCitationMetricsTool } from './mcp-server/tools/definitions/fetch-citation-metrics.tool.js';
import { formatCitationsTool } from './mcp-server/tools/definitions/format-citations.tool.js';
import { lookupCitationTool } from './mcp-server/tools/definitions/lookup-citation.tool.js';
import { lookupMeshTool } from './mcp-server/tools/definitions/lookup-mesh.tool.js';
import { pubmedEuropepmcFetchTool } from './mcp-server/tools/definitions/pubmed-europepmc-fetch.tool.js';
import { pubmedEuropepmcSearchTool } from './mcp-server/tools/definitions/pubmed-europepmc-search.tool.js';
import { searchArticlesTool } from './mcp-server/tools/definitions/search-articles.tool.js';
import { spellCheckTool } from './mcp-server/tools/definitions/spell-check.tool.js';

const resultLimit = z
  .number()
  .int()
  .min(1)
  .max(5)
  .default(5)
  .describe('Results per page, 1–5 on Workers Free.');
const responseBudget = z
  .number()
  .int()
  .min(1)
  .max(20000)
  .default(12000)
  .describe(
    'Response record budget in characters, at most 20,000 on Workers Free. Deferred records can be requested separately.',
  );

export const workerTools = [
  {
    ...searchArticlesTool,
    input: searchArticlesTool.input.extend({
      maxResults: resultLimit,
      summaryCount: z
        .number()
        .int()
        .min(0)
        .max(5)
        .default(0)
        .describe('Brief summaries to fetch, 0–5 on Workers Free.'),
    }),
  },
  {
    ...fetchArticlesTool,
    input: fetchArticlesTool.input.extend({
      pmids: fetchArticlesTool.input.shape.pmids
        .max(5)
        .describe('Up to five PubMed IDs on Workers Free.'),
      includeInvestigators: z
        .literal(false)
        .default(false)
        .describe('Large investigator lists are unavailable on Workers Free.'),
      maxResponseCharacters: responseBudget,
    }),
  },
  {
    ...formatCitationsTool,
    input: formatCitationsTool.input.extend({
      pmids: formatCitationsTool.input.shape.pmids
        .max(5)
        .describe('Up to five PubMed IDs to cite on Workers Free.'),
    }),
  },
  spellCheckTool,
  {
    ...lookupMeshTool,
    input: lookupMeshTool.input.extend({ maxResults: resultLimit }),
  },
  lookupCitationTool,
  {
    ...convertIdsTool,
    description:
      'Convert up to five identifiers (DOI, PMID, PMCID) of one type on Workers Free. Only resolves articles indexed in PubMed Central; otherwise search PubMed by DOI.',
    input: convertIdsTool.input.extend({
      ids: convertIdsTool.input.shape.ids
        .max(5)
        .describe('Up to five article identifiers of one type on Workers Free.'),
    }),
  },
  {
    ...fetchCitationMetricsTool,
    input: fetchCitationMetricsTool.input.extend({
      pmids: fetchCitationMetricsTool.input.shape.pmids
        .max(5)
        .describe('Up to five PubMed IDs on Workers Free.'),
      includeClinicalCitations: z
        .literal(false)
        .default(false)
        .describe('Unbounded clinical citation lists are unavailable on Workers Free.'),
    }),
  },
  {
    ...pubmedEuropepmcSearchTool,
    input: pubmedEuropepmcSearchTool.input.extend({ pageSize: resultLimit }),
  },
  {
    ...pubmedEuropepmcFetchTool,
    description:
      'Fetch complete Europe PMC records, including abstracts, using source and epmcId copied from search hits. Up to five records per call on Workers Free; records beyond maxResponseCharacters are deferred whole for a follow-up call.',
    input: pubmedEuropepmcFetchTool.input.extend({
      records: pubmedEuropepmcFetchTool.input.shape.records
        .max(5)
        .describe('Up to five source/epmcId pairs copied from Europe PMC search hits.'),
      maxResponseCharacters: responseBudget,
    }),
  },
];
