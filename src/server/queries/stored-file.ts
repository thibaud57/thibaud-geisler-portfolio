import "server-only"

export interface StoredFile {
  readonly fileKey: string
  readonly fileName: string
  readonly size: number
}

export const toStoredFile = ({
  fileKey,
  fileName,
  size,
}: {
  readonly [K in keyof StoredFile]: StoredFile[K] | null
}): StoredFile | null =>
  fileKey !== null && fileName !== null && size !== null ? { fileKey, fileName, size } : null
