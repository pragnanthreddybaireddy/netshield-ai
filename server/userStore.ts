import crypto from 'crypto';
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'path';

export interface RegisteredUser {
  id: string;
  username: string; // normalized lowercase
  displayUsername: string;
  email: string; // normalized lowercase
  passwordSalt: string;
  passwordHash: string;
  role: 'Customer Banking';
  createdAt: string;
  updatedAt: string;
}

type SafeRegisteredUser = Omit<RegisteredUser, 'passwordSalt' | 'passwordHash'>;

interface UserRow {
  id: string;
  username: string;
  display_username: string;
  email: string;
  password_salt: string;
  password_hash: string;
  role: 'Customer Banking';
  created_at: string;
  updated_at: string;
}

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
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

class BankingUserStore {
  private db: DatabaseSync;

  constructor() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    this.db = new DatabaseSync(SQLITE_DB_PATH);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_username TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'Customer Banking',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);
      CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
    `);
    this.migrateLegacyJsonIfNeeded();
  }

  private migrateLegacyJsonIfNeeded(): void {
    try {
      if (!fs.existsSync(LEGACY_USERS_DB_PATH)) return;
      const raw = fs.readFileSync(LEGACY_USERS_DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return;

      const insert = this.db.prepare(`
        INSERT OR IGNORE INTO users (
          id, username, display_username, email,
          password_salt, password_hash, role, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            String(item.createdAt || now),
            String(item.updatedAt || now)
          );
        }
      }
    } catch {
      // Ignore malformed legacy file
    }
  }

  public isRegisteredUsername(identifier: string): boolean {
    const norm = identifier.trim().toLowerCase();
    if (!norm) return false;
    const row = this.db
      .prepare('SELECT 1 FROM users WHERE username = ? OR email = ? LIMIT 1')
      .get(norm, norm);
    return Boolean(row);
  }

  public register(input: {
    username: string;
    email: string;
    password: string;
  }): { ok: true; user: SafeRegisteredUser } | { ok: false; status: number; message: string } {
    const rawUsername = input.username.trim();
    const normUsername = rawUsername.toLowerCase();
    const normEmail = input.email.trim().toLowerCase();
    const password = input.password;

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

    const existingUsername = this.db
      .prepare('SELECT 1 FROM users WHERE username = ? LIMIT 1')
      .get(normUsername);
    if (existingUsername) {
      return {
        ok: false,
        status: 409,
        message: 'That username is already registered. Please sign in or choose another.',
      };
    }

    const existingEmail = this.db
      .prepare('SELECT 1 FROM users WHERE email = ? LIMIT 1')
      .get(normEmail);
    if (existingEmail) {
      return {
        ok: false,
        status: 409,
        message: 'An account with that email is already registered.',
      };
    }

    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    const id = `usr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

    this.db
      .prepare(`
        INSERT INTO users (
          id, username, display_username, email,
          password_salt, password_hash, role, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(id, normUsername, rawUsername, normEmail, salt, hash, 'Customer Banking', now, now);

    return {
      ok: true,
      user: {
        id,
        username: normUsername,
        displayUsername: rawUsername,
        email: normEmail,
        role: 'Customer Banking',
        createdAt: now,
        updatedAt: now,
      },
    };
  }

  public verifyLogin(identifier: string, password: string): {
    ok: boolean;
    user?: SafeRegisteredUser;
  } {
    const norm = identifier.trim().toLowerCase();
    if (!norm || typeof password !== 'string') {
      return { ok: false };
    }

    const row = this.db
      .prepare('SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1')
      .get(norm, norm) as UserRow | undefined;

    if (!row) {
      return { ok: false };
    }

    const valid = verifyPasswordHash(password, row.password_salt, row.password_hash);
    if (!valid) {
      return { ok: false };
    }

    return { ok: true, user: rowToSafeUser(row) };
  }

  public resetPassword(input: {
    username: string;
    email: string;
    newPassword: string;
  }): { ok: true } | { ok: false; status: number; message: string } {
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

    const row = this.db
      .prepare('SELECT id FROM users WHERE username = ? AND email = ? LIMIT 1')
      .get(normUsername, normEmail) as { id: string } | undefined;

    if (!row) {
      return {
        ok: false,
        status: 404,
        message: 'No registered user matches that username and email.',
      };
    }

    const { salt, hash } = hashPassword(newPassword);
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE users SET password_salt = ?, password_hash = ?, updated_at = ? WHERE id = ?')
      .run(salt, hash, now, row.id);

    return { ok: true };
  }
}

export const userStore = new BankingUserStore();
