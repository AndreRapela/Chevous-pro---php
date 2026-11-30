UPDATE auth_sessions
SET expires_at = DATE_ADD(created_at, INTERVAL 2 HOUR)
WHERE revoked_at IS NULL AND expires_at > DATE_ADD(created_at, INTERVAL 2 HOUR);
