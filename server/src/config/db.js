import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

const STATE_NAMES = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
});

const DEFAULT_OPTIONS = Object.freeze({
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 10000,
  socketTimeoutMS: 45000,
  maxPoolSize: 10,
});

let listenersRegistered = false;

function registerConnectionListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => logger.info('MongoDB connected'));
  mongoose.connection.on('error', (error) => logger.error('MongoDB connection error', error));
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB connection disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB connection re-established'));
}

/**
 * Connect Mongoose to MongoDB. Resolves only after the connection is ready.
 * Rejects if the database is unreachable or the URI is invalid.
 */
export async function connectDB(uri = env.MONGODB_URI, options = {}) {
  if (!uri) {
    throw new Error('MongoDB URI is missing');
  }
  registerConnectionListeners();
  await mongoose.connect(uri, { ...DEFAULT_OPTIONS, ...options });
  return mongoose.connection;
}

/**
 * Close the Mongoose connection. Safe to call when already disconnected.
 */
export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDbStatus() {
  return STATE_NAMES[mongoose.connection.readyState] ?? 'unknown';
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

/**
 * Real availability check for the health endpoint.
 * Sends a ping when connected so a dead server is not reported as healthy.
 */
export async function checkDbHealth() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return { status: getDbStatus(), isConnected: false };
  }
  try {
    await mongoose.connection.db.admin().command({ ping: 1 });
    return { status: 'connected', isConnected: true };
  } catch (error) {
    logger.warn('MongoDB ping failed', error);
    return { status: 'disconnected', isConnected: false };
  }
}
