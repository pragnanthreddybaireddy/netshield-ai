import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { agentEngine } from './agentEngine.ts';
import { userStore } from './userStore.ts';
import type { ScenarioType } from '../src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envFilePath = path.resolve(__dirname, '..', '.env');
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath);
}

export function createApp(): express.Express {
  const app = express();

  app.use(express.json());
  app.use('/api', async (req, _res, next) => {
    try {
      const shouldRefresh = Boolean(process.env.VERCEL) && req.method === 'GET';
      await agentEngine.ensureHydrated(shouldRefresh);
    } catch {
      // Continue with local state if MongoDB is temporarily unreachable
    }
    next();
  });

  // --- Banking Portal definitions (staff/admin credentials loaded from .env, never registered by users) ---
  // Customer Banking ('net-banking') authenticates exclusively against registered users in SQLite userStore.
  const BANK_PORTALS: Record<
    string,
    { name: string; username?: string; password?: string; critical: boolean }
  > = {
    'net-banking': {
      name: 'Customer Banking',
      critical: false,
    },
    'staff-teller': {
      name: 'Bank Staff',
      username: process.env.BANK_STAFF_USERNAME?.trim() || 'arryan',
      password: process.env.BANK_STAFF_PASSWORD || 'arryan@2026',
      critical: true,
    },
    'wire-approval': {
      name: 'Money Transfer',
      username: process.env.WIRE_APPROVAL_USERNAME?.trim() || 'harsha',
      password: process.env.WIRE_APPROVAL_PASSWORD || 'harsha@2026',
      critical: true,
    },
    'bank-admin': {
      name: 'Bank Admin',
      username: process.env.BANK_ADMIN_USERNAME?.trim() || 'pragnanth',
      password: process.env.BANK_ADMIN_PASSWORD || 'pragnanth@2026',
      critical: true,
    },
  };

  const USER_ASSIGNED_PORTAL: Record<string, string> = {};
  for (const [portalId, portal] of Object.entries(BANK_PORTALS)) {
    if (portal.username) {
      USER_ASSIGNED_PORTAL[portal.username.toLowerCase()] = portalId;
    }
  }
  const bankAdminName = BANK_PORTALS['bank-admin'].username || 'pragnanth';
  const bankStaffName = BANK_PORTALS['staff-teller'].username || 'arryan';

  // Single-use expiring CAPTCHA challenges for password reset (never expose answers to client)
  const captchaChallenges = new Map<string, { answer: number; expiresAt: number }>();
  const CAPTCHA_TTL_MS = 5 * 60 * 1000;

  function pruneExpiredCaptchas(): void {
    const now = Date.now();
    for (const [id, entry] of Array.from(captchaChallenges.entries())) {
      if (entry.expiresAt <= now) {
        captchaChallenges.delete(id);
      }
    }
  }

  // Track recent failed attempts per IP+username within a 5-minute window
  const loginFailures = new Map<string, number[]>();
  const WINDOW_MS = 5 * 60 * 1000;

  function getClientIp(req: express.Request): string {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim();
    }
    return (req.socket?.remoteAddress || '127.0.0.1').replace('::ffff:', '');
  }

  function recordFailure(key: string): number {
    const now = Date.now();
    const list = (loginFailures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    list.push(now);
    loginFailures.set(key, list);
    return list.length;
  }

  function getFailureCount(key: string): number {
    const now = Date.now();
    const list = (loginFailures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    loginFailures.set(key, list);
    return list.length;
  }

  const ALLOWED_GEO_IDS = new Set([
    'in-telangana',
    'in-del',
    'in-blr',
    'uk-lon',
    'ae-dxb',
    'cn-bj',
    'us-west',
    'jp-tyo',
    'us-east',
    'us-mid',
    'mx-cen',
    'br-se',
    'de-fra',
    'es-mad',
    'ua-kyv',
    'tr-ist',
    'ao-lad',
    'cn-sz',
    'au-syd',
  ]);

  function getSourceGeoId(raw: unknown): string {
    if (typeof raw === 'string' && ALLOWED_GEO_IDS.has(raw.trim())) {
      return raw.trim();
    }
    return 'in-telangana';
  }

  // --- REST API endpoints for NetShield AI Autonomous Agent ---
  app.get('/api/status', (_req, res) => {
    res.json(agentEngine.getSnapshot());
  });

  app.post('/api/agent/start', (_req, res) => {
    res.json(agentEngine.start());
  });

  app.post('/api/agent/stop', (_req, res) => {
    res.json(agentEngine.stop());
  });

  app.post('/api/agent/reset', async (_req, res) => {
    loginFailures.clear();
    const snapshot = agentEngine.reset();
    await agentEngine.flushMongo();
    res.json(snapshot);
  });

  app.post('/api/agent/inject', async (req, res) => {
    const raw = req.body?.scenario;
    const valid: ScenarioType[] = ['brute_force', 'data_transfer', 'normal'];
    const scenario: ScenarioType = valid.includes(raw) ? raw : 'brute_force';
    const event = agentEngine.runAutonomousCycle(scenario);
    await agentEngine.flushMongo();
    res.json({
      event,
      snapshot: agentEngine.getSnapshot(),
    });
  });

  // --- Real External Portal Ingestion API (usable by Banking/Corporate/Campus backends) ---
  app.post('/api/ingest', (req, res) => {
    const body = req.body ?? {};
    const valid: ScenarioType[] = [
      'brute_force',
      'data_transfer',
      'unusual_location',
      'unauthorized_access',
      'registration_declined',
      'normal',
    ];
    const scenario: ScenarioType = valid.includes(body.scenario)
      ? body.scenario
      : 'normal';
    const sourceIp =
      typeof body.sourceIp === 'string' && body.sourceIp.trim()
        ? body.sourceIp.trim()
        : getClientIp(req);

    const result = agentEngine.ingestExternalEvent({
      scenario,
      sourceIp,
      sourceGeoId: getSourceGeoId(body.sourceGeoId),
      targetIp: typeof body.targetIp === 'string' ? body.targetIp : '10.0.10.25',
      portalName: typeof body.portalName === 'string' ? body.portalName : undefined,
      targetAccount: typeof body.targetAccount === 'string' ? body.targetAccount : undefined,
      protocol: typeof body.protocol === 'string' ? body.protocol : 'HTTPS',
      port: Number.isFinite(body.port) ? Number(body.port) : 443,
      failedLogins: Number(body.failedLogins) || 0,
      dataTransferMB: Number(body.dataTransferMB) || 0,
      isOffHours: Boolean(body.isOffHours),
      isTrustedSubnet: Boolean(body.isTrustedSubnet),
      isCriticalTarget: Boolean(body.isCriticalTarget),
      previousLocation: typeof body.previousLocation === 'string' ? body.previousLocation : undefined,
      travelDistanceKm: Number.isFinite(body.travelDistanceKm) ? Number(body.travelDistanceKm) : undefined,
      targetResource: typeof body.targetResource === 'string' ? body.targetResource : undefined,
      isCriticalPolicyViolation: Boolean(body.isCriticalPolicyViolation),
    });

    res.json(result);
  });

  // --- Swetha Trusted Bank: CAPTCHA challenge, Registration & Password Reset ---
  app.get('/api/portal/captcha', (_req, res) => {
    pruneExpiredCaptchas();
    const a = crypto.randomInt(1, 10);
    const b = crypto.randomInt(1, 10);
    const captchaId = crypto.randomBytes(12).toString('hex');
    captchaChallenges.set(captchaId, {
      answer: a + b,
      expiresAt: Date.now() + CAPTCHA_TTL_MS,
    });
    res.json({
      captchaId,
      question: `${a} + ${b} = ?`,
    });
  });

  app.post('/api/portal/register', async (req, res) => {
    const username = String(req.body?.username || '');
    const normUsername = username.trim().toLowerCase();
    const email = String(req.body?.email || '');
    const password = String(req.body?.password || '');
    const requestedRole = req.body?.role === 'Bank Staff' ? 'Bank Staff' : 'Customer Banking';
    const sourceIp = getClientIp(req);
    const sourceGeoId = getSourceGeoId(req.body?.sourceGeoId);

    if (normUsername && agentEngine.isBlocked(sourceIp, normUsername)) {
      agentEngine.ingestExternalEvent({
        scenario: 'registration_declined',
        sourceIp,
        sourceGeoId,
        portalName: 'Swetha Trusted Bank · Registration',
        targetAccount: normUsername,
        protocol: 'HTTPS',
        port: 443,
        failedLogins: 0,
        dataTransferMB: 0.1,
        isOffHours: false,
        isTrustedSubnet: false,
        isCriticalTarget: true,
      });
      res.status(403).json({
        registered: false,
        blocked: true,
        message: `Registration blocked by NetShield AI (R6: Declined Registration Policy). Please send an unblock request to Bank Admin (${bankAdminName}).`,
      });
      return;
    }

    if (Object.prototype.hasOwnProperty.call(USER_ASSIGNED_PORTAL, normUsername)) {
      res.status(409).json({
        registered: false,
        message: 'That username is reserved for built-in Bank Admin or Staff accounts and cannot be registered.',
      });
      return;
    }

    const result = await userStore.register({ username, email, password, role: requestedRole });
    if (!result.ok) {
      res.status(result.status).json({
        registered: false,
        message: result.message,
      });
      return;
    }

    res.status(201).json({
      registered: true,
      user: result.user,
      message:
        requestedRole === 'Bank Staff'
          ? `Staff join request submitted! Please ask Bank Admin (${bankAdminName}) to verify your account before you can sign in.`
          : `Account created! Please ask Bank Staff (${bankStaffName}) to verify your registration before you can sign in.`,
    });
  });

  app.post('/api/portal/forgot-password', async (req, res) => {
    pruneExpiredCaptchas();
    const username = String(req.body?.username || '').trim();
    const email = String(req.body?.email || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const captchaId = String(req.body?.captchaId || '').trim();
    const rawAnswer = String(req.body?.captchaAnswer ?? '').trim();

    if (!captchaId || !rawAnswer) {
      res.status(400).json({
        reset: false,
        message: 'Please complete the "I\'m not a robot" verification.',
      });
      return;
    }

    const challenge = captchaChallenges.get(captchaId);
    // Single-use: consume immediately upon verification attempt
    captchaChallenges.delete(captchaId);

    if (!challenge || challenge.expiresAt <= Date.now()) {
      res.status(400).json({
        reset: false,
        message: 'Verification expired. Please complete the "I\'m not a robot" check again.',
      });
      return;
    }

    const numericAnswer = Number(rawAnswer);
    if (!Number.isFinite(numericAnswer) || numericAnswer !== challenge.answer) {
      res.status(400).json({
        reset: false,
        message: 'Incorrect verification answer. Please try again.',
      });
      return;
    }

    if (Object.prototype.hasOwnProperty.call(USER_ASSIGNED_PORTAL, username.toLowerCase())) {
      res.status(403).json({
        reset: false,
        message: 'Built-in Bank Admin and Staff credentials are managed via environment configuration.',
      });
      return;
    }

    const result = await userStore.resetPassword({ username, email, newPassword });
    if (!result.ok) {
      res.status(result.status).json({
        reset: false,
        message: result.message,
      });
      return;
    }

    // Clear recent login failures for this account after successful password reset
    const normUsername = username.toLowerCase();
    for (const key of Array.from(loginFailures.keys())) {
      if (key.endsWith(`::${normUsername}`)) {
        loginFailures.delete(key);
      }
    }

    res.json({
      reset: true,
      message: 'Password updated successfully. Please sign in with your new password.',
    });
  });

  // --- Swetha Trusted Bank: Real Login Handler Connected to NetShield AI ---
  app.post('/api/portal/login', async (req, res) => {
    const portalId = String(req.body?.portalId || 'net-banking');
    const portal = BANK_PORTALS[portalId] ?? BANK_PORTALS['net-banking'];
    const rawUsername = String(req.body?.username || '').trim();
    const normUsername = rawUsername.toLowerCase();
    const password = String(req.body?.password || '');
    const sourceIp = getClientIp(req);
    const sourceGeoId = getSourceGeoId(req.body?.sourceGeoId);
    const hour = new Date().getHours();
    const isOffHours = hour < 8 || hour >= 20;

    if (!rawUsername || !password) {
      res.status(400).json({
        authenticated: false,
        blocked: false,
        failedLogins: 0,
        message: 'Please enter your username and password.',
      });
      return;
    }

    const key = `${sourceIp}::${normUsername}`;

    // 1. Check blocklist FIRST (even a correct password is rejected while blocked)
    const blockedRecord = agentEngine.isBlocked(sourceIp, normUsername);
    if (blockedRecord) {
      const result = agentEngine.ingestExternalEvent({
        scenario: 'brute_force',
        sourceIp,
        sourceGeoId,
        portalName: `Swetha Trusted Bank · ${portal.name}`,
        targetAccount: normUsername,
        protocol: 'HTTPS',
        port: 443,
        failedLogins: Math.max(5, getFailureCount(key)),
        dataTransferMB: 0.4,
        isOffHours,
        isTrustedSubnet: false,
        isCriticalTarget: portal.critical,
      });
      res.status(403).json({
        authenticated: false,
        decision: result.decision,
        blocked: true,
        failedLogins: getFailureCount(key),
        sourceIp,
        sourceGeoId,
        locationLabel: `${result.event.sourceGeo.city}, ${result.event.sourceGeo.country}`,
        message: `Access blocked by ShieldX. Please send an unblock request to Bank Admin (${bankAdminName}).`,
      });
      return;
    }

    // 2. Enforce strict portal isolation: each username accesses only its respective portal
    const registeredRole = await userStore.getRegisteredRole(normUsername);
    const assignedPortal = registeredRole
      ? registeredRole === 'Bank Staff'
        ? 'staff-teller'
        : 'net-banking'
      : USER_ASSIGNED_PORTAL[normUsername];
    if (assignedPortal !== undefined && assignedPortal !== portalId) {
      const resourcePath =
        portalId === 'bank-admin'
          ? '/admin/settings'
          : portalId === 'wire-approval'
            ? '/wire/approve'
            : portalId === 'staff-teller'
              ? '/teller/console'
              : '/customer/portal';
      const result = agentEngine.ingestExternalEvent({
        scenario: 'unauthorized_access',
        sourceIp,
        sourceGeoId,
        portalName: `Swetha Trusted Bank · ${portal.name}`,
        targetAccount: normUsername,
        protocol: 'HTTPS',
        port: 443,
        failedLogins: 0,
        dataTransferMB: 0.2,
        isOffHours,
        isTrustedSubnet: false,
        isCriticalTarget: true,
        targetResource: resourcePath,
        isCriticalPolicyViolation: true,
      });
      res.status(403).json({
        authenticated: false,
        decision: result.decision,
        blocked: result.blocked,
        failedLogins: 0,
        sourceIp,
        sourceGeoId,
        locationLabel: `${result.event.sourceGeo.city}, ${result.event.sourceGeo.country}`,
        message: `Unauthorized access: ${rawUsername} does not have permission for ${resourcePath}. Blocked by ShieldX — please send an unblock request to Bank Admin (${bankAdminName}).`,
      });
      return;
    }

    // 3. Verify credentials server-side (never forward or log raw passwords)
    let isValid = false;
    let pendingVerificationMessage: string | null = null;
    let displayUsername = rawUsername;
    let accountBalance: number | undefined;

    if (portalId === 'net-banking') {
      const auth = await userStore.verifyLogin(normUsername, password, 'Customer Banking');
      if (auth.pendingVerification) {
        pendingVerificationMessage = `Your registration is pending verification. Please ask Bank Staff (${bankStaffName}) to verify your account.`;
      } else {
        isValid = auth.ok;
        if (auth.user) {
          displayUsername = auth.user.displayUsername;
          accountBalance = auth.user.balance;
        }
      }
    } else if (portalId === 'staff-teller') {
      const matchesBuiltIn =
        Boolean(portal.username) &&
        normUsername === portal.username?.toLowerCase() &&
        password === portal.password;
      if (matchesBuiltIn) {
        isValid = true;
      } else {
        const auth = await userStore.verifyLogin(normUsername, password, 'Bank Staff');
        if (auth.pendingVerification) {
          pendingVerificationMessage = `Your Bank Staff account is pending verification. Please ask Bank Admin (${bankAdminName}) to verify your account.`;
        } else {
          isValid = auth.ok;
          if (auth.user) {
            displayUsername = auth.user.displayUsername;
          }
        }
      }
    } else {
      isValid =
        Boolean(portal.username) &&
        normUsername === portal.username?.toLowerCase() &&
        password === portal.password;
    }

    if (pendingVerificationMessage) {
      res.status(403).json({
        authenticated: false,
        blocked: false,
        pendingVerification: true,
        failedLogins: 0,
        sourceIp,
        sourceGeoId,
        message: pendingVerificationMessage,
      });
      return;
    }

    if (isValid) {
      loginFailures.delete(key);

      // 3a. Check Unusual Login Location (Impossible Travel) against previous login city
      const travel = agentEngine.checkImpossibleTravel(normUsername, sourceGeoId);
      if (travel.detected) {
        const result = agentEngine.ingestExternalEvent({
          scenario: 'unusual_location',
          sourceIp,
          sourceGeoId,
          portalName: `Swetha Trusted Bank · ${portal.name}`,
          targetAccount: normUsername,
          protocol: 'HTTPS',
          port: 443,
          failedLogins: 0,
          dataTransferMB: 0.4,
          isOffHours,
          isTrustedSubnet: false,
          isCriticalTarget: portal.critical || travel.critical,
          previousLocation: travel.prevLocation,
          travelDistanceKm: travel.distanceKm,
          isCriticalPolicyViolation: travel.critical,
        });
        const newCity = `${result.event.sourceGeo.city}, ${result.event.sourceGeo.country}`;
        const status = result.blocked ? 403 : 429;
        res.status(status).json({
          authenticated: false,
          decision: result.decision,
          blocked: result.blocked,
          retryAfterSeconds: result.retryAfterSeconds,
          failedLogins: 0,
          sourceIp,
          sourceGeoId,
          locationLabel: newCity,
          previousLocation: travel.prevLocation,
          travelDistanceKm: travel.distanceKm,
          message: travel.critical
            ? `Impossible travel detected: ${travel.prevLocation} → ${newCity} (${travel.distanceKm} km). Blocked by NetShield AI — please send an unblock request to Bank Admin (${bankAdminName}).`
            : `Unusual login location: ${travel.prevLocation} → ${newCity} (${travel.distanceKm} km). Cooldown applied.`,
        });
        return;
      }

      agentEngine.recordUserLocation(normUsername, sourceGeoId);
      const result = agentEngine.ingestExternalEvent({
        scenario: 'normal',
        sourceIp,
        sourceGeoId,
        portalName: `Swetha Trusted Bank · ${portal.name}`,
        targetAccount: normUsername,
        protocol: 'HTTPS',
        port: 443,
        failedLogins: 0,
        dataTransferMB: 1.2,
        isOffHours: false,
        isTrustedSubnet: true,
        isCriticalTarget: portal.critical,
      });
      res.json({
        authenticated: true,
        username: displayUsername,
        balance: accountBalance,
        decision: result.decision,
        blocked: false,
        failedLogins: 0,
        sourceIp,
        sourceGeoId,
        locationLabel: `${result.event.sourceGeo.city}, ${result.event.sourceGeo.country}`,
      });
      return;
    }

    // 4. Record failure and ask NetShield AI to reason & decide
    const failedLogins = recordFailure(key);
    const result = agentEngine.ingestExternalEvent({
      scenario: failedLogins >= 3 ? 'brute_force' : 'normal',
      sourceIp,
      sourceGeoId,
      portalName: `Swetha Trusted Bank · ${portal.name}`,
      targetAccount: normUsername,
      protocol: 'HTTPS',
      port: 443,
      failedLogins,
      dataTransferMB: 0.3,
      isOffHours,
      isTrustedSubnet: failedLogins < 3,
      isCriticalTarget: portal.critical,
    });

    res.status(result.blocked ? 403 : result.decision === 'RATE_LIMIT' ? 429 : 401).json({
      authenticated: false,
      decision: result.decision,
      blocked: result.blocked,
      retryAfterSeconds: result.retryAfterSeconds,
      failedLogins,
      sourceIp,
      sourceGeoId,
      locationLabel: `${result.event.sourceGeo.city}, ${result.event.sourceGeo.country}`,
      message: result.blocked
        ? `Repeated failed logins detected. Account/IP blocked by ShieldX — please send an unblock request to Bank Admin (${bankAdminName}).`
        : portalId === 'net-banking' && !(await userStore.isRegisteredUsername(normUsername))
          ? `Unregistered or invalid credentials (attempt ${failedLogins}). Please register first.`
          : undefined,
    });
  });

  // --- Swetha Trusted Bank: Data Export Trigger (Unusual Data Transfer Demo) ---
  app.post('/api/portal/export', (req, res) => {
    const portalId = String(req.body?.portalId || 'net-banking');
    const portal = BANK_PORTALS[portalId] ?? BANK_PORTALS['net-banking'];
    const username = String(req.body?.username || '').trim().toLowerCase() || 'customer';
    const exportType = req.body?.exportType === 'bulk_ledger' ? 'bulk_ledger' : 'statement';
    const isOffHours = Boolean(req.body?.isOffHours);
    const sourceIp = getClientIp(req);
    const sourceGeoId = getSourceGeoId(req.body?.sourceGeoId);
    const dataTransferMB = exportType === 'bulk_ledger' ? 850 : 12;

    const result = agentEngine.ingestExternalEvent({
      scenario: exportType === 'bulk_ledger' ? 'data_transfer' : 'normal',
      sourceIp,
      sourceGeoId,
      portalName: `Swetha Trusted Bank · ${portal.name}`,
      targetAccount: username,
      protocol: 'TLS/EXPORT',
      port: 443,
      failedLogins: 0,
      dataTransferMB,
      isOffHours: exportType === 'bulk_ledger' ? isOffHours : false,
      isTrustedSubnet: exportType !== 'bulk_ledger',
      isCriticalTarget: true,
    });

    res.status(result.blocked ? 403 : 200).json({
      decision: result.decision,
      blocked: result.blocked,
      dataTransferMB,
      sourceIp,
      sourceGeoId,
      locationLabel: `${result.event.sourceGeo.city}, ${result.event.sourceGeo.country}`,
    });
  });

  // --- Swetha Trusted Bank: Restricted Page Access Check (Unauthorized Access Demo) ---
  app.post('/api/portal/access', (req, res) => {
    const portalId = String(req.body?.portalId || 'net-banking');
    const portal = BANK_PORTALS[portalId] ?? BANK_PORTALS['net-banking'];
    const username = String(req.body?.username || '').trim().toLowerCase() || 'customer';
    const targetResource = String(req.body?.targetResource || '/admin/settings');
    const sourceIp = getClientIp(req);
    const sourceGeoId = getSourceGeoId(req.body?.sourceGeoId);
    const hour = new Date().getHours();
    const isOffHours = hour < 8 || hour >= 20;

    const ALLOWED_ROLES: Record<string, string[]> = {
      '/teller/console': ['staff-teller', 'bank-admin'],
      '/wire/approve': ['wire-approval', 'bank-admin'],
      '/admin/settings': ['bank-admin'],
    };

    const allowedPortals = ALLOWED_ROLES[targetResource] ?? ['bank-admin'];
    const authorized = allowedPortals.includes(portalId);

    const result = agentEngine.ingestExternalEvent({
      scenario: authorized ? 'normal' : 'unauthorized_access',
      sourceIp,
      sourceGeoId,
      portalName: `Swetha Trusted Bank · ${portal.name}`,
      targetAccount: username,
      protocol: 'HTTPS',
      port: 443,
      failedLogins: 0,
      dataTransferMB: 0.2,
      isOffHours: authorized ? false : isOffHours,
      isTrustedSubnet: authorized,
      isCriticalTarget: true,
      targetResource,
      isCriticalPolicyViolation: !authorized,
    });

    res.status(authorized ? 200 : 403).json({
      authorized,
      decision: result.decision,
      blocked: result.blocked,
      targetResource,
      sourceIp,
      sourceGeoId,
      locationLabel: `${result.event.sourceGeo.city}, ${result.event.sourceGeo.country}`,
      message: authorized
        ? `Access granted to ${targetResource} (${portal.name}).`
        : `Unauthorized access: ${username} (${portal.name}) cannot open ${targetResource}. Blocked by NetShield AI.`,
    });
  });

  // --- Role-Based Portal Workflows: Staff Verification, Admin Verification, & Money Transfers ---
  app.get('/api/portal/staff/customers', async (_req, res) => {
    const customers = await userStore.listUsersByRole('Customer Banking');
    res.json({ customers });
  });

  app.post('/api/portal/staff/verify-user', async (req, res) => {
    const username = String(req.body?.username || '').trim();
    const normUsername = username.toLowerCase();
    const approve = Boolean(req.body?.approve);
    const sourceIp = getClientIp(req);
    const sourceGeoId = getSourceGeoId(req.body?.sourceGeoId);

    const result = await userStore.setVerificationStatus(username, 'Customer Banking', approve);
    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }

    if (!approve && normUsername) {
      const blockResult = agentEngine.ingestExternalEvent({
        scenario: 'registration_declined',
        sourceIp,
        sourceGeoId,
        portalName: 'Swetha Trusted Bank · Bank Staff',
        targetAccount: normUsername,
        protocol: 'HTTPS',
        port: 443,
        failedLogins: 0,
        dataTransferMB: 0.1,
        isOffHours: false,
        isTrustedSubnet: false,
        isCriticalTarget: true,
      });
      res.json({
        ...result,
        blocked: blockResult.blocked,
        decision: blockResult.decision,
      });
      return;
    }

    res.json(result);
  });

  app.get('/api/portal/admin/staff', async (_req, res) => {
    const staff = await userStore.listUsersByRole('Bank Staff');
    res.json({ staff });
  });

  app.post('/api/portal/admin/verify-staff', async (req, res) => {
    const username = String(req.body?.username || '').trim();
    const approve = Boolean(req.body?.approve);
    const result = await userStore.setVerificationStatus(username, 'Bank Staff', approve);
    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/portal/transactions', async (req, res) => {
    const username = typeof req.query.username === 'string' ? req.query.username.trim() : undefined;
    const transactions = await userStore.listTransactions(username || undefined);
    const summary = username ? await userStore.getUserSummary(username) : null;
    res.json({
      transactions,
      balance: summary?.balance,
    });
  });

  app.post('/api/portal/transfer', async (req, res) => {
    const fromUsername = String(req.body?.fromUsername || '').trim();
    const toUsername = String(req.body?.toUsername || '').trim();
    const amount = Number(req.body?.amount);
    const note = String(req.body?.note || '').trim();
    const sourceIp = getClientIp(req);
    const sourceGeoId = getSourceGeoId(req.body?.sourceGeoId);

    const result = await userStore.transferMoney({
      fromUsername,
      toUsername,
      amount,
      note,
    });

    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        message: result.message,
      });
      return;
    }

    agentEngine.ingestExternalEvent({
      scenario: 'normal',
      sourceIp,
      sourceGeoId,
      portalName: 'Swetha Trusted Bank · Money Transfer',
      targetAccount: `${fromUsername.toLowerCase()} -> ${toUsername.toLowerCase()}`,
      protocol: 'HTTPS',
      port: 443,
      failedLogins: 0,
      dataTransferMB: 0.1,
      isOffHours: false,
      isTrustedSubnet: true,
      isCriticalTarget: true,
    });

    res.json({
      ok: true,
      transaction: result.transaction,
      senderBalance: result.senderBalance,
    });
  });

  app.delete('/api/blocked/:ip', async (req, res) => {
    const ipOrKey = decodeURIComponent(req.params.ip);
    // Clear matching login failure counts when an admin unblocks the IP/account
    for (const key of Array.from(loginFailures.keys())) {
      if (key === ipOrKey || key.startsWith(`${ipOrKey}::`)) {
        loginFailures.delete(key);
      }
    }
    const snapshot = agentEngine.unblockIp(ipOrKey);
    await agentEngine.flushMongo();
    res.json(snapshot);
  });

  app.get('/api/export', (req, res) => {
    const format = String(req.query.format || 'json').toLowerCase();
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="netshield-events-${stamp}.csv"`);
      res.send(agentEngine.exportCsv());
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="netshield-logs-${stamp}.json"`);
    res.send(JSON.stringify(agentEngine.exportJson(), null, 2));
  });

  return app;
}
