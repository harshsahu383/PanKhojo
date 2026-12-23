CREATE TABLE IF NOT EXISTS completed_exports (
  request_id BIGINT UNSIGNED PRIMARY KEY,
  request_number VARCHAR(30) NOT NULL UNIQUE,
  archived_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS export_downloads (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  admin_id BIGINT UNSIGNED NOT NULL,
  report VARCHAR(24) NOT NULL,
  downloaded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS customer_feedback (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  request_id BIGINT UNSIGNED UNIQUE,
  token_hash BINARY(32) UNIQUE,
  expires_at DATETIME(3),
  display_name VARCHAR(60),
  feedback VARCHAR(500),
  consent BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at DATETIME(3),
  published_at DATETIME(3),
  reviewed_by BIGINT UNSIGNED,
  INDEX (published_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS checkout_reminders (
  email VARCHAR(255) PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  consented_at DATETIME(3) NOT NULL,
  due_at DATETIME(3) NOT NULL,
  state ENUM('waiting','sending','sent','suppressed') NOT NULL DEFAULT 'waiting',
  sent_at DATETIME(3),
  INDEX(state, due_at)
) ENGINE=InnoDB;
