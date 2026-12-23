CREATE TABLE IF NOT EXISTS admin_sessions (
    session_hash BINARY(32) PRIMARY KEY,
    admin_id BIGINT UNSIGNED NOT NULL,
    credential_hash BINARY(32) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    INDEX (expires_at),
    INDEX (admin_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS checkout_sessions (
    session_hash BINARY(32) PRIMARY KEY,
    payment_reference VARCHAR(80) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    INDEX (expires_at)
) ENGINE=InnoDB;
