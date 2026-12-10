CREATE TABLE carteira_accounts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NULL,
  role ENUM('member', 'admin') NOT NULL,
  password_hash VARCHAR(200) NULL,
  UNIQUE KEY carteira_account_member (member_id),
  CONSTRAINT carteira_account_member_fk FOREIGN KEY (member_id) REFERENCES Associados (linha_planilha),
  CONSTRAINT carteira_account_role_check CHECK (
    (role = 'member' AND member_id IS NOT NULL)
    OR (role = 'admin' AND member_id IS NULL AND password_hash IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE carteira_emails (
  email VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  account_id INT UNSIGNED NOT NULL,
  state ENUM('pending', 'verified') NOT NULL,
  UNIQUE KEY carteira_account_email_state (account_id, state),
  CONSTRAINT carteira_email_account_fk FOREIGN KEY (account_id) REFERENCES carteira_accounts (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE carteira_codes (
  email_hash BINARY(32) NOT NULL PRIMARY KEY,
  code_hash BINARY(32) NOT NULL,
  account_id INT UNSIGNED NULL,
  attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NOT NULL,
  used_at DATETIME(3) NULL,
  KEY carteira_code_expiry (expires_at),
  CONSTRAINT carteira_code_account_fk FOREIGN KEY (account_id) REFERENCES carteira_accounts (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE carteira_sessions (
  token_hash BINARY(32) NOT NULL PRIMARY KEY,
  account_id INT UNSIGNED NOT NULL,
  auth_method ENUM('email_code', 'password') NOT NULL DEFAULT 'password',
  csrf_token CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  KEY carteira_session_expiry (expires_at),
  CONSTRAINT carteira_session_account_fk FOREIGN KEY (account_id) REFERENCES carteira_accounts (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE carteira_rate_limits (
  bucket BINARY(32) NOT NULL PRIMARY KEY,
  attempts INT UNSIGNED NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  KEY carteira_rate_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE carteira_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_id INT UNSIGNED NOT NULL,
  member_id INT UNSIGNED NOT NULL,
  action ENUM('EMAIL_PENDING', 'CPF_UPDATE', 'PHOTO_UPDATE', 'PASSWORD_RESET') NOT NULL,
  occurred_at DATETIME(3) NOT NULL,
  CONSTRAINT carteira_audit_actor_fk FOREIGN KEY (actor_id) REFERENCES carteira_accounts (id),
  CONSTRAINT carteira_audit_member_fk FOREIGN KEY (member_id) REFERENCES Associados (linha_planilha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
