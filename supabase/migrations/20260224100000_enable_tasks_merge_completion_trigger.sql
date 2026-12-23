-- Ensure the merge completion trigger is enabled (e.g. after it was disabled manually).
-- Only the table owner can enable triggers; migrations run with sufficient privileges.

ALTER TABLE public.tasks ENABLE TRIGGER tasks_merge_completion_trigger;
