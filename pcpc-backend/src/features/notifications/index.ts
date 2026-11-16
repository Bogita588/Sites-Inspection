export { createNotificationsRouter } from './notifications.routes.js';
// For features whose changes people must hear about: call inside the change's own transaction.
export { notifyInstruction } from './notifications.service.js';
export type { InstructionNotice } from './notifications.service.js';
// Sends the queued emails; started once by the server.
export { startDeliveryWorker } from './notifications.delivery.js';
