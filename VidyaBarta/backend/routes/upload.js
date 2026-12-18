const express = require('express');
const router = express.Router();
const multer = require('multer');
const cloudinary = require('../config/cloudinary'); // Use existing cloudinary config if available, otherwise fallback
const { protectAnyStaff } = require('../middleware/auth');

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'audio/mpeg',
  'video/mp4',
]);

// Restrict unauthenticated signed-upload requests to form intake folders without traversal
const SAFE_PUBLIC_FOLDER_RE = /^(admissions|recruitment)(\/[a-zA-Z0-9_-]+)*$/;

// Configure Multer to use memory storage with size and MIME guardrails
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      const err = new Error(`Unsupported file type: ${file.mimetype || 'unknown'}`);
      err.status = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

const handleSingleUpload = (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    const status = err.code === 'LIMIT_FILE_SIZE' || err.name === 'MulterError' || err.status === 400 ? 400 : 500;
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? 'File size exceeds the 10 MB limit'
      : err.message || 'Invalid file upload';
    return res.status(status).json({ success: false, message });
  });
};

router.post('/', protectAnyStaff, handleSingleUpload, (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file provided' });
    }

    // Use upload_stream to upload a file buffer directly to Cloudinary
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'auto', // CRITICAL: 'auto' handles both Images and PDFs properly
        upload_preset: 'ml_default', // Use your signed upload preset
      },
      (error, result) => {
        if (error) {
          console.error('Cloudinary Upload Error:', error);
          return res.status(500).json({ success: false, message: 'Upload failed', error });
        }
        
        // Return the secure URL to the frontend
        return res.status(200).json({
          success: true,
          message: 'File uploaded successfully',
          url: result.secure_url,
          format: result.format,
          public_id: result.public_id
        });
      }
    );

    // End the stream with the buffer from Multer
    uploadStream.end(req.file.buffer);

  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ success: false, message: 'Server processing error' });
  }
});

// ============================================
// CLOUDINARY SIGNED UPLOAD PARAMS
// ============================================
// This endpoint generates signed upload parameters so the frontend can upload
// files directly to Cloudinary, bypassing the Vercel 4.5MB body size limit.
router.get('/sign', (req, res) => {
  try {
    const rawFolder = req.query.folder === undefined || req.query.folder === '' ? 'admissions' : req.query.folder;
    if (typeof rawFolder !== 'string' || !SAFE_PUBLIC_FOLDER_RE.test(rawFolder)) {
      return res.status(400).json({ success: false, message: 'Invalid or unauthorized upload folder' });
    }

    const { CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY } = process.env;
    if (!CLOUDINARY_API_SECRET || !CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY) {
      return res.status(503).json({ success: false, message: 'Upload service is not configured' });
    }

    const folder = rawFolder;
    const timestamp = Math.round(Date.now() / 1000);

    // Build the params to sign
    const paramsToSign = {
      timestamp,
      folder,
    };

    // Generate the signature using the Cloudinary API secret
    const signature = cloudinary.utils.api_sign_request(
      paramsToSign,
      CLOUDINARY_API_SECRET
    );

    res.json({
      signature,
      timestamp,
      folder,
      cloudName: CLOUDINARY_CLOUD_NAME,
      apiKey: CLOUDINARY_API_KEY,
    });
  } catch (error) {
    console.error('Cloudinary Sign Error:', error);
    res.status(500).json({ success: false, message: 'Failed to generate upload signature' });
  }
});

module.exports = router;
