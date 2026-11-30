import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import {
  ArrowUp,
  Calculator,
  ChevronDown,
  ExternalLink,
  FileSearch,
  FileText,
  Info,
  Loader2,
  RotateCcw,
  SearchCheck,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { api, type AskOut, type DocumentSummary } from "../api/client";
import { PdfViewer } from "../components/PdfViewer";
import { TopBar } from "../components/TopBar";
import { ChatStore, INTENT_LABEL, splitCitations } from "../lib/answer";
import type { Box } from "../lib/fields";
import { formatMoney } from "../lib/format";
import { useOwner } from "../lib/owner";
import { useDocumentFile } from "../lib/useDocumentFile";

type Citation = AskOut["citations"][number];
type Message =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; result: AskOut }
  | { id: number; role: "error"; text: string; question: string };

const store = new ChatStore<Message>();
let nextId = 1;

/** Asks the API and records both sides of the exchange in the store (not in page state). */
async function ask(owner: string, question: string): Promise<AskOut | null> {
  store.append(owner, { id: nextId++, role: "user", text: question });
  store.setPending(owner, true);
  try {
    const { data, error } = await api.POST("/ask", { body: { question } });
    if (error || !data) throw new Error("The question could not be answered. Is the API running?");
    store.append(owner, { id: nextId++, role: "assistant", result: data });
    return data;
  } catch (error) {
    const text = error instanceof Error ? error.message : "Something went wrong.";
    store.append(owner, { id: nextId++, role: "error", text, question });
    return null;
  } finally {
    store.setPending(owner, false);
  }
}

const SUGGESTIONS = [
  { icon: FileSearch, text: "What are the payment terms in the agreement with Kestrel Office Supplies?" },
  { icon: Calculator, text: "How much have we been invoiced by Fenwick Industrial Supplies in total?" },
  { icon: ShieldAlert, text: "Which invoices have open findings?" },
  { icon: SearchCheck, text: "Find invoice INV-2026-00379" },
];

export function AskPage() {
  const { owner } = useOwner();
  const messages = useSyncExternalStore(store.subscribe, () => store.get(owner));
  const pending = useSyncExternalStore(store.subscribe, () => store.isPending(owner));
  const [draft, setDraft] = useState("");
  const [preview, setPreview] = useState<Citation | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => setPreview(null), [owner]);

  const documents = useQuery({
    queryKey: ["documents"],
    queryFn: async () => (await api.GET("/documents", { params: { query: { limit: 500 } } })).data ?? [],
  });
  const docs = useMemo(() => new Map((documents.data ?? []).map((d) => [d.id, d])), [documents.data]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, pending]);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || pending) return;
    setDraft("");
    const result = await ask(owner, question);
    // Open the first source next to the answer (ignored if the page was left meanwhile).
    if (result?.citations[0]) setPreview(result.citations[0]);
  };

  const empty = messages.length === 0 && !pending;

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Ask" subtitle="Questions answered from your documents, with sources. Numbers come from the database, not the model." />
      <div className={clsx("grid min-h-0 flex-1", preview ? "lg:grid-cols-[minmax(0,1fr)_minmax(420px,0.9fr)]" : "grid-cols-1")}>
        <section className="flex min-h-0 flex-col">
          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-3xl space-y-6 px-6 py-8">
              {empty ? (
                <Welcome onPick={(q) => void send(q)} />
              ) : (
                messages.map((m) =>
                  m.role === "user" ? (
                    <UserBubble key={m.id} text={m.text} />
                  ) : m.role === "error" ? (
                    <ErrorBubble key={m.id} text={m.text} onRetry={() => void send(m.question)} />
                  ) : (
                    <AnswerCard
                      key={m.id}
                      result={m.result}
                      docs={docs}
                      selected={preview}
                      onCite={(c) => setPreview(c)}
                    />
                  ),
                )
              )}
              {pending && <Thinking />}
              <div ref={bottom} />
            </div>
          </div>

          <div className="border-t border-slate-200/80 bg-white/80 px-6 py-4 backdrop-blur">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send(draft);
              }}
              className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-card focus-within:border-brand-300 focus-within:ring-4 focus-within:ring-brand-100"
            >
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(draft);
                  }
                }}
                rows={1}
                maxLength={1000}
                placeholder="Ask about payment terms, totals, a document number or findings…"
                aria-label="Your question"
                className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-sm outline-none placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={!draft.trim() || pending}
                aria-label="Ask"
                className="grid size-10 place-items-center rounded-xl bg-brand-600 text-white shadow-card transition hover:bg-brand-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
              >
                {pending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
              </button>
            </form>
            <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-slate-400">
              Answers cite the passages they use. Totals and findings are computed by fixed database queries.
            </p>
          </div>
        </section>

        {preview && <SourcePreview citation={preview} doc={docs.get(preview.document_id)} onClose={() => setPreview(null)} />}
      </div>
    </div>
  );
}

/* ---------- empty state ---------- */

function Welcome({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="pt-8 text-center animate-fade-in">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-lift">
        <Sparkles className="size-6" />
      </span>
      <h2 className="mt-5 text-2xl font-semibold tracking-tight">Ask your documents</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
        Search supplier agreements, total up invoices, look up a document or check findings. Every answer shows
        where it came from.
      </p>
      <div className="mt-8 grid gap-3 text-left sm:grid-cols-2">
        {SUGGESTIONS.map(({ icon: Icon, text }) => (
          <button
            key={text}
            type="button"
            onClick={() => onPick(text)}
            className="group flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 text-sm shadow-card transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 transition group-hover:bg-brand-600 group-hover:text-white">
              <Icon className="size-4" />
            </span>
            <span className="text-slate-700">{text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- messages ---------- */

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end animate-fade-in">
      <div className="max-w-[80%] rounded-2xl rounded-br-md bg-brand-600 px-4 py-2.5 text-sm text-white shadow-card">{text}</div>
    </div>
  );
}

function ErrorBubble({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-inset ring-rose-200 animate-fade-in">
      <Info className="size-4 shrink-0" />
      <span className="flex-1">{text}</span>
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-medium hover:underline">
        <RotateCcw className="size-3.5" /> Retry
      </button>
    </div>
  );
}

function Thinking() {
  return (
    <div className="flex items-center gap-3 animate-fade-in">
      <Avatar />
      <div className="flex items-center gap-1.5 rounded-2xl bg-white px-4 py-3 shadow-card ring-1 ring-slate-200/80">
        {[0, 150, 300].map((delay) => (
          <span key={delay} className="size-1.5 animate-bounce rounded-full bg-brand-400" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </div>
    </div>
  );
}

function Avatar() {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-card">
      <Sparkles className="size-4" />
    </span>
  );
}

function AnswerCard({
  result,
  docs,
  selected,
  onCite,
}: {
  result: AskOut;
  docs: Map<string, DocumentSummary>;
  selected: Citation | null;
  onCite: (c: Citation) => void;
}) {
  const [showSources, setShowSources] = useState(false);
  const byNumber = new Map(result.citations.map((c) => [c.number, c]));
  const parts = splitCitations(result.answer, result.citations.map((c) => c.number));
  const cost = Number(result.cost_usd);
  const isSelected = (c: Citation) =>
    selected?.document_id === c.document_id && selected.page === c.page && selected.heading === c.heading;

  return (
    <div className="flex gap-3 animate-fade-in">
      <Avatar />
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
          <span className="rounded-full bg-slate-100 px-2 py-0.5">{INTENT_LABEL[result.intent] ?? result.intent}</span>
          <span className="text-slate-400">{cost === 0 ? "cached · free" : `$${cost.toFixed(4)}`}</span>
        </div>

        <div
          className={clsx(
            "rounded-2xl rounded-tl-md px-4 py-3 text-[15px] leading-relaxed shadow-card ring-1",
            result.answerable ? "bg-white ring-slate-200/80" : "bg-slate-50 text-slate-600 ring-slate-200",
          )}
        >
          {parts.map((p, i) =>
            p.kind === "text" ? (
              <span key={i}>{p.text}</span>
            ) : (
              <button
                key={i}
                type="button"
                onClick={() => {
                  const c = byNumber.get(p.number);
                  if (c) onCite(c);
                }}
                title={byNumber.get(p.number)?.heading}
                className="mx-0.5 inline-grid h-5 min-w-5 -translate-y-px place-items-center rounded-md bg-brand-50 px-1 align-middle text-[11px] font-semibold text-brand-700 ring-1 ring-inset ring-brand-200 transition hover:bg-brand-600 hover:text-white"
              >
                {p.number}
              </button>
            ),
          )}
          <StructuredData result={result} docs={docs} />
        </div>

        {result.warnings.length > 0 && (
          <p className="flex items-start gap-1.5 text-xs text-amber-700">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            {result.warnings.join(" ")}
          </p>
        )}

        {result.citations.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {result.citations.map((c) => (
              <SourceCard key={c.number} citation={c} active={isSelected(c)} onClick={() => onCite(c)} />
            ))}
          </div>
        )}

        {result.sources.length > result.citations.length && (
          <div>
            <button
              type="button"
              onClick={() => setShowSources((s) => !s)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <ChevronDown className={clsx("size-3.5 transition", showSources && "rotate-180")} />
              {showSources ? "Hide" : "Show"} all {result.sources.length} passages searched
            </button>
            {showSources && (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {result.sources.map((c) => (
                  <SourceCard key={c.number} citation={c} active={isSelected(c)} onClick={() => onCite(c)} muted />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SourceCard({ citation: c, active, muted, onClick }: { citation: Citation; active: boolean; muted?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "flex items-start gap-2.5 rounded-xl border p-3 text-left transition",
        active ? "border-brand-300 bg-brand-50/60 ring-2 ring-brand-100" : "border-slate-200/80 bg-white hover:border-slate-300 hover:shadow-card",
        muted && !active && "opacity-80",
      )}
    >
      <span
        className={clsx(
          "grid size-6 shrink-0 place-items-center rounded-md text-[11px] font-semibold",
          active ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600",
        )}
      >
        {c.number}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-medium text-slate-800">{c.heading || "Passage"}</span>
        <span className="block truncate text-[11px] text-slate-500">
          {c.filename.split("/").pop()} · page {c.page}
        </span>
      </span>
    </button>
  );
}

function StructuredData({ result, docs }: { result: AskOut; docs: Map<string, DocumentSummary> }) {
  const data = result.data as Record<string, unknown>;
  if (result.intent === "totals" && typeof data.gross === "string") {
    return (
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Figure label="Invoices" value={String(data.count)} />
        <Figure label="Net" value={formatMoney(String(data.net))} />
        <Figure label="VAT" value={formatMoney(String(data.vat))} />
        <Figure label="Gross" value={formatMoney(data.gross)} strong />
      </div>
    );
  }
  if (result.intent === "document_lookup" && Array.isArray(data.documents)) {
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        {(data.documents as string[]).map((id) => (
          <DocLink key={id} id={id} doc={docs.get(id)} />
        ))}
      </div>
    );
  }
  if (result.intent === "findings" && Array.isArray(data.findings) && data.findings.length > 0) {
    return (
      <Link to="/findings" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
        Open the findings inbox <ExternalLink className="size-3.5" />
      </Link>
    );
  }
  return null;
}

function Figure({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={clsx("rounded-xl px-3 py-2", strong ? "bg-brand-50 text-brand-800" : "bg-slate-50")}>
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={clsx("tabular", strong ? "font-semibold" : "font-medium")}>{value}</div>
    </div>
  );
}

function DocLink({ id, doc }: { id: string; doc?: DocumentSummary }) {
  return (
    <Link
      to={`/documents/${id}`}
      className="inline-flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-inset ring-slate-200 transition hover:bg-white hover:shadow-card"
    >
      <FileText className="size-4 text-brand-600" />
      <span className="font-medium">{doc?.number ?? doc?.filename ?? "Open document"}</span>
      {doc?.counterparty && <span className="text-xs text-slate-500">{doc.counterparty}</span>}
    </Link>
  );
}

/* ---------- source preview ---------- */

function SourcePreview({ citation, doc, onClose }: { citation: Citation; doc?: DocumentSummary; onClose: () => void }) {
  const file = useDocumentFile(citation.document_id);
  const key = `${citation.document_id}:${citation.page}:${citation.heading}`;
  const highlights = [{ key, page: citation.page, bbox: citation.bbox as Box, tone: "active" as const }];
  return (
    <aside className="hidden min-h-0 flex-col border-l border-slate-200/80 bg-white lg:flex animate-fade-in">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="grid size-5 place-items-center rounded-md bg-brand-600 text-[11px] font-semibold text-white">{citation.number}</span>
            <span className="truncate text-sm font-semibold">{citation.heading || "Passage"}</span>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {doc?.number ?? citation.filename.split("/").pop()} · page {citation.page}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Link
            to={`/documents/${citation.document_id}`}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-brand-600 hover:bg-brand-50"
          >
            Open <ExternalLink className="size-3.5" />
          </Link>
          <button type="button" onClick={onClose} aria-label="Close preview" className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
            <X className="size-4" />
          </button>
        </div>
      </div>
      <Quote>{citation.text}</Quote>
      <div className="min-h-0 flex-1">
        {file.data ? (
          <PdfViewer bytes={file.data} highlights={highlights} focusKey={key} />
        ) : (
          <div className="grid h-full place-items-center">
            {file.isError ? <span className="text-sm text-slate-500">The file is not available.</span> : <Loader2 className="size-5 animate-spin text-slate-400" />}
          </div>
        )}
      </div>
    </aside>
  );
}

function Quote({ children }: { children: ReactNode }) {
  return (
    <blockquote className="max-h-32 overflow-y-auto border-b border-slate-200/80 bg-slate-50/70 px-5 py-3 text-xs leading-relaxed whitespace-pre-line text-slate-600">
      {children}
    </blockquote>
  );
}
