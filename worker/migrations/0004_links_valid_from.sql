-- Cancelling one person's settings links.
--
-- A settings link is signed, not stored, so there is no row to delete when one
-- has been forwarded to the wrong person. Setting this to a moment makes the
-- service refuse every settings link that subscriber was sent before it.
-- Unsubscribe links are not affected: leaving must always work.
--
-- Additive and nullable. The Worker runs correctly before and after this has
-- been applied; empty means no link is cancelled.

ALTER TABLE email_subscribers ADD COLUMN links_valid_from TEXT;
