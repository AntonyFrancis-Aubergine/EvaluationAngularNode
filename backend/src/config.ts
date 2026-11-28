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

export default {
  port: Number(process.env.PORT) || 4000,
  mongoUrl:
    process.env.MONGO_URL ||
    'mongodb://127.0.0.1:27017/clinicslot?replicaSet=rs0&directConnection=true',
  jwtSecret,
  // FIXME(lifecycle): read from the environment, but time conversion only works for Asia/Kolkata (D-020), so any other value silently brings back the rule 3 bug
  clinicTz: process.env.CLINIC_TZ || 'Asia/Kolkata',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:4200',
};
