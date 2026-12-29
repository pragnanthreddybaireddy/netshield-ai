import crypto from 'crypto';
import fs from 'fs';
import { type Collection } from 'mongodb';
import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import { getMongoDb, isMongoConfigured } from './mongoClient.ts';

export type UserRole = 'Customer Banking' | 'Bank Staff';

export interface RegisteredUser {
  id: string;
  username: string; // normalized lowercase
  displayUsername: string;
  email: string; // normalized lowercase
  passwordSalt: string;
  passwordHash: string;
  role: UserRole;
  verified: boolean;
  balance: number;
  createdAt: string;
  updatedAt: string;
}

export type SafeRegisteredUser = Omit<RegisteredUser, 'passwordSalt' | 'passwordHash'>;

export interface BankTransaction {
  id: string;
  fromUsername: string;
  fromDisplayUsername: string;
  toUsername: string;
  toDisplayUsername: string;
  amount: number;
  note: string;
  status: 'completed' | 'flagged';
  createdAt: string;
}

interface UserRow {
  id: string;
  username: string;
  display_username: string;
  email: string;
  password_salt: string;
  password_hash: string;
  role: UserRole;
  verified: number;
  balance: number;
  created_at: string;
  updated_at: string;
}

interface TransactionRow {
  id: string;
  from_username: string;
  from_display_username: string;
  to_username: string;
  to_display_username: string;
  amount: number;
  note: string;
  status: 'completed' | 'flagged';
  created_at: string;
}

interface MongoUserDoc {
  id: string;
  username: string;
  displayUsername: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  role: UserRole;
  verified: boolean;
  balance: number;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_CUSTOMER_BALANCE = 50000;

const DATA_DIR = process.env.VERCEL
  ? '/tmp/netshield-data'
  : path.resolve(process.cwd(), 'data');
const LEGACY_USERS_DB_PATH = path.join(DATA_DIR, 'users_db.json');
const SQLITE_DB_PATH = path.join(DATA_DIR, 'netshield_users.db');

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasswordHash(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function rowToSafeUser(row: UserRow): SafeRegisteredUser {
  return {
    id: row.id,
    username: row.username,
    displayUsername: row.display_username,
    email: row.email,
    role: row.role,
    verified: Boolean(row.verified),
    balance: Number(row.balance ?? DEFAULT_CUSTOMER_BALANCE),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function docToSafeUser(doc: MongoUserDoc): SafeRegisteredUser {
  return {
    id: doc.id,
    username: doc.username,
    displayUsername: doc.displayUsername,
    email: doc.email,
    role: doc.role,
    verified: Boolean(doc.verified),
    balance: Number(doc.balance ?? DEFAULT_CUSTOMER_BALANCE),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function txRowToTransaction(row: TransactionRow): BankTransaction {
  return {
    id: row.id,
    fromUsername: row.from_username,
    fromDisplayUsername: row.from_display_username,
    toUsername: row.to_username,
    toDisplayUsername: row.to_display_username,
    amount: Number(row.amount),
    note: row.note || '',
    status: row.status,
    createdAt: row.created_at,
  };
}

const globalForUserIndexes = globalThis as typeof globalThis & {
  __netshieldUserIndexesReady?: boolean;
};

class BankingUserStore {
  private sqliteDb: DatabaseSync | null = null;

  private getMongoUri(): string | undefined {
    return isMongoConfigured() ? process.env.MONGODB_URI?.trim() : undefined;
  }

  private async getMongoCollections(): Promise<{
    users: Collection<MongoUserDoc>;
    transactions: Collection<BankTransaction>;
  }> {
    const db = await getMongoDb();
    if (!db) {
      throw new Error('MONGODB_URI is not configured');
    }
    const users = db.collection<MongoUserDoc>('users');
    const transactions = db.collection<BankTransaction>('transactions');
    if (!globalForUserIndexes.__netshieldUserIndexesReady) {
      await Promise.all([
        users.createIndex({ username: 1 }, { unique: true }),
        users.createIndex({ email: 1 }, { unique: true }),
        transactions.createIndex({ id: 1 }, { unique: true }),
        transactions.createIndex({ createdAt: -1 }),
      ]);
      globalForUserIndexes.__netshieldUserIndexesReady = true;
    }
    return { users, transactions };
  }

  private getSqliteDb(): DatabaseSync {
    if (this.sqliteDb) return this.sqliteDb;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const db = new DatabaseSync(SQLITE_DB_PATH);
    db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_username TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'Customer Banking',
        verified INTEGER NOT NULL DEFAULT 0,
        balance REAL NOT NULL DEFAULT 50000,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);
      CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        from_username TEXT NOT NULL,
        from_display_username TEXT NOT NULL,
        to_username TEXT NOT NULL,
        to_display_username TEXT NOT NULL,
        amount REAL NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'completed',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tx_created_at ON transactions (created_at);
    `);

    // Add missing columns if upgrading an existing SQLite DB
    const cols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has('verified')) {
      db.exec('ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 1');
    }
    if (!colNames.has('balance')) {
      db.exec(`ALTER TABLE users ADD COLUMN balance REAL NOT NULL DEFAULT ${DEFAULT_CUSTOMER_BALANCE}`);
    }

    this.migrateLegacyJsonIfNeeded(db);
    this.sqliteDb = db;
    return db;
  }

  private migrateLegacyJsonIfNeeded(db: DatabaseSync): void {
    try {
      if (!fs.existsSync(LEGACY_USERS_DB_PATH)) return;
      const raw = fs.readFileSync(LEGACY_USERS_DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return;

      const insert = db.prepare(`
        INSERT OR IGNORE INTO users (
          id, username, display_username, email,
          password_salt, password_hash, role, verified, balance, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of parsed) {
        if (
          item &&
          typeof item.id === 'string' &&
          typeof item.username === 'string' &&
          typeof item.email === 'string' &&
          typeof item.passwordSalt === 'string' &&
          typeof item.passwordHash === 'string'
        ) {
          const now = new Date().toISOString();
          insert.run(
            item.id,
            item.username.trim().toLowerCase(),
            String(item.displayUsername || item.username).trim(),
            item.email.trim().toLowerCase(),
            item.passwordSalt,
            item.passwordHash,
            'Customer Banking',
            1,
            DEFAULT_CUSTOMER_BALANCE,
            String(item.createdAt || now),
            String(item.updatedAt || now)
          );
        }
      }
    } catch {
      // Ignore malformed legacy file
    }
  }

  public async getRegisteredRole(identifier: string): Promise<UserRole | null> {
    const norm = identifier.trim().toLowerCase();
    if (!norm) return null;

    if (this.getMongoUri()) {
      const { users } = await this.getMongoCollections();
      const doc = await users.findOne(
        { $or: [{ username: norm }, { email: norm }] },
        { projection: { role: 1 } }
      );
      return doc?.role ?? null;
    }

    const db = this.getSqliteDb();
    const row = db
      .prepare('SELECT role FROM users WHERE username = ? OR email = ? LIMIT 1')
      .get(norm, norm) as { role: UserRole } | undefined;
    return row?.role ?? null;
  }

  public async isRegisteredUsername(identifier: string): Promise<boolean> {
    return (await this.getRegisteredRole(identifier)) !== null;
  }

  public async register(input: {
    username: string;
    email: string;
    password: string;
    role?: UserRole;
  }): Promise<{ ok: true; user: SafeRegisteredUser } | { ok: false; status: number; message: string }> {
    const rawUsername = input.username.trim();
    const normUsername = rawUsername.toLowerCase();
    const normEmail = input.email.trim().toLowerCase();
    const password = input.password;
    const role: UserRole = input.role === 'Bank Staff' ? 'Bank Staff' : 'Customer Banking';
    const initialBalance = role === 'Customer Banking' ? DEFAULT_CUSTOMER_BALANCE : 0;

    if (!USERNAME_RE.test(rawUsername)) {
      return {
        ok: false,
        status: 400,
        message: 'Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.',
      };
    }
    if (!EMAIL_RE.test(normEmail)) {
      return {
        ok: false,
        status: 400,
        message: 'Please enter a valid email address.',
      };
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return {
        ok: false,
        status: 400,
        message: 'Password must be between 6 and 128 characters.',
      };
    }

    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    const id = `usr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

    if (this.getMongoUri()) {
      const { users } = await this.getMongoCollections();
      const existingUsername = await users.findOne(
        { username: normUsername },
        { projection: { _id: 1 } }
      );
      if (existingUsername) {
        return {
          ok: false,
          status: 409,
          message: 'That username is already registered. Please sign in or choose another.',
        };
      }
      const existingEmail = await users.findOne(
        { email: normEmail },
        { projection: { _id: 1 } }
      );
      if (existingEmail) {
        return {
          ok: false,
          status: 409,
          message: 'An account with that email is already registered.',
        };
      }

      const doc: MongoUserDoc = {
        id,
        username: normUsername,
        displayUsername: rawUsername,
        email: normEmail,
        passwordSalt: salt,
        passwordHash: hash,
        role,
        verified: false,
        balance: initialBalance,
        createdAt: now,
        updatedAt: now,
      };
      await users.insertOne(doc);

      return {
        ok: true,
        user: docToSafeUser(doc),
      };
    }

    const db = this.getSqliteDb();
    const existingUsername = db
      .prepare('SELECT 1 FROM users WHERE username = ? LIMIT 1')
      .get(normUsername);
    if (existingUsername) {
      return {
        ok: false,
        status: 409,
        message: 'That username is already registered. Please sign in or choose another.',
      };
    }

    const existingEmail = db
      .prepare('SELECT 1 FROM users WHERE email = ? LIMIT 1')
      .get(normEmail);
    if (existingEmail) {
      return {
        ok: false,
        status: 409,
        message: 'An account with that email is already registered.',
      };
    }

    db.prepare(`
      INSERT INTO users (
        id, username, display_username, email,
        password_salt, password_hash, role, verified, balance, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, normUsername, rawUsername, normEmail, salt, hash, role, 0, initialBalance, now, now);

    return {
      ok: true,
      user: {
        id,
        username: normUsername,
        displayUsername: rawUsername,
        email: normEmail,
        role,
        verified: false,
        balance: initialBalance,
        createdAt: now,
        updatedAt: now,
      },
    };
  }

  public async verifyLogin(
    identifier: string,
    password: string,
    expectedRole: UserRole = 'Customer Banking'
  ): Promise<{
    ok: boolean;
    pendingVerification?: boolean;
    user?: SafeRegisteredUser;
  }> {
    const norm = identifier.trim().toLowerCase();
    if (!norm || typeof password !== 'string') {
      return { ok: false };
    }

    let safeUser: SafeRegisteredUser | undefined;
    let salt = '';
    let hash = '';

    if (this.getMongoUri()) {
      const { users } = await this.getMongoCollections();
      const doc = await users.findOne({ $or: [{ username: norm }, { email: norm }] });
      if (!doc || doc.role !== expectedRole) {
        return { ok: false };
      }
      salt = doc.passwordSalt;
      hash = doc.passwordHash;
      safeUser = docToSafeUser(doc);
    } else {
      const db = this.getSqliteDb();
      const row = db
        .prepare('SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1')
        .get(norm, norm) as UserRow | undefined;
      if (!row || row.role !== expectedRole) {
        return { ok: false };
      }
      salt = row.password_salt;
      hash = row.password_hash;
      safeUser = rowToSafeUser(row);
    }

    const valid = verifyPasswordHash(password, salt, hash);
    if (!valid) {
      return { ok: false };
    }

    if (!safeUser.verified) {
      return { ok: false, pendingVerification: true, user: safeUser };
    }

    return { ok: true, user: safeUser };
  }

  public async resetPassword(input: {
    username: string;
    email: string;
    newPassword: string;
  }): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
    const normUsername = input.username.trim().toLowerCase();
    const normEmail = input.email.trim().toLowerCase();
    const newPassword = input.newPassword;

    if (!normUsername || !EMAIL_RE.test(normEmail)) {
      return {
        ok: false,
        status: 400,
        message: 'Please enter a valid username and email address.',
      };
    }
    if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
      return {
        ok: false,
        status: 400,
        message: 'New password must be between 6 and 128 characters.',
      };
    }

    const { salt, hash } = hashPassword(newPassword);
    const now = new Date().toISOString();

    if (this.getMongoUri()) {
      const { users } = await this.getMongoCollections();
      const res = await users.updateOne(
        { username: normUsername, email: normEmail },
        { $set: { passwordSalt: salt, passwordHash: hash, updatedAt: now } }
      );
      if (res.matchedCount === 0) {
        return {
          ok: false,
          status: 404,
          message: 'No registered user matches that username and email.',
        };
      }
      return { ok: true };
    }

    const db = this.getSqliteDb();
    const row = db
      .prepare('SELECT id FROM users WHERE username = ? AND email = ? LIMIT 1')
      .get(normUsername, normEmail) as { id: string } | undefined;

    if (!row) {
      return {
        ok: false,
        status: 404,
        message: 'No registered user matches that username and email.',
      };
    }

    db.prepare('UPDATE users SET password_salt = ?, password_hash = ?, updated_at = ? WHERE id = ?')
      .run(salt, hash, now, row.id);

    return { ok: true };
  }

  public async listUsersByRole(role: UserRole): Promise<SafeRegisteredUser[]> {
    if (this.getMongoUri()) {
      const { users } = await this.getMongoCollections();
      const docs = await users
        .find({ role }, { projection: { _id: 0, passwordSalt: 0, passwordHash: 0 } })
        .sort({ createdAt: -1 })
        .toArray();
      return docs.map((d) => ({
        id: d.id,
        username: d.username,
        displayUsername: d.displayUsername,
        email: d.email,
        role: d.role,
        verified: Boolean(d.verified),
        balance: Number(d.balance ?? DEFAULT_CUSTOMER_BALANCE),
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      }));
    }

    const db = this.getSqliteDb();
    const rows = db
      .prepare('SELECT * FROM users WHERE role = ? ORDER BY created_at DESC')
      .all(role) as unknown as UserRow[];
    return rows.map(rowToSafeUser);
  }

  public async setVerificationStatus(
    username: string,
    role: UserRole,
    approve: boolean
  ): Promise<{ ok: true; action: 'approved' | 'rejected' } | { ok: false; status: number; message: string }> {
    const norm = username.trim().toLowerCase();
    const now = new Date().toISOString();

    if (this.getMongoUri()) {
      const { users } = await this.getMongoCollections();
      if (approve) {
        const res = await users.updateOne(
          { username: norm, role },
          { $set: { verified: true, updatedAt: now } }
        );
        if (res.matchedCount === 0) {
          return { ok: false, status: 404, message: 'Account not found.' };
        }
        return { ok: true, action: 'approved' };
      } else {
        const res = await users.deleteOne({ username: norm, role, verified: false });
        if (res.deletedCount === 0) {
          return { ok: false, status: 404, message: 'Pending account not found.' };
        }
        return { ok: true, action: 'rejected' };
      }
    }

    const db = this.getSqliteDb();
    if (approve) {
      const res = db
        .prepare('UPDATE users SET verified = 1, updated_at = ? WHERE username = ? AND role = ?')
        .run(now, norm, role);
      if (res.changes === 0) {
        return { ok: false, status: 404, message: 'Account not found.' };
      }
      return { ok: true, action: 'approved' };
    } else {
      const res = db
        .prepare('DELETE FROM users WHERE username = ? AND role = ? AND verified = 0')
        .run(norm, role);
      if (res.changes === 0) {
        return { ok: false, status: 404, message: 'Pending account not found.' };
      }
      return { ok: true, action: 'rejected' };
    }
  }

  public async getUserSummary(username: string): Promise<SafeRegisteredUser | null> {
    const norm = username.trim().toLowerCase();
    if (!norm) return null;

    if (this.getMongoUri()) {
      const { users } = await this.getMongoCollections();
      const doc = await users.findOne({ username: norm });
      return doc ? docToSafeUser(doc) : null;
    }

    const db = this.getSqliteDb();
    const row = db
      .prepare('SELECT * FROM users WHERE username = ? LIMIT 1')
      .get(norm) as UserRow | undefined;
    return row ? rowToSafeUser(row) : null;
  }

  public async transferMoney(input: {
    fromUsername: string;
    toUsername: string;
    amount: number;
    note?: string;
  }): Promise<
    | { ok: true; transaction: BankTransaction; senderBalance: number }
    | { ok: false; status: number; message: string }
  > {
    const fromNorm = input.fromUsername.trim().toLowerCase();
    const toNorm = input.toUsername.trim().toLowerCase();
    const amount = Number(input.amount);
    const note = String(input.note || '').trim().slice(0, 120);

    if (!fromNorm || !toNorm) {
      return { ok: false, status: 400, message: 'Recipient username is required.' };
    }
    if (fromNorm === toNorm) {
      return { ok: false, status: 400, message: 'You cannot send money to your own account.' };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, status: 400, message: 'Amount must be greater than zero.' };
    }
    if (amount > 10_000_000) {
      return { ok: false, status: 400, message: 'Amount exceeds single-transfer limit (₹1,00,00,000).' };
    }

    const now = new Date().toISOString();
    const txId = `TX-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    if (this.getMongoUri()) {
      const { users, transactions } = await this.getMongoCollections();
      const sender = await users.findOne({ username: fromNorm, role: 'Customer Banking' });
      if (!sender || !sender.verified) {
        return { ok: false, status: 403, message: 'Sender account is not verified.' };
      }
      const recipient = await users.findOne({ username: toNorm, role: 'Customer Banking' });
      if (!recipient) {
        return { ok: false, status: 404, message: `No Customer Banking user found with username "${input.toUsername}".` };
      }
      if (!recipient.verified) {
        return { ok: false, status: 400, message: `Recipient "${recipient.displayUsername}" is not yet verified by Bank Staff.` };
      }
      const currentBalance = Number(sender.balance ?? DEFAULT_CUSTOMER_BALANCE);
      if (currentBalance < amount) {
        return { ok: false, status: 400, message: `Insufficient balance (available: ₹${currentBalance.toLocaleString('en-IN')}).` };
      }

      const debitRes = await users.updateOne(
        { username: fromNorm, balance: { $gte: amount } },
        { $inc: { balance: -amount }, $set: { updatedAt: now } }
      );
      if (debitRes.modifiedCount === 0) {
        return { ok: false, status: 400, message: 'Insufficient balance for this transfer.' };
      }
      await users.updateOne(
        { username: toNorm },
        { $inc: { balance: amount }, $set: { updatedAt: now } }
      );

      const tx: BankTransaction = {
        id: txId,
        fromUsername: sender.username,
        fromDisplayUsername: sender.displayUsername,
        toUsername: recipient.username,
        toDisplayUsername: recipient.displayUsername,
        amount,
        note,
        status: amount >= 200000 ? 'flagged' : 'completed',
        createdAt: now,
      };
      await transactions.insertOne(tx);

      return {
        ok: true,
        transaction: tx,
        senderBalance: currentBalance - amount,
      };
    }

    const db = this.getSqliteDb();
    const sender = db
      .prepare('SELECT * FROM users WHERE username = ? AND role = ? LIMIT 1')
      .get(fromNorm, 'Customer Banking') as UserRow | undefined;
    if (!sender || !sender.verified) {
      return { ok: false, status: 403, message: 'Sender account is not verified.' };
    }
    const recipient = db
      .prepare('SELECT * FROM users WHERE username = ? AND role = ? LIMIT 1')
      .get(toNorm, 'Customer Banking') as UserRow | undefined;
    if (!recipient) {
      return { ok: false, status: 404, message: `No Customer Banking user found with username "${input.toUsername}".` };
    }
    if (!recipient.verified) {
      return { ok: false, status: 400, message: `Recipient "${recipient.display_username}" is not yet verified by Bank Staff.` };
    }

    const currentBalance = Number(sender.balance ?? DEFAULT_CUSTOMER_BALANCE);
    if (currentBalance < amount) {
      return { ok: false, status: 400, message: `Insufficient balance (available: ₹${currentBalance.toLocaleString('en-IN')}).` };
    }

    const status: 'completed' | 'flagged' = amount >= 200000 ? 'flagged' : 'completed';
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET balance = balance - ?, updated_at = ? WHERE username = ?')
        .run(amount, now, fromNorm);
      db.prepare('UPDATE users SET balance = balance + ?, updated_at = ? WHERE username = ?')
        .run(amount, now, toNorm);
      db.prepare(`
        INSERT INTO transactions (
          id, from_username, from_display_username, to_username, to_display_username,
          amount, note, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        txId,
        sender.username,
        sender.display_username,
        recipient.username,
        recipient.display_username,
        amount,
        note,
        status,
        now
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return {
      ok: true,
      transaction: {
        id: txId,
        fromUsername: sender.username,
        fromDisplayUsername: sender.display_username,
        toUsername: recipient.username,
        toDisplayUsername: recipient.display_username,
        amount,
        note,
        status,
        createdAt: now,
      },
      senderBalance: currentBalance - amount,
    };
  }

  public async listTransactions(usernameFilter?: string): Promise<BankTransaction[]> {
    const norm = usernameFilter?.trim().toLowerCase();

    if (this.getMongoUri()) {
      const { transactions } = await this.getMongoCollections();
      const query = norm
        ? { $or: [{ fromUsername: norm }, { toUsername: norm }] }
        : {};
      return transactions
        .find(query, { projection: { _id: 0 } })
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray();
    }

    const db = this.getSqliteDb();
    const rows = norm
      ? (db
          .prepare(
            'SELECT * FROM transactions WHERE from_username = ? OR to_username = ? ORDER BY created_at DESC LIMIT 100'
          )
          .all(norm, norm) as unknown as TransactionRow[])
      : (db
          .prepare('SELECT * FROM transactions ORDER BY created_at DESC LIMIT 100')
          .all() as unknown as TransactionRow[]);

    return rows.map(txRowToTransaction);
  }
}

export const userStore = new BankingUserStore();
