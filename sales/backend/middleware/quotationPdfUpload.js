const multer = require('multer');

const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (file.mimetype !== 'application/pdf') {
      return callback(new Error('Only PDF files are allowed.'));
    }
    return callback(null, true);
  },
}).single('pdf');

module.exports = (req, res, next) => {
  uploadPdf(req, res, (error) => {
    if (!error) return next();

    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ success: false, message: 'PDF attachments must be 10 MB or smaller.' });
    }

    return res.status(400).json({ success: false, message: error.message || 'Invalid PDF attachment.' });
  });
};
