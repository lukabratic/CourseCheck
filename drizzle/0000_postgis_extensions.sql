-- Enable PostGIS for geographic radius searches, map bounds, and course geometries
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Example PostGIS index to apply after running `npm run db:push`:
-- ALTER TABLE race_series
--   ADD COLUMN IF NOT EXISTS location geography(Point, 4326)
--   GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography) STORED;
-- CREATE INDEX IF NOT EXISTS race_series_location_gist_idx ON race_series USING GIST (location);
