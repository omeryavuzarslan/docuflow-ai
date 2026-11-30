import { useQuery } from "@tanstack/react-query";

import { apiOwner } from "../api/client";

/** The original PDF of a document, as bytes for the viewer (needs the owner header). */
export function useDocumentFile(id: string | null) {
  return useQuery({
    queryKey: ["document-file", id],
    enabled: !!id,
    queryFn: async () => {
      const response = await fetch(`/api/documents/${id}/file`, { headers: { "X-Owner-Id": apiOwner() } });
      if (!response.ok) throw new Error("file not available");
      return new Uint8Array(await response.arrayBuffer());
    },
    staleTime: Infinity,
  });
}
