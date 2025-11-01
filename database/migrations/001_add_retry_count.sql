-- Migration: Add retry count for job retry logic
-- Created: 2025-01-01

-- Add retry_count column to track number of retry attempts
ALTER TABLE ingestion_jobs
ADD COLUMN retry_count INT DEFAULT 0 NOT NULL AFTER err_msg;

-- Add last_attempted_at to track when job was last attempted
ALTER TABLE ingestion_jobs
ADD COLUMN last_attempted_at TIMESTAMP NULL AFTER retry_count;

-- Add index for efficient querying of failed jobs that can be retried
CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_retry
ON ingestion_jobs(status, retry_count, last_attempted_at);

-- Update existing failed jobs to have retry_count = 0
UPDATE ingestion_jobs
SET retry_count = 0
WHERE status = 'failed' AND retry_count IS NULL;
