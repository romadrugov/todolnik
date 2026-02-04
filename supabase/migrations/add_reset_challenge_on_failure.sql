-- Migration: Add reset_challenge_on_failure column to habits table
-- Date: 2026-01-21
-- Description: Adds a new boolean column to track whether challenge should reset on failure

-- Add the new column
ALTER TABLE habits 
ADD COLUMN IF NOT EXISTS reset_challenge_on_failure BOOLEAN DEFAULT FALSE;

-- Add comment to explain the column
COMMENT ON COLUMN habits.reset_challenge_on_failure IS 'If true, challenge counter resets to 1 when habit is failed (missed for do habits, slipped for avoid habits)';
