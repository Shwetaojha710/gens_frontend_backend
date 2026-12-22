const multer = require('multer');
const path = require('path');

const EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (EXT.has(ext) || String(file.mimetype || '').startsWith('image/')) {
    cb(null, true);
    return;
  }
  cb(new Error('Upload a PNG, JPG or WEBP letterhead image'));
}

module.exports = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: 15 * 1024 * 1024 },
});
