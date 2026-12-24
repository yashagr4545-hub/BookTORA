import('mongodb-memory-server').then(async ({ MongoMemoryServer }) => {
  const mongod = await MongoMemoryServer.create();
  console.log('MONGO_URI=' + mongod.getUri('booktora'));
  process.stdin.resume();
}).catch(e => { console.error(e); process.exit(1); });
