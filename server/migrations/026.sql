CREATE TABLE facilitator_profiles (
 user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 instructor_id INT UNSIGNED NOT NULL UNIQUE,
 email VARCHAR(254) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 password_hash VARCHAR(255) CHARACTER SET ascii NOT NULL,
 credential_revision INT UNSIGNED NOT NULL DEFAULT 1,
 suspended BOOLEAN NOT NULL DEFAULT FALSE,
 CHECK (suspended IN (0,1)),
 FOREIGN KEY (user_id) REFERENCES identity_users(id),
 FOREIGN KEY (instructor_id) REFERENCES instructors(id)
) ENGINE=InnoDB;

CREATE TABLE facilitator_assignments (
 user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 activity_id INT UNSIGNED NOT NULL,
 enabled BOOLEAN NOT NULL,
 revision INT UNSIGNED NOT NULL DEFAULT 1,
 PRIMARY KEY (user_id,activity_id),
 CHECK (enabled IN (0,1)),
 FOREIGN KEY (user_id) REFERENCES facilitator_profiles(user_id),
 FOREIGN KEY (activity_id) REFERENCES activities(id)
) ENGINE=InnoDB;

CREATE TABLE facilitator_owners (
 user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 can_delegate BOOLEAN NOT NULL DEFAULT FALSE,
 revision INT UNSIGNED NOT NULL DEFAULT 1,
 CHECK (can_delegate IN (0,1)),
 FOREIGN KEY (user_id) REFERENCES identity_users(id)
) ENGINE=InnoDB;

CREATE TABLE facilitator_keys (
 credential_id VARBINARY(1024) PRIMARY KEY,
 user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 public_key BLOB NOT NULL,
 sign_count BIGINT UNSIGNED NOT NULL,
 revoked_at BIGINT NULL,
 FOREIGN KEY (user_id) REFERENCES facilitator_owners(user_id)
) ENGINE=InnoDB;

CREATE TABLE facilitator_sessions (
 digest BINARY(32) PRIMARY KEY,
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 kind ENUM('personal','owner') NOT NULL,
 revision INT UNSIGNED NOT NULL,
 emergency_epoch BIGINT UNSIGNED NOT NULL,
 verified_at BIGINT NULL,
 browser_binding BINARY(32) NULL,
 authority_proof BINARY(32) NULL,
 crm_binding BINARY(32) NULL,
 expires_at BIGINT NOT NULL,
 revoked_at BIGINT NULL,
 INDEX (user_id,kind,revoked_at),
 CHECK ((kind='owner')=(verified_at IS NOT NULL)),
 FOREIGN KEY (user_id) REFERENCES identity_users(id)
) ENGINE=InnoDB;

CREATE TABLE facilitator_challenges (
 digest BINARY(32) PRIMARY KEY,
 user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 emergency_epoch BIGINT UNSIGNED NOT NULL,
 purpose ENUM('enroll','register','verify') NOT NULL,
 binding BINARY(32) NULL,
 crm_binding BINARY(32) NULL,
 revision INT UNSIGNED NOT NULL,
 expires_at BIGINT NOT NULL,
 consumed_at BIGINT NULL,
 INDEX (user_id,consumed_at),
 FOREIGN KEY (user_id) REFERENCES facilitator_owners(user_id)
) ENGINE=InnoDB;

CREATE TABLE facilitator_delegations (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 session_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 activity_id INT UNSIGNED NOT NULL,
 assignment_revision INT UNSIGNED NOT NULL,
 expires_at BIGINT NOT NULL,
 revoked_at BIGINT NULL,
 FOREIGN KEY (session_id) REFERENCES facilitator_sessions(id),
 FOREIGN KEY (user_id,activity_id) REFERENCES facilitator_assignments(user_id,activity_id)
) ENGINE=InnoDB;

CREATE TABLE facilitator_events (
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 effective_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 activity_id INT UNSIGNED NULL,
 delegation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 event VARCHAR(48) CHARACTER SET ascii NOT NULL,
 authority_method ENUM('human_confirmation') NULL,
 evidence_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
 CHECK ((authority_method IS NULL)=(evidence_id IS NULL)),
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (actor_id) REFERENCES identity_users(id),
 FOREIGN KEY (effective_id) REFERENCES identity_users(id),
 FOREIGN KEY (activity_id) REFERENCES activities(id),
 FOREIGN KEY (delegation_id) REFERENCES facilitator_delegations(id)
) ENGINE=InnoDB;
