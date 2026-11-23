export { createAccessLinksRouter } from './access-links.routes.js';
// For the server: lets the email worker reach people who have never signed in, through a link in the email.
export { provideEmailLink } from './access-links.service.js';
