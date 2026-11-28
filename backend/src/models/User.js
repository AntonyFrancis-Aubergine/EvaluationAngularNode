import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const ROLES = ['patient', 'receptionist', 'admin'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ROLES, default: 'patient' },
    timezone: { type: String, default: 'Asia/Kolkata' },
  },
  { timestamps: true },
);

userSchema.methods.checkPassword = function checkPassword(password) {
  return bcrypt.compare(password, this.passwordHash);
};

userSchema.statics.hashPassword = function hashPassword(password) {
  return bcrypt.hash(password, 10);
};

const User = mongoose.model('User', userSchema);
User.ROLES = ROLES;

export default User;
