import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';

function limitHandler(): never {
  throw new AppError(429, 'RATE_LIMITED', 'Too many requests. Please try again later.');
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  handler: (_req, _res, next) => {
    try {
      limitHandler();
    } catch (error) {
      next(error);
    }
  },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  handler: (_req, _res, next) => {
    try {
      limitHandler();
    } catch (error) {
      next(error);
    }
  },
});
