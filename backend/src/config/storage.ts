import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { randomUUID } from 'crypto';
import { AppError } from '../shared/errors/appError.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Root uploads directory — one level above src/
export const UPLOADS_DIR = path.resolve(__dirname, '../../../uploads');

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

export const AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;   // 10 MB
export const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024;  // 2 MB

function makeStorage(folder: string) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsSubdir(folder)),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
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
