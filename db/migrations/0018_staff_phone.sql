-- D17: a staff member's own WhatsApp number (E.164), so the login code can be
-- sent there when the authenticator app is not at hand. Optional; the app
-- stays the default second step.
alter table staff add column phone_e164 text;
