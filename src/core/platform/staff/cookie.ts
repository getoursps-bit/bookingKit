// The staff session cookie's name and life, apart from the login code so the
// proxy can renew the cookie without loading the database or Argon2.

export const SESSION_COOKIE = "bk_admin";
export const SESSION_DAYS = 30;

/** The link of the invitation just made, signed, shown once on the staff page so the owner can send it herself. */
export const INVITE_LINK_COOKIE = "bk_admin_invite";
