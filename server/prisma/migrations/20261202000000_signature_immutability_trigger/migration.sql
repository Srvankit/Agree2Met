-- Enforce immutability of recorded electronic signature rows
CREATE OR REPLACE FUNCTION prevent_signature_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Recorded signatures are immutable and cannot be modified.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_signature_update ON signatures;
CREATE TRIGGER trg_prevent_signature_update
BEFORE UPDATE ON signatures
FOR EACH ROW
EXECUTE FUNCTION prevent_signature_mutation();
