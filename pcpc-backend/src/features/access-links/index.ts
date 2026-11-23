export { createAccessLinksRouter } from './access-links.routes.js';
// For the server: lets the email worker reach people who have never signed in, through a link in the email.
export { provideEmailLink } from './access-links.service.js';
// For the emails a person prepares in their own mail app: a link for one contact, and withdrawing the ones a newer email replaced.
export { createContactLink, withdrawLinks } from './access-links.service.js';
