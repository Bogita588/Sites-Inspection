export { createObservationsRouter } from './observations.routes.js';
// For the SIM feature: record observations on a visit's page, list them, and count them per visit.
export { countObservationsByVisit, createObservation, listObservations } from './observations.service.js';
