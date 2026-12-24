/** Route de l'admin qui relaie une pièce d'un run : image montrée par sa session ou pièce du propriétaire. */
export const runAttachmentPath = (runId: string, attachmentId: string): string =>
  `/admin/api/runs/${runId}/attachments/${attachmentId}`
