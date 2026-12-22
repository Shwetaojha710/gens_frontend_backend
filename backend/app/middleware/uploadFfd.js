const multer = require('multer');
const os = require('os');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const ALLOWED = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/pdf',
  'application/octet-stream',
]);

const EXT = new Set(['.doc', '.docx', '.pdf']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, os.tmpdir()),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
    cb(null, `${uuidv4()}${ext}`);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (EXT.has(ext) && (ALLOWED.has(file.mimetype) || file.mimetype === 'application/octet-stream')) {
    cb(null, true);
    return;
  }
  cb(new Error('Only .doc, .docx or .pdf files are allowed'));
}

module.exports = multer({
  storage,
  fileFilter,
  limits: { fileSize: 40 * 1024 * 1024 },
});
