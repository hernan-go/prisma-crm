ALTER TABLE facilitator_sessions
  ADD COLUMN resume_digest BINARY(32) NULL,
  ADD CONSTRAINT chk_facilitator_personal_resume
    CHECK (resume_digest IS NULL OR kind='personal');
