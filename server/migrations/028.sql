CREATE TABLE learning_classes (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 activity_id INT UNSIGNED NOT NULL,
 number INT UNSIGNED NOT NULL,
 revision INT UNSIGNED NOT NULL DEFAULT 1,
 draft JSON NOT NULL,
 version_count INT UNSIGNED NOT NULL DEFAULT 0,
 published_version INT UNSIGNED NULL,
 deleted BOOLEAN NOT NULL DEFAULT FALSE,
 blocked BOOLEAN NOT NULL DEFAULT FALSE,
 UNIQUE(activity_id,number),
 FOREIGN KEY(activity_id) REFERENCES activities(id) ON DELETE RESTRICT,
 CHECK(number>0 AND revision>0),
 CHECK(JSON_TYPE(draft)='OBJECT'),
 CHECK(deleted IN (0,1) AND blocked IN (0,1)),
 CHECK(published_version IS NULL OR (deleted=0 AND blocked=0))
) ENGINE=InnoDB;
CREATE TABLE learning_versions (
 class_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 version INT UNSIGNED NOT NULL,
 content JSON NOT NULL,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(class_id,version),
 FOREIGN KEY(class_id) REFERENCES learning_classes(id) ON DELETE RESTRICT,
 CHECK(version>0), CHECK(JSON_TYPE(content)='OBJECT')
) ENGINE=InnoDB;
ALTER TABLE learning_classes ADD CONSTRAINT fk_learning_publication
 FOREIGN KEY(id,published_version) REFERENCES learning_versions(class_id,version) ON DELETE RESTRICT;
CREATE TRIGGER learning_versions_no_update BEFORE UPDATE ON learning_versions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Learning versions are immutable';
CREATE TRIGGER learning_versions_no_delete BEFORE DELETE ON learning_versions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Learning versions are retained';
CREATE TABLE learning_operations (
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 context_hash BINARY(32) NOT NULL,
 request_hash BINARY(32) NOT NULL,
 result_json JSON NOT NULL,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(actor_id) REFERENCES identity_users(id),
 CHECK(JSON_TYPE(result_json)='ARRAY')
) ENGINE=InnoDB;
CREATE TABLE learning_events (
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 class_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 effective_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 activity_id INT UNSIGNED NOT NULL,
 delegation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 action VARCHAR(20) CHARACTER SET ascii NOT NULL,
 revision INT UNSIGNED NOT NULL,
 effect_json JSON NOT NULL,
 PRIMARY KEY(operation_id,class_id), INDEX(class_id,revision),
 FOREIGN KEY(operation_id) REFERENCES learning_operations(operation_id),
 FOREIGN KEY(class_id) REFERENCES learning_classes(id),
 FOREIGN KEY(actor_id) REFERENCES identity_users(id),
 FOREIGN KEY(effective_id) REFERENCES identity_users(id),
 FOREIGN KEY(activity_id) REFERENCES activities(id),
 FOREIGN KEY(delegation_id) REFERENCES facilitator_delegations(id),
 CHECK(JSON_TYPE(effect_json)='OBJECT')
) ENGINE=InnoDB;
