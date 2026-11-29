CREATE TABLE payment_creation_operations (
  operation_id CHAR(36) NOT NULL PRIMARY KEY,
  owner_kind ENUM('identity','legacy') NOT NULL,
  owner_ref VARCHAR(64) NOT NULL,
  status ENUM('confirmed','cancelled') NOT NULL,
  canonical_version TINYINT UNSIGNED NULL,
  request_hash CHAR(64) NULL,
  original_payment_id INT UNSIGNED NULL,
  resolved_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT payment_operation_terminal CHECK (
    (status = 'confirmed' AND canonical_version IS NOT NULL AND canonical_version = 1
      AND request_hash IS NOT NULL AND REGEXP_LIKE(request_hash, '^[0-9a-f]{64}$', 'c')
      AND original_payment_id IS NOT NULL AND original_payment_id > 0)
    OR (status = 'cancelled' AND canonical_version IS NULL
      AND request_hash IS NULL AND original_payment_id IS NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin;
