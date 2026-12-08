CREATE TABLE learning_drive_folders (
  scope_key VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  drive_id VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE learning_pdfs (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  class_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  drive_id VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  filename VARCHAR(240) NOT NULL,
  byte_size INT UNSIGNED NOT NULL,
  sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ready BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (class_id, sha256),
  FOREIGN KEY (class_id) REFERENCES learning_classes(id) ON DELETE RESTRICT,
  CHECK (byte_size BETWEEN 8 AND 10485760),
  CHECK (ready IN (0,1))
) ENGINE=InnoDB;
