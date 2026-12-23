import { describe, it, expect, afterAll } from 'vitest';
import mongoose from 'mongoose';
import {
  connectDB,
  disconnectDB,
  getDbStatus,
  isDbConnected,
  checkDbHealth,
} from '../src/config/db.js';
import { startTestDb, stopTestDb } from './helpers/db.js';

describe('MongoDB connection', () => {
  afterAll(async () => {
    await stopTestDb();
  });

  it('reports disconnected before any connection', () => {
    expect(getDbStatus()).toBe('disconnected');
    expect(isDbConnected()).toBe(false);
  });

  it('refuses an invalid MongoDB URI', async () => {
    await expect(connectDB('not-a-mongo-uri', { serverSelectionTimeoutMS: 300 })).rejects.toThrow();
    expect(getDbStatus()).toBe('disconnected');
  });

  it('rejects when the database is unreachable', async () => {
    // Port 1 is closed on localhost, so the connection must fail.
    await expect(
      connectDB('mongodb://127.0.0.1:1/booktora_unreachable', { serverSelectionTimeoutMS: 300 })
    ).rejects.toThrow();
    expect(getDbStatus()).toBe('disconnected');
    expect(isDbConnected()).toBe(false);
  });

  it('connects to a real MongoDB instance and reports connected health', async () => {
    await startTestDb();

    expect(getDbStatus()).toBe('connected');
    expect(isDbConnected()).toBe(true);
    expect(mongoose.connection.readyState).toBe(1);

    const health = await checkDbHealth();
    expect(health).toEqual({ status: 'connected', isConnected: true });
  });

  it('disconnects cleanly and reports disconnected health', async () => {
    await disconnectDB();

    expect(getDbStatus()).toBe('disconnected');
    expect(isDbConnected()).toBe(false);
    expect(await checkDbHealth()).toEqual({ status: 'disconnected', isConnected: false });

    // Calling disconnect again must not throw.
    await expect(disconnectDB()).resolves.toBeUndefined();
  });

  it('handles the database going away while connected', async () => {
    await startTestDb();
    expect(isDbConnected()).toBe(true);

    // Stop the server under the live connection, then check health degrades safely.
    await stopTestDb();

    expect(getDbStatus()).toBe('disconnected');
    expect(await checkDbHealth()).toEqual({ status: 'disconnected', isConnected: false });
  });
});
