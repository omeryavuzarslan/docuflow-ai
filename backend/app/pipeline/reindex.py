"""Rebuild search chunks for an owner's processed documents, from the stored parses and
extractions. Free and offline: no parsing, no LLM calls, local embeddings only.

    uv run --env-file .env python -m backend.app.pipeline.reindex --owner demo
"""

import argparse
import sys
from collections.abc import Sequence

from sqlalchemy import select

from backend.app.db.models import ChunkRow, DocumentRow
from backend.app.db.session import make_engine, make_session_factory
from backend.app.pipeline.process import reindex_document
from backend.app.rag.embeddings import LocalEmbedder


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m backend.app.pipeline.reindex")
    parser.add_argument("--owner", required=True)
    parser.add_argument(
        "--all", action="store_true", help="also rebuild documents that already have chunks"
    )
    args = parser.parse_args(argv)

    factory = make_session_factory(make_engine())
    embedder = LocalEmbedder()
    documents = chunks = 0
    with factory() as session:
        query = select(DocumentRow).where(
            DocumentRow.owner_id == args.owner, DocumentRow.status.in_(("done", "needs_review"))
        )
        if not args.all:
            query = query.where(
                ~select(ChunkRow.id).where(ChunkRow.document_id == DocumentRow.id).exists()
            )
        for document in session.scalars(query.order_by(DocumentRow.received_seq)):
            n = reindex_document(session, document, embedder)
            documents += n > 0
            chunks += n
        session.commit()
    print(f"indexed {documents} documents ({chunks} chunks) for owner {args.owner!r}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
