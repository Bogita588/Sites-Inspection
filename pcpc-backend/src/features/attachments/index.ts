export { createAttachmentsRouter } from './attachments.routes.js';
// For the SIM feature: the files attached to a visit, and the files of the records it has already shown the viewer.
export { countUploadedBy as countAttachmentsUploadedBy, listForEntity as listAttachmentsFor, listForVisibleRecords as listAttachmentsForVisibleRecords, paperPageSummaries, photosForPdf } from './attachments.service.js';
export type { PdfImage } from './attachments.images.js';
