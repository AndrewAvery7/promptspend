-- Forget the connection code of everybody who has confirmed.
--
-- `consent_ip_hash` is evidence that a sign-up was not made up. Clicking the
-- link in the confirmation email is better evidence, so since this migration
-- the Worker clears the code at that moment, and this clears it for those who
-- confirmed earlier. Rows still waiting to be confirmed keep theirs until they
-- confirm or are deleted after seven days.
--
-- Nothing reads the column: limits on abuse count in `rate_limits`. This cannot
-- be undone, and running it twice changes nothing more.

UPDATE email_subscribers SET consent_ip_hash = NULL
 WHERE status <> 'pending' AND confirmed_at IS NOT NULL;
UPDATE launch_subscribers SET consent_ip_hash = NULL
 WHERE status <> 'pending' AND confirmed_at IS NOT NULL;
