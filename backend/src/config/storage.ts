import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { randomUUID } from 'crypto';
import { AppError } from '../shared/errors/appError.js';


// Root uploads directory — one level above src/
// Raíz del proyecto backend (cwd): /app/uploads en el contenedor (volumen backend-uploads), backend/uploads en local.
export const UPLOADS_DIR = path.resolve(process.env['UPLOADS_DIR'] ?? path.join(process.cwd(), 'uploads'));

// Subdirectory per entity type for organisation
export function uploadsSubdir(folder: string): string {
  const dir = path.join(UPLOADS_DIR, folder);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
  'text/csv',
]);

/** Extensión canónica por MIME permitido. */
export const MIME_EXTENSIONS: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/msword': '.doc',
  'text/plain': '.txt',
  'text/csv': '.csv',
};

export const AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;   // 10 MB
export const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024;  // 2 MB

function makeStorage(folder: string) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsSubdir(folder)),
    filename: (_req, file, cb) => {
      // La extensión se deriva del MIME validado (no del nombre que envía el cliente)
      const ext = MIME_EXTENSIONS[file.mimetype] ?? '.bin';
      cb(null, `${randomUUID()}${ext}`);
    },
  });
}

/** General evidence/document upload (PDF, images, Office, CSV — 10 MB) */
export const evidenceUpload = multer({
  storage: makeStorage('evidence'),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) return cb(null, true);
    cb(new AppError(`Tipo de archivo no permitido: ${file.mimetype}`, 400));
  },
});

/** Avatar upload (images only — 2 MB) */
export const avatarUpload = multer({
  storage: makeStorage('avatars'),
  limits: { fileSize: MAX_AVATAR_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (AVATAR_MIME_TYPES.has(file.mimetype)) return cb(null, true);
    cb(new AppError('Solo se permiten imágenes (jpeg, png, webp, gif)', 400));
  },
});

/** Planilla Excel de respuestas (solo .xlsx, 5 MB, en memoria: se procesa y se descarta) */
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const planillaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === XLSX_MIME || file.originalname.toLowerCase().endsWith('.xlsx')) return cb(null, true);
    cb(new AppError('Solo se aceptan planillas Excel (.xlsx)', 400));
  },
});
