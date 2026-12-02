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
    'Budget for serialized response records in characters: defaults to 12,000, at most 20,000 on Workers Free. Records that do not fit and all following records are deferred whole; response envelope fields are not counted. Request deferred records separately. Use the Node deployment for a single record larger than 20,000 characters.',
  );

const articleSchema = fetchArticlesTool.output.shape.articles.element;
const metricsSchema = fetchCitationMetricsTool.output.shape.records.element;
const europePmcHitSchema = pubmedEuropepmcSearchTool.output.shape.hits.element;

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
    enrichment: {
      ...searchArticlesTool.enrichment,
      notice: z
        .string()
        .optional()
        .describe(
          'Optional guidance for ignored field tags, unmatched phrases, incomplete date ranges, empty results, or pagination outside the available result window. Absent when nothing applies.',
        ),
    },
  },
  {
    ...fetchArticlesTool,
    description:
      'Retrieve article metadata and available abstracts for up to five PubMed IDs (PMIDs) per call on Workers Free. Returns authors, journal or book details, identifiers, indexing, and linked retraction or correction notices; grant information is optional. Records beyond maxResponseCharacters are deferred whole and listed in deferred.ids for a follow-up call.',
    input: fetchArticlesTool.input.extend({
      pmids: fetchArticlesTool.input.shape.pmids
        .max(5)
        .describe('Up to five PubMed IDs on Workers Free.'),
      idType: fetchArticlesTool.input.shape.idType.describe(
        'Optional. Only "pmid" is accepted. Convert PMC IDs and DOIs to PMIDs with pubmed_convert_ids first.',
      ),
      includeInvestigators: z
        .literal(false)
        .default(false)
        .describe('Must be false; investigator lists are unavailable on Workers Free.'),
      maxResponseCharacters: responseBudget,
    }),
    output: fetchArticlesTool.output.extend({
      articles: articleSchema
        .extend({
          authors: articleSchema.shape.authors
            .unwrap()
            .element.extend({
              collectiveName: articleSchema.shape.authors
                .unwrap()
                .element.shape.collectiveName.describe('Group or collective author name.'),
            })
            .array()
            .optional()
            .describe('Article authors; book editors are listed separately in book.editors.'),
          affiliations: articleSchema.shape.affiliations.describe(
            'Deduplicated author affiliations, referenced by affiliationIndices.',
          ),
          investigators: articleSchema.shape.investigators.describe(
            'Absent on Workers Free, where investigator lists are unavailable.',
          ),
          commentsCorrections: articleSchema.shape.commentsCorrections.describe(
            'Linked retraction notices, errata, expressions of concern, comments, and updates in NCBI order. Bibliography entries are excluded. Read alongside publicationTypes. Absent when no such links exist or for book and book-chapter records.',
          ),
        })
        .array()
        .describe(
          'Retrieved metadata and abstracts for requested PMIDs that fit the response budget.',
        ),
    }),
    enrichment: {
      ...fetchArticlesTool.enrichment,
      notice: z
        .string()
        .optional()
        .describe(
          'Guidance when no articles resolved or the response budget deferred articles. A single article larger than the 20,000-character Worker maximum requires the Node deployment.',
        ),
    },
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
    enrichment: {
      ...lookupMeshTool.enrichment,
      notice: z
        .string()
        .optional()
        .describe(
          'Optional guidance when no MeSH records matched or the offset overshot the result set. Suggests spell-check, free-text search, or resetting the offset.',
        ),
    },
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
    description:
      'Retrieve available NIH iCite bibliometric metrics for up to five PubMed IDs (PMIDs) per call on Workers Free, including Relative Citation Ratio (RCR), NIH percentile, citation counts and rates, and translation metrics. Fields are omitted when iCite has no value; PMIDs without an iCite record are listed in unavailablePmids. Citation metrics do not establish evidence quality, and iCite does not flag retractions; check pubmed_fetch_articles for linked notices.',
    input: fetchCitationMetricsTool.input.extend({
      pmids: fetchCitationMetricsTool.input.shape.pmids
        .max(5)
        .describe('Up to five PubMed IDs on Workers Free.'),
      includeClinicalCitations: z
        .literal(false)
        .default(false)
        .describe('Must be false; clinical citation PMID lists are unavailable on Workers Free.'),
    }),
    output: fetchCitationMetricsTool.output.extend({
      records: metricsSchema
        .extend({
          clinicalCitationPmids: metricsSchema.shape.clinicalCitationPmids.describe(
            'Absent on Workers Free, where clinical citation PMID lists are unavailable.',
          ),
        })
        .array()
        .describe('Available NIH iCite metrics for requested PMIDs, in request order.'),
      overLimit: fetchCitationMetricsTool.output.shape.overLimit.describe(
        'Absent on Workers Free: inputs are limited to five PMIDs and larger batches are rejected before retrieval.',
      ),
    }),
    enrichment: {
      ...fetchCitationMetricsTool.enrichment,
      notice: z
        .string()
        .optional()
        .describe(
          'Guidance for PMIDs without an iCite record, records not yet scored, and missing or provisional RCR values. Absent when every record is final and complete.',
        ),
    },
  },
  {
    ...pubmedEuropepmcSearchTool,
    input: pubmedEuropepmcSearchTool.input.extend({ pageSize: resultLimit }),
    output: pubmedEuropepmcSearchTool.output.extend({
      hits: europePmcHitSchema
        .extend({
          epmcId: europePmcHitSchema.shape.epmcId.describe(
            "Europe PMC internal record ID. Copy it with this hit's source into pubmed_europepmc_fetch as records: [{ source, epmcId }] to retrieve metadata and the complete available abstract.",
          ),
        })
        .array()
        .describe('Up to five matching Europe PMC records, in the order Europe PMC returned them.'),
    }),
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
