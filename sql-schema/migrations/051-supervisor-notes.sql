-- 051: Supervisors' performance notes are hidden from Team Leads (Michael, Jan 2027).
--
-- written_by_supervisor: the writer's role when the note was written, so promoting a lead
-- doesn't hide the notes they wrote as one. NULL = written before this column existed: it
-- goes by the writer's role now, and a writer whose account is gone counts as a supervisor.
-- The rule is BY_SUPERVISOR in server/utils/performanceNotes.ts.
--
-- Additive: one empty column. No note is changed. docs/PTO-AND-REQUESTS.md
ALTER TABLE performance_notes ADD COLUMN IF NOT EXISTS written_by_supervisor boolean;
