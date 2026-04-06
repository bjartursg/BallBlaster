-- Run these in your Supabase SQL editor (Dashboard → SQL Editor → New query)

CREATE TABLE IF NOT EXISTS highscores_1p (
  id         BIGSERIAL PRIMARY KEY,
  username   TEXT        NOT NULL,
  score      INTEGER     NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS highscores_2p (
  id         BIGSERIAL PRIMARY KEY,
  username   TEXT        NOT NULL,
  score      INTEGER     NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Optional: indexes for fast top-10 lookups
CREATE INDEX IF NOT EXISTS highscores_1p_score_idx ON highscores_1p (score DESC);
CREATE INDEX IF NOT EXISTS highscores_2p_score_idx ON highscores_2p (score DESC);
