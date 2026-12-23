import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../../src/config/db.js';

let mongod = null;
let currentUri = null;
let connecting = null;

/**
 * Start a real in-memory MongoDB server (mongodb-memory-server) and connect Mongoose to it.
 * The MongoDB binary is downloaded on first use.
 */
export async function startTestDb() {
  if (mongoose.connection.readyState === 1) return currentUri;

  if (!connecting) {
    connecting = (async () => {
      if (!mongod) {
        mongod = await MongoMemoryServer.create();
      }
      currentUri = mongod.getUri('booktora_test');
      await connectDB(currentUri);
      return currentUri;
    })().finally(() => {
      connecting = null;
    });
  }
  return connecting;
}

/** Disconnect Mongoose and stop the in-memory MongoDB server. Safe to call repeatedly. */
export async function stopTestDb() {
  await disconnectDB();
  if (mongod) {
    const instance = mongod;
    mongod = null;
    currentUri = null;
    await instance.stop();
  }
}

/** Remove all documents while keeping indexes. */
export async function clearTestDb() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((collection) => collection.deleteMany({})));
}
