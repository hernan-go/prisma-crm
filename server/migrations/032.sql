CREATE TABLE notification_pilot_control (
 id TINYINT UNSIGNED PRIMARY KEY,
 secret BINARY(32) NOT NULL,
 CHECK(id=1)
) ENGINE=InnoDB;
INSERT INTO notification_pilot_control VALUES(1,RANDOM_BYTES(32));

CREATE TABLE notification_pilot_messages (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 pilot CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 effective_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 activity_id INT UNSIGNED NOT NULL,
 title TEXT CHARACTER SET utf8mb4 NOT NULL,
 message TEXT CHARACTER SET utf8mb4 NOT NULL,
 issued_at BIGINT NOT NULL,
 INDEX notification_profile(pilot,effective_id,id),
 INDEX notification_expiry(issued_at)
) ENGINE=InnoDB;

CREATE TABLE notification_pilot_groups (
 message_id BIGINT UNSIGNED NOT NULL,
 schedule_id INT UNSIGNED NOT NULL,
 PRIMARY KEY(message_id,schedule_id),
 FOREIGN KEY(message_id) REFERENCES notification_pilot_messages(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notification_pilot_recipients (
 message_id BIGINT UNSIGNED NOT NULL,
 person_id INT UNSIGNED NOT NULL,
 opened_at BIGINT NULL,
 PRIMARY KEY(message_id,person_id),
 INDEX notification_person(person_id,message_id),
 FOREIGN KEY(message_id) REFERENCES notification_pilot_messages(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notification_pilot_grants (
 message_id BIGINT UNSIGNED NOT NULL,
 person_id INT UNSIGNED NOT NULL,
 schedule_id INT UNSIGNED NOT NULL,
 slot_id INT UNSIGNED NOT NULL,
 membership_id INT UNSIGNED NOT NULL,
 activity_id INT UNSIGNED NOT NULL,
 offering_id INT UNSIGNED NOT NULL,
 PRIMARY KEY(message_id,person_id,schedule_id),
 FOREIGN KEY(message_id,person_id) REFERENCES notification_pilot_recipients(message_id,person_id) ON DELETE CASCADE,
 FOREIGN KEY(slot_id) REFERENCES enrollment_slots(id) ON DELETE CASCADE,
 FOREIGN KEY(membership_id) REFERENCES period_memberships(id) ON DELETE CASCADE,
 INDEX notification_person_grants(person_id),
 INDEX notification_activity_grants(activity_id),
 INDEX notification_offering_grants(offering_id),
 INDEX notification_schedule_grants(schedule_id)
) ENGINE=InnoDB;

CREATE TRIGGER notification_revoke_person AFTER UPDATE ON people FOR EACH ROW
 DELETE FROM notification_pilot_grants WHERE person_id=OLD.id AND OLD.activo=1 AND NEW.activo=0;
CREATE TRIGGER notification_revoke_activity AFTER UPDATE ON activities FOR EACH ROW
 DELETE FROM notification_pilot_grants WHERE activity_id=OLD.id AND OLD.active=1 AND NEW.active=0;
CREATE TRIGGER notification_revoke_offering AFTER UPDATE ON period_activities FOR EACH ROW
 DELETE FROM notification_pilot_grants WHERE offering_id=OLD.id AND OLD.active=1 AND NEW.active=0;
CREATE TRIGGER notification_revoke_schedule AFTER UPDATE ON activity_schedules FOR EACH ROW
 DELETE FROM notification_pilot_grants WHERE schedule_id=OLD.id AND OLD.active=1 AND NEW.active=0;
