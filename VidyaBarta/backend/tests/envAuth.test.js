const fs = require('fs');
const path = require('path');
const assert = require('assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');

// Ensure deterministic env before requiring auth modules
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_for_env_auth_suite';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'anon_key_stub';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'service_role_stub';

const supabase = require('../config/supabase');
const {
  ENV_SUPERADMIN_ID,
  matchesEnvCredentials,
  getEnvSuperadminUser,
  isEnvSuperadminDecoded,
  resolveSchoolIdFromAuth,
} = require('../utils/envAuth');
const {
  protect,
  optionalProtect,
  authorize,
  protectAnyStaff,
  protectAnyUser,
} = require('../middleware/auth');
const authRoutes = require('../routes/auth');

function createSupabaseStub() {
  const adminsTable = {
    rows: [
      {
        id: 'dev-uuid-1234',
        name: 'Developer Account',
        email: 'dev-test@vidyabarta.local',
        role: 'developer',
        is_approved: true,
        school_id: null,
      },
    ],
  };
  const staffTable = {
    rows: [
      {
        id: 'dev-staff-uuid-5678',
        name: 'Developer Account',
        email: 'dev-test@vidyabarta.local',
        role: 'Admin',
      },
    ],
  };

  const makeQuery = (table) => {
    const filters = [];
    const builder = {
      select: () => builder,
      eq: (col, val) => {
        filters.push((r) => String(r[col] ?? '').toLowerCase() === String(val ?? '').toLowerCase());
        return builder;
      },
      in: () => builder,
      order: () => builder,
      limit: () => builder,
      insert: (payload) => {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted = items.map((item, idx) => ({ id: `${table}-new-${idx}`, ...item }));
        if (table === 'admins') adminsTable.rows.push(...inserted);
        if (table === 'staff') staffTable.rows.push(...inserted);
        return {
          select: () => ({
            single: async () => ({ data: inserted[0], error: null }),
          }),
          then: (resolve) => resolve({ data: inserted, error: null }),
        };
      },
      update: () => builder,
      maybeSingle: async () => {
        const source = table === 'admins' ? adminsTable.rows : table === 'staff' ? staffTable.rows : [];
        const match = source.find((r) => filters.every((fn) => fn(r))) || null;
        return { data: match, error: null };
      },
      single: async () => {
        const source = table === 'admins' ? adminsTable.rows : table === 'staff' ? staffTable.rows : [];
        const match = source.find((r) => filters.every((fn) => fn(r))) || null;
        return { data: match, error: match ? null : { message: 'Not found' } };
      },
      then: (resolve) => resolve({ data: [], error: null }),
    };
    return builder;
  };

  return (table) => makeQuery(table);
}

async function run() {
  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${name}:`, err.message);
      failed++;
    }
  }

  // Backup env keys and restore at end
  const prevEnv = {
    SUPERADMIN_NAME: process.env.SUPERADMIN_NAME,
    SUPERADMIN_EMAIL: process.env.SUPERADMIN_EMAIL,
    SUPERADMIN_PASSWORD: process.env.SUPERADMIN_PASSWORD,
    DEVELOPER_EMAIL: process.env.DEVELOPER_EMAIL,
    DEVELOPER_PASSWORD: process.env.DEVELOPER_PASSWORD,
  };
  const origFrom = supabase.from;
  supabase.from = createSupabaseStub();

  try {
    // 1. Fail closed when env credentials are missing
    await test('Fail closed when SUPERADMIN_* and DEVELOPER_* env vars are unset', () => {
      delete process.env.SUPERADMIN_EMAIL;
      delete process.env.SUPERADMIN_PASSWORD;
      delete process.env.DEVELOPER_EMAIL;
      delete process.env.DEVELOPER_PASSWORD;

      assert.strictEqual(matchesEnvCredentials('lenchosolutions17@gmail.com', 'Lencho@17', 'SUPERADMIN_EMAIL', 'SUPERADMIN_PASSWORD'), false);
      assert.strictEqual(matchesEnvCredentials('developeruserr30@gmail.com', 'Narayan@1930', 'DEVELOPER_EMAIL', 'DEVELOPER_PASSWORD'), false);
      assert.strictEqual(getEnvSuperadminUser(), null);
    });

    // 2. Credential matcher behavior
    await test('matchesEnvCredentials matches case-insensitive email and exact password', () => {
      process.env.SUPERADMIN_NAME = 'Root Admin';
      process.env.SUPERADMIN_EMAIL = 'super@vidyabarta.local';
      process.env.SUPERADMIN_PASSWORD = 'Strong!Password#99';
      process.env.DEVELOPER_EMAIL = 'dev-test@vidyabarta.local';
      process.env.DEVELOPER_PASSWORD = 'Dev!Password#88';

      assert.strictEqual(matchesEnvCredentials('SUPER@vidyabarta.local', 'Strong!Password#99', 'SUPERADMIN_EMAIL', 'SUPERADMIN_PASSWORD'), true);
      assert.strictEqual(matchesEnvCredentials('super@vidyabarta.local', 'strong!password#99', 'SUPERADMIN_EMAIL', 'SUPERADMIN_PASSWORD'), false);
      assert.strictEqual(matchesEnvCredentials('wrong@vidyabarta.local', 'Strong!Password#99', 'SUPERADMIN_EMAIL', 'SUPERADMIN_PASSWORD'), false);
      assert.strictEqual(matchesEnvCredentials('dev-test@vidyabarta.local', 'Dev!Password#88', 'DEVELOPER_EMAIL', 'DEVELOPER_PASSWORD'), true);
    });

    // 3. Spin up ephemeral Express app to verify middleware and auth routes end-to-end
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    app.get('/api/test-protect', protect, (req, res) => res.json({ user: req.user }));
    app.get('/api/test-optional', optionalProtect, (req, res) => res.json({ user: req.user || null }));
    app.get('/api/test-any-staff', protectAnyStaff, (req, res) => res.json({ user: req.user }));
    app.get('/api/test-any-user', protectAnyUser, authorize('superadmin'), (req, res) => res.json({ user: req.user }));
    app.get('/api/test-school-id', protect, async (req, res) => {
      const sid = await resolveSchoolIdFromAuth(req, supabase);
      res.json({ school_id: sid });
    });

    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      await test('Rejects legacy literal hardcoded-superadmin-token on protect, protectAnyStaff, and protectAnyUser', async () => {
        for (const ep of ['/api/test-protect', '/api/test-any-staff', '/api/test-any-user']) {
          const res = await axios.get(`${baseUrl}${ep}`, {
            headers: { Authorization: 'Bearer hardcoded-superadmin-token' },
            validateStatus: () => true,
          });
          assert.strictEqual(res.status, 401, `${ep} should reject static bypass token with 401`);
        }

        const optRes = await axios.get(`${baseUrl}/api/test-optional`, {
          headers: { Authorization: 'Bearer hardcoded-superadmin-token' },
        });
        assert.strictEqual(optRes.data.user, null, 'optionalProtect should leave req.user null for static bypass token');
      });

      let issuedSuperadminToken = '';
      await test('POST /api/auth/login authenticates env SuperAdmin and issues signed JWT', async () => {
        const res = await axios.post(`${baseUrl}/api/auth/login`, {
          email: 'super@vidyabarta.local',
          password: 'Strong!Password#99',
        });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.role, 'superadmin');
        assert.strictEqual(res.data.name, 'Root Admin');
        assert.strictEqual(res.data.id, ENV_SUPERADMIN_ID);
        assert.ok(res.data.token && res.data.token.split('.').length === 3, 'Returns signed 3-part JWT');
        issuedSuperadminToken = res.data.token;
      });

      await test('GET /api/auth/me, POST /api/auth/refresh, and protected routes work with signed SuperAdmin JWT', async () => {
        const meRes = await axios.get(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${issuedSuperadminToken}` },
        });
        assert.strictEqual(meRes.status, 200);
        assert.strictEqual(meRes.data.role, 'superadmin');
        assert.strictEqual(meRes.data.email, 'super@vidyabarta.local');

        const anyUserRes = await axios.get(`${baseUrl}/api/test-any-user`, {
          headers: { Authorization: `Bearer ${issuedSuperadminToken}` },
        });
        assert.strictEqual(anyUserRes.status, 200);
        assert.strictEqual(anyUserRes.data.user.role, 'superadmin');

        const schoolRes = await axios.get(`${baseUrl}/api/test-school-id?school_id=school-123`, {
          headers: { Authorization: `Bearer ${issuedSuperadminToken}` },
        });
        assert.strictEqual(schoolRes.data.school_id, 'school-123');

        const refreshRes = await axios.post(`${baseUrl}/api/auth/refresh`, {
          token: issuedSuperadminToken,
        });
        assert.strictEqual(refreshRes.status, 200);
        assert.ok(refreshRes.data.token);
      });

      await test('SuperAdmin JWT stops validating if env SUPERADMIN_PASSWORD is removed', async () => {
        const savedPass = process.env.SUPERADMIN_PASSWORD;
        delete process.env.SUPERADMIN_PASSWORD;
        try {
          assert.strictEqual(isEnvSuperadminDecoded(jwt.verify(issuedSuperadminToken, process.env.JWT_SECRET)), false);
          const res = await axios.get(`${baseUrl}/api/test-protect`, {
            headers: { Authorization: `Bearer ${issuedSuperadminToken}` },
            validateStatus: () => true,
          });
          assert.strictEqual(res.status, 401);
        } finally {
          process.env.SUPERADMIN_PASSWORD = savedPass;
        }
      });

      await test('POST /api/auth/login and /api/auth/staff-login authenticate env Developer and issue JWT', async () => {
        const adminLogin = await axios.post(`${baseUrl}/api/auth/login`, {
          email: 'dev-test@vidyabarta.local',
          password: 'Dev!Password#88',
        });
        assert.strictEqual(adminLogin.status, 200);
        assert.strictEqual(adminLogin.data.role, 'developer');
        assert.ok(adminLogin.data.token && adminLogin.data.token.split('.').length === 3);

        const staffLogin = await axios.post(`${baseUrl}/api/auth/staff-login`, {
          email: 'dev-test@vidyabarta.local',
          password: 'Dev!Password#88',
        });
        assert.strictEqual(staffLogin.status, 200);
        assert.strictEqual(staffLogin.data.email, 'dev-test@vidyabarta.local');
        assert.ok(staffLogin.data.token && staffLogin.data.token.split('.').length === 3);
      });

      await test('Source audit: no hardcoded superadmin/developer passwords or bypass tokens remain in app code', () => {
        const filesToCheck = [
          '../routes/auth.js',
          '../middleware/auth.js',
          '../controllers/subjectController.js',
          '../controllers/classController.js',
          '../routes/content.js',
          '../routes/timetables.js',
          '../../frontend/src/Components/Login.jsx',
          '../../frontend/src/Components/SuperAdminLoginOld.jsx',
        ];
        const forbidden = [
          'Lencho@17',
          'lenchosolutions17@gmail.com',
          'Narayan@1930',
          'developeruserr30@gmail.com',
          'hardcoded-superadmin-token',
        ];
        for (const rel of filesToCheck) {
          const content = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
          for (const secret of forbidden) {
            assert.strictEqual(content.includes(secret), false, `Found forbidden literal "${secret}" in ${rel}`);
          }
        }
      });
    } finally {
      server.close();
    }
  } finally {
    supabase.from = origFrom;
    Object.entries(prevEnv).forEach(([k, v]) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    });
  }

  console.log(`\nSUMMARY: ${passed} PASSED, ${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

run();
