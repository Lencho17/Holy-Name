const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
const morgan = require('morgan');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const feesRoutes = require('./routes/fees');
const contentRoutes = require('./routes/content');
const admissionsRoutes = require('./routes/admissions');
const studentsRoutes = require('./routes/students');
const inquiriesRoutes = require('./routes/inquiries');
const jobRoutes = require('./routes/jobs');
const jobApplicationRoutes = require('./routes/jobApplications');
const tenderRoutes = require('./routes/tenders');
const tenderApplicationRoutes = require('./routes/tenderApplications');
const appointmentRoutes = require('./routes/appointments');
const fileRoutes = require('./routes/files');
const uploadRoutes = require('./routes/upload');
const settingsRoutes = require('./routes/settings');
const saasPricingRoutes = require('./routes/saas-pricing');
const saasSettingsRoutes = require('./routes/saas-settings');
const bulkUploadRoutes = require('./routes/bulk-upload');
const examsRoutes = require('./routes/exams');
const admitCardsRoutes = require('./routes/admitCards');
const concessionsRoutes = require('./routes/concessions');
const timetablesRoutes = require('./routes/timetables');
const examDutiesRoutes = require('./routes/examDuties');
const attendanceRoutes = require('./routes/attendance');
const certificatesRoutes = require('./routes/certificates');
const communicationRoutes = require('./routes/communication');
const paymentsRoutes = require('./routes/payments');
const walletRoutes = require('./routes/wallet');
const domainsRoutes = require('./routes/domains');
const holidayRoutes = require('./routes/holidays');
const staffRoutes = require('./routes/staff');
const superadminRoutes = require('./routes/superadmin');
const studentAuthRoutes = require('./routes/studentAuth');
const studentPortalRoutes = require('./routes/studentPortal');
const assignmentsRoutes = require('./routes/assignments');
const classesRoutes = require('./routes/classes');
const subjectsRoutes = require('./routes/subjects');
const grievancesRoutes = require('./routes/grievances');
const systemRoutes = require('./routes/system');
const announcementsRoutes = require('./routes/announcements');
const superadminAnnouncementsRoutes = require('./routes/superadminAnnouncements');
const supportTicketsRoutes = require('./routes/supportTickets');
const libraryRoutes = require('./routes/library');
const transportRoutes = require('./routes/transport');
const expensesRoutes = require('./routes/expenses');
const saasBillingRoutes = require('./routes/saasBilling');

const app = express();
const PORT = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === 'production';

// Trust the first proxy (e.g., Vercel, Render) for accurate rate limiting
app.set('trust proxy', 1);

// ============================================
// SECURITY & PERFORMANCE MIDDLEWARE
// ============================================

// Gzip compression for all responses — move to the top for maximum benefit
app.use(compression());

// HTTP security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // allow images to load from frontend
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  contentSecurityPolicy: false, // disable for dev flexibility; tighten in production
}));

// CORS — restrict in production, open in dev
// CORS — restrict in production, open in dev
const corsOptions = {
  origin: (origin, callback) => {
    const allowedOrigins = [
      process.env.CLIENT_URL,
      'https://holy-name-liard.vercel.app',
      'https://holy-name-sb9t.vercel.app',
      'https://holynamehsschool.in',
      'https://www.holynamehsschool.in',
      'https://www.holynameschool.edu',
      'https://holy-name.vercel.app',
      'https://holy-name-frontend.vercel.app'
    ].filter(Boolean).map(url => url.replace(/\/$/, ''));
    
    const sanitizedOrigin = origin ? origin.replace(/\/$/, '') : null;
    
    const isVidyabartaDomain = sanitizedOrigin && (
      sanitizedOrigin === 'https://vidyabarta.com' || 
      sanitizedOrigin === 'https://www.vidyabarta.com' ||
      sanitizedOrigin.endsWith('.vidyabarta.com')
    );

    const isPaypupilDomain = sanitizedOrigin && (
      sanitizedOrigin === 'https://paypupil.in' || 
      sanitizedOrigin === 'https://www.paypupil.in' || 
      sanitizedOrigin === 'https://app.paypupil.in' || 
      sanitizedOrigin.endsWith('.paypupil.in')
    );
    
    if (!isProduction || !sanitizedOrigin || allowedOrigins.includes(sanitizedOrigin) || isVidyabartaDomain || isPaypupilDomain) {
      callback(null, true);
    } else {
      console.warn(`CORS blocked for origin: ${origin}`);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
};
// Set Vary: Origin and disable cache on API CORS headers to prevent proxies/CDNs (e.g. Vercel) from caching CORS headers across multiple origins
app.use((req, res, next) => {
  res.header('Vary', 'Origin');
  res.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.header('Pragma', 'no-cache');
  res.header('Expires', '0');
  next();
});
app.use(cors(corsOptions));

const { apiLimiter, authLimiter, submissionLimiter } = require('./middleware/rateLimiters');

// Request logging
app.use(morgan(isProduction ? 'combined' : 'dev'));

// Body parsing with size limits
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request Client Hints from browsers for accurate OS/device detection
// Chrome on Android 10+ sends a frozen UA string; this header asks the browser
// to include the real platform version on subsequent requests.
app.use((req, res, next) => {
  res.setHeader('Accept-CH', 'Sec-CH-UA-Platform-Version, Sec-CH-UA-Platform, Sec-CH-UA');
  next();
});

const auditLogger = require('./middleware/auditLogger');
app.use(auditLogger);

// ============================================
// STATIC FILES
// ============================================

// Local storage is decommissioned in favor of Supabase Storage.
// We keep /api/files/proxy for serving external assets securely.

// ============================================
// API ROUTES
// ============================================

[
  '/api/auth/login',
  '/api/auth/staff-login',
  '/api/auth/refresh',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/request-otp',
  '/api/auth/apply-admin',
  '/api/auth/verify-admin-otp',
  '/api/auth/apply-staff',
  '/api/auth/verify-staff-otp',
  '/api/student-auth/login',
  '/api/student-auth/reset-password',
  '/api/employee-auth/login',
].forEach((authPath) => app.use(authPath, authLimiter));
app.use('/api/auth', apiLimiter, authRoutes);
app.use('/api/fees', apiLimiter, feesRoutes);
app.use('/api/exams', apiLimiter, examsRoutes);
app.use('/api/admit-cards', apiLimiter, admitCardsRoutes);
app.use('/api/concessions', apiLimiter, concessionsRoutes);
app.use('/api/timetables', apiLimiter, timetablesRoutes);
app.use('/api/exam-duties', apiLimiter, examDutiesRoutes);
app.use('/api/attendance', apiLimiter, attendanceRoutes);
app.use('/api/certificates', apiLimiter, certificatesRoutes);
app.use('/api/communication', apiLimiter, communicationRoutes);
app.use('/api/payments', apiLimiter, paymentsRoutes);
app.use('/api/wallet', apiLimiter, walletRoutes);
app.use('/api/domains', apiLimiter, domainsRoutes);
const employeeAuthRoutes = require('./routes/employeeAuth');

app.use('/api/superadmin', apiLimiter, superadminRoutes);
app.use('/api/employee-auth', apiLimiter, employeeAuthRoutes);
app.use('/api/superadmin/employees', apiLimiter, require('./routes/vidyabartaEmployees'));
app.use('/api/content', apiLimiter, contentRoutes);
app.use('/api/admissions', apiLimiter, admissionsRoutes);
app.use('/api/students', apiLimiter, studentsRoutes);
app.use('/api/classes', apiLimiter, classesRoutes);
app.use('/api/subjects', apiLimiter, subjectsRoutes);
app.use('/api/student-auth', apiLimiter, studentAuthRoutes);
app.use('/api/student-portal', apiLimiter, studentPortalRoutes);
app.use('/api/assignments', apiLimiter, assignmentsRoutes);
app.use('/api/grievances', apiLimiter, grievancesRoutes);
app.use('/api/inquiries', submissionLimiter, inquiriesRoutes);
app.use('/api/staff', apiLimiter, staffRoutes);
app.use('/api/jobs', apiLimiter, jobRoutes);
app.use('/api/job-applications', apiLimiter, jobApplicationRoutes);
app.use('/api/share', require('./routes/share'));
app.use('/api/tenders', apiLimiter, tenderRoutes);
app.use('/api/tender-applications', apiLimiter, tenderApplicationRoutes);
app.use('/api/appointments', submissionLimiter, appointmentRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/upload', apiLimiter, uploadRoutes);
app.use('/api/settings', apiLimiter, settingsRoutes);
app.use('/api/saas-pricing', apiLimiter, saasPricingRoutes);
app.use('/api/saas-settings/inquiries', submissionLimiter);
app.use('/api/saas-settings', apiLimiter, saasSettingsRoutes);
app.use('/api/bulk-upload', apiLimiter, bulkUploadRoutes);
app.use('/api/holidays', apiLimiter, holidayRoutes);
app.use('/api/system', apiLimiter, systemRoutes);
app.use('/api/announcements', apiLimiter, announcementsRoutes);
app.use('/api/superadmin/announcements', apiLimiter, superadminAnnouncementsRoutes);
app.use('/api/support-tickets', apiLimiter, supportTicketsRoutes);
app.use('/api/library', apiLimiter, libraryRoutes);
app.use('/api/transport', apiLimiter, transportRoutes);
app.use('/api/expenses', apiLimiter, expensesRoutes);
app.use('/api/saas-billing', apiLimiter, saasBillingRoutes);

// Dynamic Favicon Route for Googlebot
app.use('/api/favicon', require('./routes/favicon'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', environment: process.env.NODE_ENV || 'development', timestamp: new Date().toISOString() });
});

app.get('/', (req, res) => {
  res.send('Holy Name School API is running successfully. Please visit the frontend via Vercel.');
});

// ============================================
// GLOBAL ERROR HANDLER
// ============================================

app.use((err, req, res, next) => {
  console.error(`[ERROR] ${err.message}`);
  if (err.name === 'MulterError') {
    return res.status(400).json({ message: `File upload error: ${err.message}` });
  }
  if (err.name === 'ValidationError') {
    return res.status(400).json({ message: err.message });
  }
  res.status(err.status || 500).json({
    message: isProduction ? 'Internal server error' : err.message,
  });
});

// Handle unhandled rejections
process.on('unhandledRejection', (err) => {
  console.error(`[UNHANDLED REJECTION] ${err.message}`);
  if (isProduction) process.exit(1);
});

// ============================================
// ENVIRONMENT VALIDATION
// ============================================
const validateEnvironment = () => {
  const required = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'JWT_SECRET', 'EMAIL_USER', 'EMAIL_PASS'];
  const missing = required.filter(v => !process.env[v]);
  if (missing.length > 0) {
    console.warn(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.warn('Warning: SUPABASE_SERVICE_ROLE_KEY is unset; backend queries fall back to anon key.');
  }

  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    console.warn('Security Warning: JWT_SECRET is shorter than 32 characters. Rotate to a strong random secret.');
  }

  if (!process.env.SUPERADMIN_EMAIL || !process.env.SUPERADMIN_PASSWORD) {
    console.warn('Info: SUPERADMIN_EMAIL/SUPERADMIN_PASSWORD unset; env SuperAdmin login is disabled.');
  }

  if (isProduction) {
    const critical = ['JWT_SECRET', 'SUPABASE_URL', 'SUPABASE_ANON_KEY'].filter(v => !process.env[v]);
    if (critical.length > 0) {
      throw new Error(`Refusing production startup without critical env variables: ${critical.join(', ')}`);
    }
  }
};

// ============================================
// INITIALIZATION & EXPORT
// ============================================

/**
 * Main application entry point optimized for both long-running servers and serverless functions.
 */
const startApp = async () => {
  try {
    // 0. Validate environment
    validateEnvironment();
    console.log('✅ Environment validation completed');

    // Supabase DB is connectionless (REST-based), so no explicit connectDB() needed.

    // 1. Start listener if explicitly running as a standalone server
    if (require.main === module) {
      const server = app.listen(PORT, '0.0.0.0', () => {
        console.log(`🚀 Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
      });
      
      // Graceful shutdown
      process.on('SIGTERM', () => {
        console.log('SIGTERM received, shutting down gracefully...');
        server.close(() => {
          console.log('Server closed');
          process.exit(0);
        });
      });
    }
  } catch (err) {
    console.error(`❌ Application failed to start: ${err.message}`);
    process.exit(1);
  }
};

// Start initialization
startApp();

// CRITICAL for Vercel/Serverless: Export the app object
module.exports = app;
