CREATE TABLE notification_push_subscriptions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 pilot CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 generation CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 person_id INT UNSIGNED NOT NULL,
 installation BINARY(32) NOT NULL UNIQUE,
 endpoint_hash BINARY(32) NOT NULL UNIQUE,
 session_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 sealed VARBINARY(4096) NOT NULL,
 created_at BIGINT NOT NULL,
 expires_at BIGINT NOT NULL,
 INDEX push_person(person_id),
 INDEX push_expiry(expires_at),
 FOREIGN KEY(user_id) REFERENCES identity_users(id),
 CHECK(expires_at>created_at)
) ENGINE=InnoDB;

CREATE TABLE notification_push_jobs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 message_id BIGINT UNSIGNED NOT NULL,
 person_id INT UNSIGNED NOT NULL,
 subscription_id BIGINT UNSIGNED NOT NULL,
 due_at BIGINT NOT NULL,
 expires_at BIGINT NOT NULL,
 attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
 state ENUM('ready','uncertain','accepted','discarded') NOT NULL DEFAULT 'ready',
 UNIQUE KEY push_once(message_id,subscription_id),
 INDEX push_due(state,due_at),
 FOREIGN KEY(message_id,person_id) REFERENCES notification_pilot_recipients(message_id,person_id) ON DELETE CASCADE,
 FOREIGN KEY(subscription_id) REFERENCES notification_push_subscriptions(id) ON DELETE CASCADE,
 CHECK(attempts<=3)
) ENGINE=InnoDB;

CREATE TRIGGER notification_push_link_update AFTER UPDATE ON education_person_links FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE user_id=OLD.user_id AND (NEW.enabled=0 OR NEW.person_id<>OLD.person_id OR NEW.user_id<>OLD.user_id);
CREATE TRIGGER notification_push_link_delete AFTER DELETE ON education_person_links FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE user_id=OLD.user_id;
CREATE TRIGGER notification_push_person AFTER UPDATE ON people FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE person_id=OLD.id AND (NEW.activo=0);
CREATE TRIGGER notification_push_identity AFTER UPDATE ON identity_users FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE user_id=OLD.id AND (NEW.status<>'enabled');
CREATE TRIGGER notification_push_role_add AFTER INSERT ON identity_user_roles FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE user_id=NEW.user_id AND (NEW.role<>'participant');
CREATE TRIGGER notification_push_role_delete AFTER DELETE ON identity_user_roles FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE user_id=OLD.user_id;
CREATE TRIGGER notification_push_role_change AFTER UPDATE ON identity_user_roles FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE user_id=OLD.user_id AND (NEW.user_id<>OLD.user_id OR NEW.role<>OLD.role);
CREATE TRIGGER notification_push_google_delete AFTER DELETE ON identity_external_accounts FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE user_id=OLD.user_id AND (OLD.provider='google');
CREATE TRIGGER notification_push_google_update AFTER UPDATE ON identity_external_accounts FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE user_id=OLD.user_id AND (OLD.provider='google' AND (NEW.provider<>OLD.provider OR NEW.user_id<>OLD.user_id OR BINARY NEW.subject<>BINARY OLD.subject));
CREATE TRIGGER notification_push_instructor AFTER INSERT ON identity_instructor_links FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE user_id=NEW.user_id;
CREATE TRIGGER notification_push_portal AFTER UPDATE ON portal_access_state FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE 1=1 AND (NEW.enabled=0 OR NEW.emergency_epoch<>OLD.emergency_epoch OR NEW.pilot_sealed=0);
CREATE TRIGGER notification_push_session AFTER UPDATE ON identity_sessions FOR EACH ROW
 DELETE FROM notification_push_subscriptions WHERE session_hash=OLD.token_hash AND (OLD.application='participant' AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL);
