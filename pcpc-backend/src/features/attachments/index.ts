export { createAttachmentsRouter } from './attachments.routes.js';
// For the SIM feature: the files attached to a visit, and the files of the records it has already shown the viewer.
export { confirm as confirmAttachment, register as registerAttachment, countUploadedBy as countAttachmentsUploadedBy, filesForLink as attachmentFilesForLink, listForEntity as listAttachmentsFor, listForVisibleRecords as listAttachmentsForVisibleRecords, paperPageSummaries, photosForPdf } from './attachments.service.js';
export type { PdfImage } from './attachments.images.js';
export { registerBody as registerAttachmentBody } from './attachments.validation.js';
export type { RegisterInput as RegisterAttachmentInput } from './attachments.validation.js';
export { startPurgeSweep, purgeExpired as purgeExpiredAttachments } from './attachments.service.js';
