# Progress log

Updated at the end of each session.

## 2026-11-01
- Reviewed and revised CLAUDE.md: Claude writes the code, rounding rule (ROUND_HALF_UP,
  VAT per line), error injection rules, injected-error record shape, determinism scope,
  NUMERIC precision, Commands section. Progress log moved here.
- Next: Week 1 — domain models + data generator v1.
- Project skeleton (branch `chore/project-setup`): git + GitHub remote, uv project on
  Python 3.12, ruff/mypy (strict, pydantic plugin)/pytest config, package skeleton,
  .gitignore, README, MIT licence. CLAUDE.md moved to repo root so it loads every session.
- Decision: document type (invoice/PO/DN) is classified by the extraction LLM call, with
  classification accuracy measured (roadmap step 3).
- Domain models (branch `feat/domain-models`): Decimal-only numeric types fixed to DB scale
  (floats rejected, also from JSON), frozen + extra="forbid" models, separate PO/DN/invoice
  line types, stored (not computed) totals, InjectedError with shape validation,
  DocumentSet with reference checks, calculations.py (ROUND_HALF_UP, per-line VAT).
  ADR-0001 records the rounding decision and the multi-method VAT rule for step 4.
  37 tests passing; ruff and mypy strict clean.
- Next: data generator v1 (design to be approved first).
- Data generator v1, ground-truth JSON (branch `feat/data-generator`): 8 sets (2 clean +
  one set per error type; changed from 5 sets so errors never interact), per-set seeded
  RNG streams (adding sets never changes earlier ones), hand-written catalogue with
  sub-penny prices and fractional quantities, partial delivery as a false-positive trap,
  validated `evolve` instead of `model_copy`, arithmetic errors >= 50p so they cannot be
  confused with a legitimate rounding method. Output byte-identical across processes.
  1053 tests passing (property-style checks over 30-50 seeds).
- Next: PDF rendering (Jinja2 + WeasyPrint, 2 templates); design to be approved first.
- PDF rendering (branch `feat/pdf-rendering`): Jinja2 + WeasyPrint, `classic` and `modern`
  templates with different labels, column order and layout. PDFs show documents exactly as
  stored (injected errors included). Output, including PDFs, is byte-identical across runs;
  manifest maps document_id -> PDF file. macOS: uv's Python needs Homebrew's lib dir on the
  dyld fallback path, set in `render._import_weasyprint`. Modern header uses tables because
  WeasyPrint's flex/grid overflowed the page (found by viewing the PDFs; text tests missed it).
- Week 1 done. Next: roadmap step 2, Docling parsing (+ simulated scans with OCR).
- Docling parsing (branch `feat/docling-parsing`): `backend/app/ingestion` wraps Docling
  behind our own ParsedDocument model (text blocks + tables with cells, top-left page
  coordinates, sha256, parser version). Auto OCR when a PDF has no text layer (RapidOCR via
  Docling "auto"; EasyOCR is not bundled in docling 2.145). Simulated scans per document
  (`*.scan.pdf`, seeded, byte-identical). Parse eval: digital 100% value recall, scans 98.8%
  (OCR letter/digit and punctuation errors); see docs/experiments.md. Slow Docling tests are
  marked `slow` and skipped by default. Disk ran nearly full during model download; cleared
  the uv cache (~2.6 GB).
- Step 3, LLM extraction (branch `feat/llm-extraction`):
  - `backend/app/extraction`: ExtractedDocument schema (all strings, as printed; empty
    string = absent; every field required in the JSON schema, because the API rejected the
    first schema as "too complex"), strict parsers to Decimal/date (no OCR "repairs"),
    to_domain with per-field error list, provenance lookup in the ParsedDocument.
  - `backend/app/llm`: LLMClient (`messages.parse`, effort low, disk cache keyed by file
    hash + input-text hash + prompt version + model, USD cost as Decimal); versioned prompts
    `extract-v1`, `extract-v2`.
  - Parser fix (parse-v2): keep Docling's furniture layer; the modern template's header band
    (issuer address + VAT number) was being dropped.
  - Eval `eval/runners/extraction_eval.py` with `--estimate` and `--max-cost`.
  - Results (docs/experiments.md): v1 all three models, $1.95; v2 Haiku: digital 100% of
    documents fully correct, scans 80%, $0.0007/doc. Default extractor: Haiku 5.5.
  - API spend so far ~$2.04 of $5 credit.
- Step 4, matching + rules (branch `feat/matching-rules`): `backend/app/matching` (PO +
  supplier VAT grouping, SKU keys ignoring punctuation), `backend/app/validation` (R1-R8, M1,
  Discrepancy model, held checks for documents under review), ADR-0002 (tolerances per HMRC
  VAT Notice 700 17.5, known limits), `eval/runners/discrepancy_eval.py` (truth and
  end-to-end modes, cache-only, $0). Results: rules alone 100%/100% on 100 sets; end to end
  digital 100%/100%; scans 100% precision, 5/6 recall (miss is in a reviewed document).
- Step 4 merged (PR #7).
- Step 5a, database (branch `feat/database`): docker-compose with pgvector/pgvector:0.8.0-pg17
  on port 5433 (+ `docuflow_test` database), SQLAlchemy 2 models for 12 tables, hand-written
  domain <-> row mapping, Alembic with the initial migration, DB integration tests (schema
  matches migrations, round trip of every document type, owner-scoped uniqueness, raw vs
  corrected kept apart), `.env.example`, ADR-0003. DB tests skip when the database is down.
- Step 5a merged (PR #8).
- Step 5b, worker (branch `feat/worker`): Postgres job queue (claim with FOR UPDATE SKIP
  LOCKED, retries with 10/20/40 s backoff, stale-lock requeue), pipeline (ingest_file ->
  process_document: parse, extract, versioned extraction rows, typed rows, revalidate owner;
  needs_review + held checks; dismissed/resolved findings kept), worker CLI with
  --until-empty / --cache-only, load_dataset CLI. Two migrations: `documents.received_seq`
  (arrival order decides which identical invoice is the duplicate; UUID ordering made tests
  flaky) and `extractions.cached` (spend reports must not count cache hits).
  Real run: seed-42's 25 PDFs through Docling + cached Haiku -> all done, exactly the 6
  injected errors in `discrepancies`, $0 spent.
- Step 5b merged (PR #9).
- Step 5c, API (branch `feat/api`): FastAPI app (`backend/app/api`) with health, upload
  (PDF magic-byte check, 20 MB limit, dedupe -> 200), document list/detail (typed document,
  latest raw extraction, provenance, corrections, findings), original file download,
  corrections (field paths, raw kept, document rebuilt, revalidated; moves needs_review
  documents to done), findings list/filter and status update, job status. Owner via
  `X-Owner-Id`; other owners get 404. Migration: `corrections.seq` (ordering). Shared test
  fakes in `backend/tests/integration/db/fakes.py`. Tried live: /docs page and
  GET /discrepancies on the demo data return the 6 findings.
- Step 5c merged (PR #10). Step 5 complete.
- Step 6 plan (approved): local embedding model (bge-small, free) and supplier agreements
  as the RAG corpus (pulled forward from the advanced stage). Split into 6a agreements,
  6b chunking + embeddings + pgvector retrieval, 6c retrieval eval set + experiment.
- 6a (branch `feat/supplier-agreements`): SupplierAgreement domain model (typed terms,
  price list, prose sections), generator with one agreement per supplier/buyer pair
  (15, varied phrasing per clause), PDF template, dataset output under `agreements/`.
- 6a merged (PR #11).
- 6b (branch `feat/retrieval`): chunking (structure-aware: one chunk per section and per
  table row, each prefixed with the document's title/reference line; fixed-size windows as
  the baseline), local embeddings (BAAI/bge-small-en-v1.5, 384-d, normalised, query prefix),
  `chunks` table with pgvector + HNSW cosine index (migration also ensures the extension),
  owner-scoped `search`, `index_document`; the worker indexes every processed document;
  documents of type "other" (agreements) are `done`, not `needs_review`. Slow test: the real
  model finds the right clause of the right contract among 15 near-identical agreements.
- 6b merged (PR #12).
- 6c (branch `feat/retrieval-eval`): 120 labelled questions over the 15 agreements (labels
  verified by tests), retrieval eval through the production pgvector search with 3 strategies.
  structure+context: Recall@1 74.2%, Recall@5 96.7%, MRR 0.835; no context: ~0; fixed windows:
  Recall@1 21.7%. Biggest remaining miss: minimum-order questions retrieve PO headers.
  Step 6 complete.
- 6c merged (PR #13). Step 6 complete.
- 7a (branch `feat/hybrid-search`): Postgres FTS (`chunks.search_text` + generated tsvector +
  GIN, migration), code tokens without hyphens, code-match list, RRF hybrid, doc-type filter,
  metadata context line for extracted documents, header-less table fix, deterministic ties.
  Eval: hybrid + type filter -> Recall@5 100% on both clause and code questions (exact NN).
- 7a merged (PR #14).
- 7b (branch `feat/query-router`): fixed SQL query functions (invoice totals, document lookup,
  findings; owner-scoped, LIKE-escaped, Decimal sums), `LLMOutput` base for structured outputs,
  router prompt `route-v1` + `route_question` (Haiku, cached) + `dispatch` (validates dates,
  maps doc types to the search filter, unsupported does nothing). Router eval: 43/43 correct
  incl. SQL results; $0.0077. Limit: templated questions.
- 7b merged (PR #15).
- 7c (branch `feat/cited-answers`): `answer_question` (router -> dispatch -> Python-written
  answers for totals/lookups/findings; Haiku answer with numbered sources for search; cited
  numbers validated; all sources returned for the UI), prompt `answer-v1`, `POST /ask`.
  Answer eval (60 questions): 100% fact / citation / grounded numbers / abstention after
  giving the model each passage's context line (first run: 92% / 78% / 44% / 100%). $0.035
  total. Step 7 complete.
- Next: roadmap step 8, React UI.

## 2026-11-04
- Step 8, React UI (React 19 + Vite + TypeScript + Tailwind v4, TanStack Query, types generated
  from the FastAPI OpenAPI schema):
  - 8a (PR #17): app shell, documents page (stats, upload with duplicate detection, filters,
    search, live status polling); list API returns number, supplier and amount.
  - 8b (PR #19): document review page: react-pdf viewer with provenance highlights (hover or
    click a field), open findings outlined in red, unverified / unconvertible fields flagged,
    inline corrections (raw value kept, checks re-run), correction history.
  - 8c (PR #20): findings inbox: status tabs, type filters, exact money at risk (BigInt, sum
    of absolute impacts), resolve / dismiss / reopen.
  - 8d (branch `feat/ask-chat`): Ask page: suggested questions, answers with source cards,
    the cited passage shown on the PDF beside the chat, totals as figures, document links;
    chat history per workspace survives leaving the page (answers arriving later included).
  - Demo data: `load_dataset` now also uploads the 15 supplier agreements (processing them cost
    $0.0068); new `python -m backend.app.pipeline.reindex --owner demo` rebuilds search chunks
    from stored parses and extractions (no parsing, no LLM) - used for the 25 demo documents
    processed before search existed.
  - Spend this session ~$0.009 (agreements + a few test questions); total ~$2.11 of $5.
- Noticed: answer citations point at a section's heading box, not the whole section; the model
  sometimes states facts from passages it did not cite (answer-v1 limit, for the advanced stage).
- Next: step 9, Docker Compose + GitHub Actions.
