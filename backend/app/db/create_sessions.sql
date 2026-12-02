CREATE TABLE IF NOT EXISTS sessions (
    token_hash BINARY(32) NOT NULL,
    user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    device_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,

    PRIMARY KEY (token_hash),
    KEY sessions_user_device_index (user_id, device_id),
    KEY sessions_expires_index (expires_at),

    CONSTRAINT sessions_device_fk
        FOREIGN KEY (device_id) REFERENCES devices (device_id)
        ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
