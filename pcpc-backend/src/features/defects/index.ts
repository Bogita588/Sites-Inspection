export { createDefectsRouter } from './defects.routes.js';
// For the SIM feature: raise defects on a visit's page, list and count them, and link them to instructions.
export { countDefectsByVisit, createDefect, linkDefectToInstruction, listDefects } from './defects.service.js';
