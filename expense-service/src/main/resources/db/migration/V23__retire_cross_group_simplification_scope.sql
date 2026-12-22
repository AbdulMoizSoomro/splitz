-- Netting across groups is gone because its plans were wrong (ADR 0006). Every group now settles its
-- own debts only, which is what INTRA_GROUP always meant.
--
-- The column stays, unmapped. Its default covers new rows, and a build from before this change can
-- still start against this database: ddl-auto=validate fails on a missing column, not an extra one.
UPDATE group_simplification_settings
SET simplification_scope = 'INTRA_GROUP'
WHERE simplification_scope = 'CROSS_GROUP';
