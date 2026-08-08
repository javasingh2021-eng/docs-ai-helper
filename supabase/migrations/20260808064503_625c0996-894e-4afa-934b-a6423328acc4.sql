ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS summary text,
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS content_hash text;

CREATE UNIQUE INDEX IF NOT EXISTS documents_namespace_hash_idx
  ON public.documents (namespace, content_hash) WHERE content_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.query_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL,
  rewritten_query text,
  answered boolean NOT NULL DEFAULT false,
  top_similarity real,
  confidence text,
  source_count integer NOT NULL DEFAULT 0,
  mode text NOT NULL DEFAULT 'builtin',
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.query_log TO anon;
GRANT SELECT, INSERT ON public.query_log TO authenticated;
GRANT ALL ON public.query_log TO service_role;
ALTER TABLE public.query_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "query_log readable" ON public.query_log FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.answer_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id text,
  message_id text NOT NULL,
  question text,
  answer text,
  rating smallint NOT NULL CHECK (rating IN (-1, 1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id)
);

GRANT SELECT ON public.answer_feedback TO anon;
GRANT SELECT, INSERT, UPDATE ON public.answer_feedback TO authenticated;
GRANT ALL ON public.answer_feedback TO service_role;
ALTER TABLE public.answer_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "feedback readable" ON public.answer_feedback FOR SELECT TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION public.match_document_chunks_filtered(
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
         (1 - (c.embedding <=> query_embedding::public.vector))::real AS similarity
  FROM public.document_chunks c
  JOIN public.documents d ON d.id = c.document_id
  WHERE c.namespace = filter_namespace
    AND (filter_tags IS NULL OR array_length(filter_tags, 1) IS NULL OR d.tags && filter_tags)
  ORDER BY c.embedding <=> query_embedding::public.vector
  LIMIT match_count;
$$;

GRANT EXECUTE ON FUNCTION public.match_document_chunks_filtered(text, integer, text, text[]) TO anon, authenticated, service_role;