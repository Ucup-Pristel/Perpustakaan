// Nama field multipart untuk file buku: backend menerima `pdf` atau `epub`.
export const BOOK_FILE_ACCEPT = '.pdf,.epub,application/pdf,application/epub+zip'
export const bookFileField = file => (/\.epub$/i.test(file?.name || '') ? 'epub' : 'pdf')
