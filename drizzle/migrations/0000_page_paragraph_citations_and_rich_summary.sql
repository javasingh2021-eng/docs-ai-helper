ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS rich_summary text,
  ADD COLUMN IF NOT EXISTS section_summaries jsonb,
  ADD COLUMN IF NOT EXISTS key_takeaways jsonb,
  ADD COLUMN IF NOT EXISTS key_terms jsonb;

ALTER TABLE public.document_chunks
  ADD COLUMN IF NOT EXISTS page_number integer,
  ADD COLUMN IF NOT EXISTS paragraph_number integer,
  ADD COLUMN IF NOT EXISTS section_title text;

DROP FUNCTION IF EXISTS public.match_document_chunks_filtered(text, integer, text, text[]);
DROP FUNCTION IF EXISTS public.match_document_chunks(vector(1536), integer, text);
DROP FUNCTION IF EXISTS public.match_document_chunks(text, integer, text);

CREATE FUNCTION public.match_document_chunks_filtered(
  query_embedding text,
  match_count integer DEFAULT 5,
  filter_namespace text DEFAULT 'docs-v1',
  filter_tags text[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  document_id uuid,
  source text,
  content text,
  chunk_index integer,
  total_chunks integer,
  page_number integer,
  paragraph_number integer,
  section_title text,
  similarity real
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT c.id,
         c.document_id,
         c.source,
         c.content,
         c.chunk_index,
         c.total_chunks,
         c.page_number,
         c.paragraph_number,
         c.section_title,
         (1 - (c.embedding <=> query_embedding::public.vector))::real AS similarity
  FROM public.document_chunks c
  JOIN public.documents d ON d.id = c.document_id
  WHERE c.namespace = filter_namespace
    AND (filter_tags IS NULL OR array_length(filter_tags, 1) IS NULL OR d.tags && filter_tags)
  ORDER BY c.embedding <=> query_embedding::public.vector
  LIMIT match_count;
$$;

GRANT EXECUTE ON FUNCTION public.match_document_chunks_filtered(text, integer, text, text[]) TO anon, authenticated, service_role;

CREATE FUNCTION public.match_document_chunks(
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
  page_number integer,
  paragraph_number integer,
  section_title text,
  similarity double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT c.id, c.document_id, c.source, c.chunk_index, c.total_chunks, c.content,
         c.page_number, c.paragraph_number, c.section_title,
         1 - (c.embedding <=> query_embedding) AS similarity
  FROM public.document_chunks c
  WHERE c.namespace = filter_namespace
  ORDER BY c.embedding <=> query_embedding
  LIMIT match_count;
$$;

GRANT EXECUTE ON FUNCTION public.match_document_chunks(vector(1536), integer, text) TO anon, authenticated, service_role;