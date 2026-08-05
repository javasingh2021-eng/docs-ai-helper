CREATE OR REPLACE FUNCTION public.match_document_chunks(
  query_embedding vector(1536),
  match_count integer DEFAULT 5,
  filter_namespace text DEFAULT 'docs-v1'
)
RETURNS TABLE (
  id uuid,
  document_id uuid,
  source text,
  chunk_index integer,
  total_chunks integer,
  content text,
  similarity double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT c.id, c.document_id, c.source, c.chunk_index, c.total_chunks, c.content,
         1 - (c.embedding <=> query_embedding) AS similarity
  FROM public.document_chunks c
  WHERE c.namespace = filter_namespace
  ORDER BY c.embedding <=> query_embedding
  LIMIT match_count;
$$;