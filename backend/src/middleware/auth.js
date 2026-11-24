const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/User');
const { HttpError } = require('../errors');

function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, config.jwtSecret, { expiresIn: '2h' });
}

async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'UNAUTHENTICATED', 'Log in to continue.'));

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { ignoreExpiration: true });
  } catch {
    return next(new HttpError(401, 'UNAUTHENTICATED', 'Your session is invalid. Log in again.'));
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

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return next(new HttpError(403, 'FORBIDDEN', 'You do not have permission to do this.'));
  }
  return next();
};

module.exports = { signToken, authenticate, requireRole };
