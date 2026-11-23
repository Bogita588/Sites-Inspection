export { createSettingsRouter } from './settings.routes.js';
// For other features (notifications): is email switched on?
export { isEmailEnabled } from './settings.service.js';
// For the alerts: the platform's alert switches and numbers.
export { getAlertSettings } from './settings.service.js';
export { ALERT_UNITS } from './settings.alerts.js';
export type { AlertSettings } from './settings.alerts.js';
