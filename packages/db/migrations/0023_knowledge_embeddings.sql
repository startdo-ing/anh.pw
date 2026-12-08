CREATE TABLE IF NOT EXISTS "knowledge_embeddings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "entity_type" "knowledge_entity_type" NOT NULL,
  "entity_id" uuid NOT NULL,
  "locale" text NOT NULL DEFAULT 'default',
  "chunk_index" integer NOT NULL DEFAULT 0,
  "content_hash" text NOT NULL,
  "title" text NOT NULL DEFAULT '',
  "href" text NOT NULL DEFAULT '',
  "chunk_text" text NOT NULL,
  "embedding" jsonb NOT NULL,
  "dimensions" integer NOT NULL,
  "model" text NOT NULL,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "knowledge_embeddings_chunk_idx"
  ON "knowledge_embeddings" ("entity_type", "entity_id", "locale", "chunk_index");

CREATE INDEX IF NOT EXISTS "knowledge_embeddings_entity_idx"
  ON "knowledge_embeddings" ("entity_type", "entity_id");

CREATE INDEX IF NOT EXISTS "knowledge_embeddings_locale_idx"
  ON "knowledge_embeddings" ("locale");

-- Enable pgvector + HNSW index automatically when pgvector is available on the PostgreSQL server.
DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
  ALTER TABLE "knowledge_embeddings" ADD COLUMN IF NOT EXISTS "embedding_vec" vector(1536);
  CREATE INDEX IF NOT EXISTS "knowledge_embeddings_vec_hnsw_idx"
    ON "knowledge_embeddings" USING hnsw ("embedding_vec" vector_cosine_ops);
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;
