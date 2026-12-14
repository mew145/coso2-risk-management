-- Inmutabilidad a nivel de BD para audit_logs (tamper-evidence).
-- UPDATE: prohibido siempre. DELETE: prohibido para eslabones encadenados (seq IS NOT NULL);
-- se permite borrar SOLO el ruido de sesión (seq IS NULL) para la retención.

CREATE OR REPLACE FUNCTION audit_logs_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'audit_logs es inmutable: UPDATE no permitido';
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.seq IS NOT NULL THEN
      RAISE EXCEPTION 'audit_logs: no se puede borrar un eslabon encadenado (seq=%)', OLD.seq;
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs;
CREATE TRIGGER audit_logs_no_update
  BEFORE UPDATE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();

DROP TRIGGER IF EXISTS audit_logs_no_delete ON audit_logs;
CREATE TRIGGER audit_logs_no_delete
  BEFORE DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();
