import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import type { Types } from 'mongoose';
import config from '../config.ts';
import User from '../models/User.ts';
import type { Role } from '../models/User.ts';
import { HttpError } from '../errors.ts';

export function signToken(user: { _id: Types.ObjectId; role: Role }) {
  return jwt.sign({ sub: String(user._id), role: user.role }, config.jwtSecret, { expiresIn: '2h' });
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'UNAUTHENTICATED', 'Log in to continue.'));

  let payload: jwt.JwtPayload;
  try {
    // verify() is typed as string | JwtPayload; the tokens signed above always carry an object
    payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
  } catch (err) {
    const expired = err instanceof jwt.TokenExpiredError;
    return next(
      new HttpError(401, 'UNAUTHENTICATED', expired ? 'Your session has expired. Log in again.' : 'Your session is invalid. Log in again.'),
    );
  }

  try {
    const user = await User.findById(payload.sub);
    if (!user) return next(new HttpError(401, 'UNAUTHENTICATED', 'Your account no longer exists.'));
    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

export const requireRole = (...roles: Role[]) => (req: Request, res: Response, next: NextFunction) => {
  if (!roles.includes(req.user.role)) {
    return next(new HttpError(403, 'FORBIDDEN', 'You do not have permission to do this.'));
  }
  return next();
};
