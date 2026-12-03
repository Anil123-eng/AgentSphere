-- Assessment 08: ensure model_providers.slug column exists.
ALTER TABLE model_providers
  ADD COLUMN IF NOT EXISTS slug text;

-- Backfill slugs for any existing rows missing one.
UPDATE model_providers
SET slug = lower(regexp_replace(name, '[^a-z0-9]+', '-', 'g'))
WHERE slug IS NULL OR slug = '';

ALTER TABLE model_providers
  ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS model_providers_organization_id_slug_uidx
  ON model_providers (organization_id, slug);
