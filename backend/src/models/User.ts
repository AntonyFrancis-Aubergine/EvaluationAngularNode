import mongoose from 'mongoose';
import type { Model } from 'mongoose';
import bcrypt from 'bcryptjs';

const ROLES = ['patient', 'receptionist', 'admin'] as const;

export type Role = (typeof ROLES)[number];

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  timezone: string;
}

interface IUserMethods {
  checkPassword(password: string): Promise<boolean>;
}

interface UserModel extends Model<IUser, object, IUserMethods> {
  hashPassword(password: string): Promise<string>;
  ROLES: readonly Role[];
}

const userSchema = new mongoose.Schema<IUser, UserModel, IUserMethods>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // FIXME(rule 7): returned by default, so every response that contains a user leaks the hash
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ROLES, default: 'patient' },
    timezone: { type: String, default: 'Asia/Kolkata' },
  },
  { timestamps: true },
);

userSchema.methods.checkPassword = function checkPassword(this: IUser, password: string) {
  return bcrypt.compare(password, this.passwordHash);
};

userSchema.statics.hashPassword = function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
};

const User = mongoose.model<IUser, UserModel>('User', userSchema);
User.ROLES = ROLES;

export default User;
