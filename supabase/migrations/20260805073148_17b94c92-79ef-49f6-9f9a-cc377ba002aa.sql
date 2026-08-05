CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  file_type text NOT NULL,
  byte_size bigint NOT NULL DEFAULT 0,
  char_count integer NOT NULL DEFAULT 0,
  chunk_count integer NOT NULL DEFAULT 0,
  namespace text NOT NULL DEFAULT 'docs-v1',
  embedding_model text NOT NULL DEFAULT 'openai/text-embedding-3-small',
  status text NOT NULL DEFAULT 'ready',
  error_message text,
  ingested_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO anon, authenticated;
GRANT ALL ON public.documents TO service_role;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Documents are openly readable" ON public.documents FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Documents are openly writable" ON public.documents FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Documents are openly updatable" ON public.documents FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Documents are openly deletable" ON public.documents FOR DELETE TO anon, authenticated USING (true);

CREATE TABLE public.document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  source text NOT NULL,
  chunk_index integer NOT NULL,
  total_chunks integer NOT NULL,
  namespace text NOT NULL DEFAULT 'docs-v1',
  content text NOT NULL,
  embedding vector(1536) NOT NULL,
  ingested_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_chunks TO anon, authenticated;
GRANT ALL ON public.document_chunks TO service_role;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Chunks are openly readable" ON public.document_chunks FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Chunks are openly writable" ON public.document_chunks FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Chunks are openly deletable" ON public.document_chunks FOR DELETE TO anon, authenticated USING (true);

CREATE INDEX document_chunks_embedding_idx ON public.document_chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX document_chunks_document_id_idx ON public.document_chunks (document_id);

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
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.document_id, c.source, c.chunk_index, c.total_chunks, c.content,
         1 - (c.embedding <=> query_embedding) AS similarity
  FROM public.document_chunks c
  WHERE c.namespace = filter_namespace
  ORDER BY c.embedding <=> query_embedding
  LIMIT match_count;
$$;

GRANT EXECUTE ON FUNCTION public.match_document_chunks(vector, integer, text) TO anon, authenticated, service_role;