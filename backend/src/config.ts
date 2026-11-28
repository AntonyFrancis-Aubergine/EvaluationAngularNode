// Load backend/.env if there is one. Values already in the real environment win over the file.
try {
  process.loadEnvFile();
} catch (err) {
  if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) throw err;
}

const nodeEnv = process.env.NODE_ENV;
const PLACEHOLDER_SECRET = 'change-me'; // the value in .env.example

// Outside tests the signing secret must be set, so the server never starts on a public default.
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'test' ? 'dev-secret-change-me' : '');
if (!jwtSecret) {
  throw new Error('JWT_SECRET is not set. Copy .env.example to .env, or set JWT_SECRET in the environment.');
}
if (nodeEnv === 'production' && jwtSecret === PLACEHOLDER_SECRET) {
  throw new Error('JWT_SECRET is still the placeholder from .env.example. Set a real secret before running in production.');
}

// The clinic is fixed at Asia/Kolkata: time.ts converts with a fixed +05:30 offset (D-020). CLINIC_TZ stays in .env.example,
// but any other value would silently bring back the rule 3 bug, so the server refuses to start with it.
const CLINIC_TZ = 'Asia/Kolkata';
if (process.env.CLINIC_TZ && process.env.CLINIC_TZ !== CLINIC_TZ) {
  throw new Error(`CLINIC_TZ must be ${CLINIC_TZ}: the clinic's time zone is fixed. Remove it or set it to ${CLINIC_TZ}.`);
}

export default {
  port: Number(process.env.PORT) || 4000,
  mongoUrl:
    process.env.MONGO_URL ||
    'mongodb://127.0.0.1:27017/clinicslot?replicaSet=rs0&directConnection=true',
  jwtSecret,
  clinicTz: CLINIC_TZ,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:4200',
};
