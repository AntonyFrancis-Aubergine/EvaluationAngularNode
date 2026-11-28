import dotenv from 'dotenv';

dotenv.config();

export default {
  port: Number(process.env.PORT) || 4000,
  mongoUrl:
    process.env.MONGO_URL ||
    'mongodb://127.0.0.1:27017/clinicslot?replicaSet=rs0&directConnection=true',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  clinicTz: process.env.CLINIC_TZ || 'Asia/Kolkata',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:4200',
};
