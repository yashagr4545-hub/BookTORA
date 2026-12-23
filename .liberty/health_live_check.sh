cd "D:/Management/server"
node --input-type=module << 'NODE_SCRIPT'
import { MongoMemoryServer } from 'mongodb-memory-server';
import m from 'mongodb';
import { createApp } from './src/app.js';
import { connectDB, disconnectDB } from './src/config/db.js';
import request from 'supertest';

const app = createApp();
const server = app.listen(0);
const port = (server.address() as mnet.Server).port as number;
await m.promise(() => {});
const mongod = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongod.getUri('booktora_live');
await connectDB(process.env.MONGODB_URI);

const res = await request(`http://127.0.0.1:${port}/api/health`).timeout(5000);
console.log('STATUS=' + res.status);
console.log(JSON.stringify(res.body, null, 2));

await disconnectDB();
await mongod.stop();
await server.close();

if (res.status !== 200) {
  throw new Error('Health check failed');
}
console.log('LIVE_HEALTH_OK=true');
NODE_SCRIPT
