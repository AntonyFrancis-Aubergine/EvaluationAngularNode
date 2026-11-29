import type { Types } from 'mongoose';
import type { IUser, Role } from '../models/User.ts';

// Who is making the request: any user document has these two fields.
export interface Actor {
  _id: Types.ObjectId;
  role: Role;
}

export const isStaff = (user: Pick<IUser, 'role'>) => user.role === 'receptionist' || user.role === 'admin';
