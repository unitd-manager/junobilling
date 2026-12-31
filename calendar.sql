-- Online Booking + Calendar module
-- Step 1 database changes
-- Date: 2026-12-30

CREATE TABLE IF NOT EXISTS services (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  duration_minutes INT UNSIGNED NOT NULL,
  price DECIMAL(10,2) NOT NULL DEFAULT 0,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS staff_services (
  staff_id INT UNSIGNED NOT NULL,
  service_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (staff_id, service_id),
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS staff_availability (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  staff_id INT UNSIGNED NOT NULL,
  day_of_week TINYINT UNSIGNED NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  INDEX (staff_id, day_of_week)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS staff_blocks (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  staff_id INT UNSIGNED NOT NULL,
  from_datetime DATETIME NOT NULL,
  to_datetime DATETIME NOT NULL,
  reason VARCHAR(255),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  INDEX (staff_id, from_datetime, to_datetime)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rooms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  capacity INT UNSIGNED NOT NULL DEFAULT 5,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO rooms (name, capacity, status)
VALUES ('Room 1', 5, 'active'), ('Room 2', 5, 'active')
ON DUPLICATE KEY UPDATE
  capacity = VALUES(capacity),
  status = VALUES(status);

ALTER TABLE appointments
  ADD COLUMN service_id INT UNSIGNED NULL AFTER staff_id,
  ADD COLUMN room_id INT UNSIGNED NULL AFTER service_id,
  ADD CONSTRAINT fk_appointments_service
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_appointments_room
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL;

-- 2026-12-30, Step 3, add walk-in flag for appointments.
ALTER TABLE appointments
  ADD COLUMN is_walk_in TINYINT(1) NOT NULL DEFAULT 0 AFTER room_id;

-- 2026-12-30, Step 4, store the configurable staff limit per booking slot.
CREATE TABLE IF NOT EXISTS booking_settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

INSERT INTO booking_settings (setting_key, setting_value)
VALUES ('staff_limit_per_slot', '1')
ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key);

ALTER TABLE appointments
  ADD COLUMN source ENUM('internal','public') NOT NULL DEFAULT 'internal' AFTER is_walk_in;

-- 2026-12-31, Step 1, add employee designation.
ALTER TABLE staff
  ADD COLUMN designation VARCHAR(100) NULL AFTER department;

-- 2026-12-31, Required follow-up, add every staff column missing from the live schema.
-- Run this block once. It is appended separately so the earlier SQL log remains unchanged.
ALTER TABLE staff
  ADD COLUMN designation VARCHAR(100) NULL AFTER department;

-- 2026-12-31, Execute on local crm_db, add the currently missing staff form column.
ALTER TABLE staff
  ADD COLUMN designation VARCHAR(100) NULL AFTER department;
