import type { NextFunction, Request, Response } from 'express';

export class HttpError extends Error {
  declare status: number;
  declare code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// MongoDB's duplicate-key error (a unique index refused the write).
export const isDuplicateKeyError = (err: unknown) =>
  typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;

// P is the route's parameter type, so `req.params.id` is a string for a '/:id' route.
export const asyncHandler = <P = Request['params']>(fn: (req: Request<P>, res: Response, next: NextFunction) => void | Promise<void>) => (req: Request<P>, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
