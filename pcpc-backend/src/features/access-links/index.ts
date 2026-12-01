export { createAccessLinksRouter } from './access-links.routes.js';
// For the server: lets the email worker reach people who have never signed in, through a link in the email.
export { provideEmailLink } from './access-links.service.js';
// For the emails a person prepares in their own mail app: a link for one contact, and withdrawing the ones a newer email replaced.
export { createContactLink, withdrawLinks } from './access-links.service.js';
// For guest pages: the same token, code and pass handling, so the two kinds of link are secured identically.
export { hashCode, hashToken, looksLikeToken, newCode, newToken, readPass, sameText, signPass } from './access-links.token.js';
