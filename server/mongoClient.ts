import { MongoClient, type Db } from 'mongodb';

const globalForMongo = globalThis as typeof globalThis & {
  __netshieldMongoDbPromise?: Promise<Db>;
};

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI?.trim());
}

export async function getMongoDb(): Promise<Db | null> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return null;

  if (!globalForMongo.__netshieldMongoDbPromise) {
    const dbName = process.env.MONGODB_DB_NAME?.trim() || 'netshield_ai';
    globalForMongo.__netshieldMongoDbPromise = (async () => {
      const client = new MongoClient(uri);
      await client.connect();
      return client.db(dbName);
    })().catch((err) => {
      globalForMongo.__netshieldMongoDbPromise = undefined;
      throw err;
    });
  }

  return globalForMongo.__netshieldMongoDbPromise;
}
