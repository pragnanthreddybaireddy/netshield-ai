import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Download,
  KeyRound,
  Landmark,
  Lock,
  LogOut,
  MapPin,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { NetShieldLoader } from './NetShieldLoader';

interface LocationOption {
  id: string;
  label: string;
}

const LOCATION_OPTIONS: LocationOption[] = [
  { id: 'in-telangana', label: 'Hyderabad, Telangana, India' },
  { id: 'in-del', label: 'New Delhi, India' },
  { id: 'in-blr', label: 'Bengaluru, India' },
  { id: 'uk-lon', label: 'London, United Kingdom' },
  { id: 'ae-dxb', label: 'Dubai, UAE' },
  { id: 'cn-bj', label: 'Beijing, China' },
  { id: 'us-west', label: 'Los Angeles, USA' },
  { id: 'jp-tyo', label: 'Tokyo, Japan' },
];

interface PortalDef {
  id: string;
  name: string;
  role: string;
  critical: boolean;
}

const BANK_PORTALS: PortalDef[] = [
  {
    id: 'net-banking',
    name: 'Customer Banking',
    role: 'Customer',
    critical: false,
  },
  {
    id: 'staff-teller',
    name: 'Bank Staff',
    role: 'Branch Teller',
    critical: true,
  },
  {
    id: 'wire-approval',
    name: 'Money Transfer',
    role: 'Senior Approver',
    critical: true,
  },
  {
    id: 'bank-admin',
    name: 'Bank Admin',
    role: 'Core Administrator',
    critical: true,
  },
];

interface PortalFeedback {
  type: 'allow' | 'suspicious' | 'blocked' | 'success';
  title: string;
  message: string;
  decision?: string;
  attempts?: number;
  clientIp?: string;
  locationLabel?: string;
}

interface SessionInfo {
  portalId: string;
  portalName: string;
  username: string;
  role: string;
  clientIp: string;
  locationId: string;
  locationLabel: string;
  balance?: number;
}

interface ManagedUserItem {
  id: string;
  username: string;
  displayUsername: string;
  email: string;
  role: string;
  verified: boolean;
  balance: number;
  createdAt: string;
}

interface TransactionItem {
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

interface CaptchaChallenge {
  captchaId: string;
  question: string;
}

type AuthMode = 'login' | 'register' | 'forgot';

export const BankingPortal: React.FC = () => {
  const [selectedPortalId, setSelectedPortalId] = useState<string>(BANK_PORTALS[0].id);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [locationId, setLocationId] = useState<string>(LOCATION_OPTIONS[0].id);

  // Sign In fields
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');

  // Register fields
  const [regUsername, setRegUsername] = useState<string>('');
  const [regEmail, setRegEmail] = useState<string>('');
  const [regPassword, setRegPassword] = useState<string>('');

  // Forgot Password + CAPTCHA fields
  const [fpUsername, setFpUsername] = useState<string>('');
  const [fpEmail, setFpEmail] = useState<string>('');
  const [fpNewPassword, setFpNewPassword] = useState<string>('');
  const [notRobotChecked, setNotRobotChecked] = useState<boolean>(false);
  const [captcha, setCaptcha] = useState<CaptchaChallenge | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState<string>('');
  const [captchaLoading, setCaptchaLoading] = useState<boolean>(false);

  const [submitting, setSubmitting] = useState(false);
  const [transitionLoaderMsg, setTransitionLoaderMsg] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [feedback, setFeedback] = useState<PortalFeedback | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(() => {
    try {
      const saved = sessionStorage.getItem('apex_bank_session');
      return saved ? (JSON.parse(saved) as SessionInfo) : null;
    } catch {
      return null;
    }
  });
  const [offHours, setOffHours] = useState(true);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  // Role-specific workspace states
  const [customers, setCustomers] = useState<ManagedUserItem[]>([]);
  const [staffList, setStaffList] = useState<ManagedUserItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [customerBalance, setCustomerBalance] = useState<number>(50000);
  const [roleDataLoading, setRoleDataLoading] = useState<boolean>(false);
  const [roleActionMessage, setRoleActionMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Customer Send Money form
  const [sendToUsername, setSendToUsername] = useState<string>('');
  const [sendAmount, setSendAmount] = useState<string>('');
  const [sendNote, setSendNote] = useState<string>('');
  const [sendingMoney, setSendingMoney] = useState<boolean>(false);

  const selectedLocation =
    LOCATION_OPTIONS.find((loc) => loc.id === locationId) ?? LOCATION_OPTIONS[0];

  const selectedPortal =
    BANK_PORTALS.find((p) => p.id === selectedPortalId) ?? BANK_PORTALS[0];

  useEffect(() => {
    try {
      if (session) {
        sessionStorage.setItem('apex_bank_session', JSON.stringify(session));
      } else {
        sessionStorage.removeItem('apex_bank_session');
      }
    } catch {
      // Ignore storage errors
    }
  }, [session]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const fetchCaptcha = async () => {
    setCaptchaLoading(true);
    setCaptchaAnswer('');
    try {
      const res = await fetch('/api/portal/captcha');
      const data = await res.json();
      if (data.captchaId && data.question) {
        setCaptcha({ captchaId: data.captchaId, question: data.question });
      }
    } catch {
      setCaptcha(null);
    } finally {
      setCaptchaLoading(false);
    }
  };

  const switchAuthMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setFeedback(null);
    if (nextMode === 'forgot') {
      setSelectedPortalId('net-banking');
      setNotRobotChecked(false);
      setCaptcha(null);
      setCaptchaAnswer('');
    } else if (nextMode === 'register' && selectedPortalId !== 'staff-teller') {
      setSelectedPortalId('net-banking');
    }
  };

  const handlePortalSwitch = (id: string) => {
    setSelectedPortalId(id);
    setAuthMode('login');
    setUsername('');
    setPassword('');
    setFeedback(null);
  };

  const handleRobotToggle = async (checked: boolean) => {
    setNotRobotChecked(checked);
    if (checked) {
      await fetchCaptcha();
    } else {
      setCaptcha(null);
      setCaptchaAnswer('');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldown > 0 || submitting) return;
    setSubmitting(true);
    setTransitionLoaderMsg(`Authenticating ${selectedPortal.name} with ShieldX...`);
    try {
      const res = await fetch('/api/portal/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portalId: selectedPortalId,
          username: username.trim(),
          password,
          sourceGeoId: locationId,
        }),
      });
      const data = await res.json();
      const locLabel = data.locationLabel ?? selectedLocation.label;

      if (data.decision === 'BLOCK_IP' || data.decision === 'DROP_BLOCKED') {
        const isTravel = Boolean(data.previousLocation);
        const isUnauth = String(data.message || '').toLowerCase().includes('unauthorized');
        setFeedback({
          type: 'blocked',
          title:
            data.decision === 'DROP_BLOCKED'
              ? 'Access Denied (Blocked)'
              : isTravel
                ? 'Impossible Travel Detected — Blocked'
                : isUnauth
                  ? 'Unauthorized Access — Blocked'
                  : 'Account / IP Blocked',
          message:
            data.message ??
            'Blocked by ShieldX. Please send an unblock request to Bank Admin (pragnanth).',
          decision: data.decision,
          attempts: data.failedLogins,
          clientIp: data.sourceIp,
          locationLabel: locLabel,
        });
        return;
      }

      if (data.authenticated) {
        setSession({
          portalId: selectedPortal.id,
          portalName: selectedPortal.name,
          username: data.username || username.trim(),
          role: selectedPortal.role,
          clientIp: data.sourceIp,
          locationId,
          locationLabel: locLabel,
          balance: typeof data.balance === 'number' ? data.balance : undefined,
        });
        if (typeof data.balance === 'number') {
          setCustomerBalance(data.balance);
        }
        setPassword('');
        setFeedback(null);
        setExportStatus(null);
        setRoleActionMessage(null);
        return;
      }

      if (data.pendingVerification) {
        setFeedback({
          type: 'suspicious',
          title: 'Account Pending Verification',
          message:
            data.message ??
            'Your registration is waiting for verification. Please ask Bank Staff (arryan) to verify your account.',
          clientIp: data.sourceIp,
          locationLabel: locLabel,
        });
        return;
      }

      if (data.decision === 'RATE_LIMIT') {
        const wait = Number(data.retryAfterSeconds) || 10;
        const isTravel = Boolean(data.previousLocation);
        setCooldown(wait);
        setFeedback({
          type: 'suspicious',
          title: isTravel
            ? 'Unusual Login Location Detected'
            : 'Suspicious Login Activity Detected',
          message:
            data.message ??
            `Incorrect password (${data.failedLogins} tries). ShieldX applied a ${wait}s cooldown.`,
          decision: data.decision,
          attempts: data.failedLogins,
          clientIp: data.sourceIp,
          locationLabel: locLabel,
        });
      } else {
        setFeedback({
          type: 'allow',
          title: 'Invalid Credentials',
          message:
            data.message ??
            `Incorrect password (attempt ${data.failedLogins}). Access remains allowed.`,
          decision: data.decision,
          attempts: data.failedLogins,
          clientIp: data.sourceIp,
          locationLabel: locLabel,
        });
      }
    } catch {
      setFeedback({
        type: 'allow',
        title: 'Connection Error',
        message: 'Unable to reach Swetha Trusted Bank authentication service.',
      });
    } finally {
      setSubmitting(false);
      setTransitionLoaderMsg(null);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    const registerRole = selectedPortalId === 'staff-teller' ? 'Bank Staff' : 'Customer Banking';
    try {
      const res = await fetch('/api/portal/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: regUsername.trim(),
          email: regEmail.trim(),
          password: regPassword,
          role: registerRole,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.registered) {
        setFeedback({
          type: 'suspicious',
          title: 'Registration Failed',
          message: data.message ?? 'Could not create your account. Please check your details.',
        });
        return;
      }

      const createdUsername = data.user?.displayUsername || regUsername.trim();
      setSelectedPortalId(registerRole === 'Bank Staff' ? 'staff-teller' : 'net-banking');
      setAuthMode('login');
      setUsername(createdUsername);
      setPassword('');
      setRegUsername('');
      setRegEmail('');
      setRegPassword('');
      setFeedback({
        type: 'success',
        title: registerRole === 'Bank Staff' ? 'Staff Join Submitted' : 'Account Registered',
        message:
          data.message ??
          'Your account is registered and awaiting verification.',
      });
    } catch {
      setFeedback({
        type: 'allow',
        title: 'Connection Error',
        message: 'Unable to reach Swetha Trusted Bank registration service.',
      });
    } finally {
      setSubmitting(false);
      setTransitionLoaderMsg(null);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!notRobotChecked || !captcha || !captchaAnswer.trim()) {
      setFeedback({
        type: 'suspicious',
        title: 'Verification Required',
        message: 'Please check "I\'m not a robot" and answer the verification prompt before resetting your password.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/portal/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: fpUsername.trim(),
          email: fpEmail.trim(),
          newPassword: fpNewPassword,
          captchaId: captcha.captchaId,
          captchaAnswer: captchaAnswer.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.reset) {
        setFeedback({
          type: 'suspicious',
          title: 'Password Reset Failed',
          message: data.message ?? 'Could not verify your identity. Please try again.',
        });
        await fetchCaptcha();
        return;
      }

      const resetUser = fpUsername.trim();
      setSelectedPortalId('net-banking');
      setAuthMode('login');
      setUsername(resetUser);
      setPassword('');
      setFpUsername('');
      setFpEmail('');
      setFpNewPassword('');
      setNotRobotChecked(false);
      setCaptcha(null);
      setCaptchaAnswer('');
      setFeedback({
        type: 'success',
        title: 'Password Updated',
        message: data.message ?? 'Your password has been reset. Please sign in with your new password.',
      });
    } catch {
      setFeedback({
        type: 'allow',
        title: 'Connection Error',
        message: 'Unable to reach Swetha Trusted Bank password reset service.',
      });
    } finally {
      setSubmitting(false);
      setTransitionLoaderMsg(null);
    }
  };

  const handleExport = async (kind: 'statement' | 'bulk_ledger') => {
    if (!session) return;
    setExportStatus(null);
    const res = await fetch('/api/portal/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        portalId: session.portalId,
        username: session.username,
        exportType: kind,
        isOffHours: offHours,
        sourceGeoId: locationId,
      }),
    });
    const data = await res.json();
    const locLabel = data.locationLabel ?? selectedLocation.label;
    if (data.blocked) {
      setSession(null);
      setFeedback({
        type: 'blocked',
        title: 'Transfer Blocked by ShieldX',
        message: `Unusual off-hours export (${data.dataTransferMB} MB) from ${locLabel} was flagged and blocked. Please send an unblock request to Bank Admin (pragnanth).`,
        decision: data.decision,
        clientIp: data.sourceIp,
        locationLabel: locLabel,
      });
      return;
    }
    if (data.decision === 'RATE_LIMIT') {
      setExportStatus(
        `Suspicious export flagged (${data.dataTransferMB} MB) from ${locLabel} — ShieldX throttled bandwidth (RATE_LIMIT).`
      );
      return;
    }
    setExportStatus(`Monthly statement downloaded safely (${data.dataTransferMB} MB — ${locLabel} — ALLOW).`);
  };

  const handleRestrictedAccess = async (targetResource: string) => {
    if (!session) return;
    setExportStatus(null);
    const res = await fetch('/api/portal/access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        portalId: session.portalId,
        username: session.username,
        targetResource,
        sourceGeoId: locationId,
      }),
    });
    const data = await res.json();
    const locLabel = data.locationLabel ?? selectedLocation.label;
    if (!data.authorized || data.blocked) {
      setSession(null);
      setFeedback({
        type: 'blocked',
        title: 'Unauthorized Access — Blocked',
        message:
          data.message ??
          `Access to ${targetResource} denied and blocked by ShieldX.`,
        decision: data.decision,
        clientIp: data.sourceIp,
        locationLabel: locLabel,
      });
      return;
    }
    setExportStatus(`Authorized: opened ${targetResource} safely (${locLabel} — ALLOW).`);
  };

  const loadRoleData = async (activeSession: SessionInfo) => {
    setRoleDataLoading(true);
    try {
      if (activeSession.portalId === 'net-banking') {
        const res = await fetch(
          `/api/portal/transactions?username=${encodeURIComponent(activeSession.username)}`
        );
        const data = await res.json();
        setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
        if (typeof data.balance === 'number') {
          setCustomerBalance(data.balance);
        }
      } else if (activeSession.portalId === 'staff-teller') {
        const res = await fetch('/api/portal/staff/customers');
        const data = await res.json();
        setCustomers(Array.isArray(data.customers) ? data.customers : []);
      } else if (activeSession.portalId === 'wire-approval') {
        const res = await fetch('/api/portal/transactions');
        const data = await res.json();
        setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
      } else if (activeSession.portalId === 'bank-admin') {
        const [staffRes, custRes, txRes] = await Promise.all([
          fetch('/api/portal/admin/staff'),
          fetch('/api/portal/staff/customers'),
          fetch('/api/portal/transactions'),
        ]);
        const [staffData, custData, txData] = await Promise.all([
          staffRes.json(),
          custRes.json(),
          txRes.json(),
        ]);
        setStaffList(Array.isArray(staffData.staff) ? staffData.staff : []);
        setCustomers(Array.isArray(custData.customers) ? custData.customers : []);
        setTransactions(Array.isArray(txData.transactions) ? txData.transactions : []);
      }
    } catch {
      // Ignore transient fetch errors
    } finally {
      setRoleDataLoading(false);
    }
  };

  useEffect(() => {
    if (session) {
      void loadRoleData(session);
    }
  }, [session?.portalId, session?.username]);

  const handleVerifyCustomer = async (targetUsername: string, approve: boolean) => {
    if (!session) return;
    setRoleActionMessage(null);
    try {
      const res = await fetch('/api/portal/staff/verify-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: targetUsername, approve }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setRoleActionMessage({ type: 'err', text: data.message || 'Verification action failed.' });
        return;
      }
      setRoleActionMessage({
        type: 'ok',
        text: approve
          ? `Customer "${targetUsername}" verified and activated.`
          : `Pending customer "${targetUsername}" declined and blocked by NetShield AI (R6).`,
      });
      await loadRoleData(session);
    } catch {
      setRoleActionMessage({ type: 'err', text: 'Failed to update customer verification.' });
    }
  };

  const handleVerifyStaff = async (targetUsername: string, approve: boolean) => {
    if (!session) return;
    setRoleActionMessage(null);
    try {
      const res = await fetch('/api/portal/admin/verify-staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: targetUsername, approve }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setRoleActionMessage({ type: 'err', text: data.message || 'Staff verification failed.' });
        return;
      }
      setRoleActionMessage({
        type: 'ok',
        text: approve
          ? `Bank Staff "${targetUsername}" verified and approved.`
          : `Pending Bank Staff "${targetUsername}" rejected and removed.`,
      });
      await loadRoleData(session);
    } catch {
      setRoleActionMessage({ type: 'err', text: 'Failed to update staff verification.' });
    }
  };

  const handleSendMoney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || sendingMoney) return;
    setSendingMoney(true);
    setRoleActionMessage(null);
    try {
      const res = await fetch('/api/portal/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromUsername: session.username,
          toUsername: sendToUsername.trim(),
          amount: Number(sendAmount),
          note: sendNote.trim(),
          sourceGeoId: locationId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setRoleActionMessage({ type: 'err', text: data.message || 'Transfer failed.' });
        return;
      }
      if (typeof data.senderBalance === 'number') {
        setCustomerBalance(data.senderBalance);
      }
      setSendToUsername('');
      setSendAmount('');
      setSendNote('');
      setRoleActionMessage({
        type: 'ok',
        text: `Sent ₹${Number(data.transaction.amount).toLocaleString('en-IN')} to ${data.transaction.toDisplayUsername} (${data.transaction.id}).`,
      });
      await loadRoleData(session);
    } catch {
      setRoleActionMessage({ type: 'err', text: 'Unable to complete transfer.' });
    } finally {
      setSendingMoney(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07111e] text-[#e8eef7] flex flex-col">
      {/* Top Institutional Bank Bar */}
      <header className="border-b border-white/10 bg-[#0a1829]/95 px-4 sm:px-8 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#12314f] border border-[#38bdf8]/35 flex items-center justify-center shrink-0">
            <Landmark className="w-5 h-5 text-[#67e8f9]" />
          </div>
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-semibold tracking-tight text-white leading-none">
              Swetha Trusted Bank
            </div>
            <div className="text-[11px] sm:text-xs text-[#8ba5c0] mt-0.5 truncate">
              Protected by ShieldX · Powered by NetShield AI
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setTransitionLoaderMsg('Returning to NetShield AI Dashboard...');
            window.setTimeout(() => {
              window.location.href = '/';
            }, 420);
          }}
          className="flex items-center gap-1.5 text-xs font-medium text-[#7dd3fc] hover:text-white border border-white/15 hover:border-[#38bdf8]/60 rounded-md px-3 py-1.5 transition-colors whitespace-nowrap cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          NetShield AI Dashboard
        </button>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 flex items-center justify-center p-3 sm:p-8">
        {!session ? (
          <div className="w-full max-w-[540px] rounded-xl border border-white/12 bg-[#0c1d33] p-4 sm:p-8 flex flex-col gap-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#6ee7b7]">
                <ShieldCheck className="w-4 h-4" />
                <span>Real-time login protection active</span>
              </div>
              <h1 className="text-2xl font-semibold text-white mt-2">
                {authMode === 'register'
                  ? selectedPortalId === 'staff-teller'
                    ? 'New Staff Join — Bank Staff'
                    : 'Register — Customer Banking'
                  : authMode === 'forgot'
                    ? 'Reset Password'
                    : selectedPortal.name}
              </h1>
              <p className="text-sm text-[#94adc7] mt-1">
                {authMode === 'register'
                  ? selectedPortalId === 'staff-teller'
                    ? 'Submit a new Bank Staff join request. Bank Admin must verify your account before login.'
                    : 'Create a new Customer Banking account. Bank Staff must verify your account before login.'
                  : authMode === 'forgot'
                    ? 'Verify your registered username, email, and complete the CAPTCHA to set a new password.'
                    : 'Sign in with your banking credentials. Repeated failed attempts are automatically evaluated by ShieldX.'}
              </p>

              {/* Auth Mode Tabs */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => switchAuthMode('login')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      authMode === 'login'
                        ? 'bg-[#0ea5e9] text-[#031221]'
                        : 'text-[#9cb4cc] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    Sign In
                  </button>
                  {selectedPortalId === 'net-banking' && (
                    <>
                      <button
                        type="button"
                        onClick={() => switchAuthMode('register')}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          authMode === 'register'
                            ? 'bg-[#0ea5e9] text-[#031221]'
                            : 'text-[#9cb4cc] hover:text-white hover:bg-white/5'
                        }`}
                      >
                        Register
                      </button>
                      <button
                        type="button"
                        onClick={() => switchAuthMode('forgot')}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          authMode === 'forgot'
                            ? 'bg-[#0ea5e9] text-[#031221]'
                            : 'text-[#9cb4cc] hover:text-white hover:bg-white/5'
                        }`}
                      >
                        Forgot Password
                      </button>
                    </>
                  )}
                  {selectedPortalId === 'staff-teller' && (
                    <button
                      type="button"
                      onClick={() => switchAuthMode('register')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        authMode === 'register'
                          ? 'bg-[#0ea5e9] text-[#031221]'
                          : 'text-[#9cb4cc] hover:text-white hover:bg-white/5'
                      }`}
                    >
                      New Staff Join
                    </button>
                  )}
                </div>
                {(selectedPortalId === 'wire-approval' || selectedPortalId === 'bank-admin') && (
                  <span className="text-[11px] text-[#8ba5c0]">
                    Pre-configured role
                  </span>
                )}
              </div>

              {/* Portal Selector (shown during Sign In) */}
              {authMode === 'login' && (
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {BANK_PORTALS.map((p) => {
                    const active = p.id === selectedPortalId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handlePortalSwitch(p.id)}
                        className={`px-3 py-2 rounded-lg text-xs font-medium text-left border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#12314f] border-[#38bdf8]/70 text-white'
                            : 'bg-[#091526] border-white/10 text-[#9cb4cc] hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Live Decision Feedback Banner */}
              {feedback && (
                <div
                  className={`mt-5 rounded-lg border px-4 py-3 text-sm flex items-start gap-3 ${
                    feedback.type === 'success'
                      ? 'border-[#10b981]/55 bg-[#10b981]/12 text-[#a7f3d0]'
                      : feedback.type === 'blocked'
                        ? 'border-[#ff4d6d]/60 bg-[#ff4d6d]/12 text-[#ffc2cd]'
                        : feedback.type === 'suspicious'
                          ? 'border-[#f59e0b]/60 bg-[#f59e0b]/12 text-[#fde68a]'
                          : 'border-[#38bdf8]/40 bg-[#38bdf8]/10 text-[#bae6fd]'
                  }`}
                >
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="w-5 h-5 text-[#34d399] shrink-0 mt-0.5" />
                  ) : feedback.type === 'blocked' ? (
                    <ShieldBan className="w-5 h-5 text-[#ff4d6d] shrink-0 mt-0.5" />
                  ) : feedback.type === 'suspicious' ? (
                    <AlertTriangle className="w-5 h-5 text-[#fbbf24] shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 text-[#38bdf8] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold text-white">{feedback.title}</div>
                    <div className="text-xs mt-0.5 leading-relaxed">{feedback.message}</div>
                    {feedback.clientIp && (
                      <div className="text-[11px] font-mono opacity-80 mt-1">
                        IP: {feedback.clientIp}
                        {feedback.locationLabel ? ` · ${feedback.locationLabel}` : ''} · Decision: {feedback.decision}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Sign In Form */}
              {authMode === 'login' && (
                <form onSubmit={handleLogin} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="portal-location"
                      className="flex items-center gap-1.5 text-xs font-medium text-[#adc2d8] mb-1.5"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#38bdf8]" />
                      Login Location
                    </label>
                    <select
                      id="portal-location"
                      value={locationId}
                      onChange={(e) => setLocationId(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#071220] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#38bdf8] cursor-pointer"
                    >
                      {LOCATION_OPTIONS.map((loc) => (
                        <option key={loc.id} value={loc.id} className="bg-[#071220] text-white">
                          {loc.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#adc2d8] mb-1.5">
                      {selectedPortalId === 'net-banking' ? 'Username or Email' : 'Username'}
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      autoComplete="username"
                      className="w-full rounded-lg border border-white/15 bg-[#071220] px-3.5 py-2.5 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      placeholder={
                        selectedPortalId === 'net-banking'
                          ? 'Enter Customer Banking username or email'
                          : `Enter ${selectedPortal.name} username`
                      }
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-[#adc2d8]">
                        Password
                      </label>
                      {selectedPortalId === 'net-banking' && (
                        <button
                          type="button"
                          onClick={() => switchAuthMode('forgot')}
                          className="text-xs text-[#7dd3fc] hover:text-white cursor-pointer"
                        >
                          Forgot Password?
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      className="w-full rounded-lg border border-white/15 bg-[#071220] px-3.5 py-2.5 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      placeholder="Enter password"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || cooldown > 0}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] disabled:bg-[#1e3a5f] disabled:text-[#89a5c2] text-[#031221] font-semibold py-2.5 text-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Lock className="w-4 h-4" />
                    {cooldown > 0
                      ? `Rate-limited — wait ${cooldown}s`
                      : submitting
                        ? 'Checking with ShieldX...'
                        : 'Sign In'}
                  </button>
                  {selectedPortalId === 'net-banking' && (
                    <div className="text-center text-xs text-[#8ea8c2]">
                      New customer?{' '}
                      <button
                        type="button"
                        onClick={() => switchAuthMode('register')}
                        className="text-[#7dd3fc] hover:text-white font-medium cursor-pointer"
                      >
                        Register for Customer Banking
                      </button>
                    </div>
                  )}
                </form>
              )}

              {/* Register Form */}
              {authMode === 'register' && (
                <form onSubmit={handleRegister} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#adc2d8] mb-1.5">
                      Username
                    </label>
                    <input
                      type="text"
                      value={regUsername}
                      onChange={(e) => setRegUsername(e.target.value)}
                      required
                      minLength={3}
                      maxLength={32}
                      autoComplete="username"
                      className="w-full rounded-lg border border-white/15 bg-[#071220] px-3.5 py-2.5 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      placeholder="Choose a username (e.g., john.doe)"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#adc2d8] mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      required
                      autoComplete="email"
                      className="w-full rounded-lg border border-white/15 bg-[#071220] px-3.5 py-2.5 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      placeholder="you@example.com"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#adc2d8] mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      required
                      minLength={6}
                      maxLength={128}
                      autoComplete="new-password"
                      className="w-full rounded-lg border border-white/15 bg-[#071220] px-3.5 py-2.5 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      placeholder="At least 6 characters"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] disabled:bg-[#1e3a5f] disabled:text-[#89a5c2] text-[#031221] font-semibold py-2.5 text-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <UserPlus className="w-4 h-4" />
                    {submitting ? 'Creating Account...' : 'Create Account'}
                  </button>
                </form>
              )}

              {/* Forgot Password Form + I'm Not a Robot CAPTCHA */}
              {authMode === 'forgot' && (
                <form onSubmit={handleForgotPassword} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#adc2d8] mb-1.5">
                      Registered Username
                    </label>
                    <input
                      type="text"
                      value={fpUsername}
                      onChange={(e) => setFpUsername(e.target.value)}
                      required
                      autoComplete="username"
                      className="w-full rounded-lg border border-white/15 bg-[#071220] px-3.5 py-2.5 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      placeholder="Enter your username"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#adc2d8] mb-1.5">
                      Registered Email
                    </label>
                    <input
                      type="email"
                      value={fpEmail}
                      onChange={(e) => setFpEmail(e.target.value)}
                      required
                      autoComplete="email"
                      className="w-full rounded-lg border border-white/15 bg-[#071220] px-3.5 py-2.5 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      placeholder="Enter your registered email"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#adc2d8] mb-1.5">
                      New Password
                    </label>
                    <input
                      type="password"
                      value={fpNewPassword}
                      onChange={(e) => setFpNewPassword(e.target.value)}
                      required
                      minLength={6}
                      maxLength={128}
                      autoComplete="new-password"
                      className="w-full rounded-lg border border-white/15 bg-[#071220] px-3.5 py-2.5 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      placeholder="At least 6 characters"
                    />
                  </div>

                  {/* Server-verified "I'm Not a Robot" CAPTCHA */}
                  <div className="rounded-lg border border-white/15 bg-[#071220] p-3.5 space-y-3">
                    <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                      <span className="flex items-center gap-2.5 text-sm text-white">
                        <input
                          type="checkbox"
                          checked={notRobotChecked}
                          onChange={(e) => handleRobotToggle(e.target.checked)}
                          className="w-4 h-4 accent-[#0ea5e9] cursor-pointer"
                        />
                        I&apos;m not a robot
                      </span>
                      <span className="text-[11px] font-mono text-[#7dd3fc]">CAPTCHA</span>
                    </label>

                    {notRobotChecked && (
                      <div className="border-t border-white/10 pt-3 flex items-center gap-2.5">
                        <div className="flex-1 text-xs text-[#cbdbe9]">
                          {captchaLoading
                            ? 'Loading verification...'
                            : captcha
                              ? `Verify: ${captcha.question}`
                              : 'Verification unavailable'}
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label="CAPTCHA answer"
                          value={captchaAnswer}
                          onChange={(e) => setCaptchaAnswer(e.target.value)}
                          placeholder="Answer"
                          className="w-24 rounded-md border border-white/20 bg-[#0c1d33] px-2.5 py-1.5 text-sm text-white font-mono text-center focus:outline-none focus:border-[#38bdf8]"
                        />
                        <button
                          type="button"
                          onClick={fetchCaptcha}
                          title="New challenge"
                          className="p-1.5 rounded-md border border-white/15 text-[#9cb4cc] hover:text-white hover:border-[#38bdf8]/60 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !notRobotChecked || !captcha || !captchaAnswer.trim()}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] disabled:bg-[#1e3a5f] disabled:text-[#89a5c2] text-[#031221] font-semibold py-2.5 text-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <KeyRound className="w-4 h-4" />
                    {submitting ? 'Resetting Password...' : 'Reset Password'}
                  </button>
                </form>
              )}
            </div>

            {/* Compact Live Detections Reference */}
            <div className="border-t border-white/10 pt-4 text-xs text-[#9cb4cc] grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
              <div className="col-span-full font-semibold text-white">Live Detections</div>
              <div>· 1–2 wrong tries → <span className="text-[#7dd3fc]">ALLOW</span></div>
              <div>· 3–4 wrong tries → <span className="text-[#fbbf24]">RATE_LIMIT</span></div>
              <div>· 5+ wrong tries → <span className="text-[#ff6b81]">BLOCK_IP</span></div>
              <div>· City jump (same user) → <span className="text-[#fbbf24]">RATE_LIMIT</span> / <span className="text-[#ff6b81]">BLOCK_IP</span></div>
              <div className="col-span-full">· Restricted page access → <span className="text-[#ff6b81]">BLOCK_IP</span></div>
            </div>
          </div>
        ) : (
          /* Role-Specific Authenticated Banking Portal Workspace */
          <div className="w-full max-w-[920px] rounded-xl border border-white/12 bg-[#0c1d33] p-4 sm:p-8 space-y-5 sm:space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#6ee7b7]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Authenticated via {session.portalName}</span>
                </div>
                <h1 className="text-2xl font-semibold text-white mt-1">
                  Welcome, {session.username}
                </h1>
                <div className="text-xs text-[#94adc7] mt-0.5 font-mono">
                  {session.role} · Client IP {session.clientIp} · {selectedLocation.label}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadRoleData(session)}
                  disabled={roleDataLoading}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 text-xs text-[#7dd3fc] hover:border-[#38bdf8]/60 hover:text-white cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${roleDataLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransitionLoaderMsg('Signing out securely...');
                    window.setTimeout(() => {
                      setSession(null);
                      setExportStatus(null);
                      setRoleActionMessage(null);
                      setTransitionLoaderMsg(null);
                    }, 420);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 text-xs text-[#c7d9ea] hover:border-white/35 hover:text-white cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </div>

            {roleActionMessage && (
              <div
                className={`rounded-lg border px-4 py-3 text-xs flex items-center gap-2.5 ${
                  roleActionMessage.type === 'ok'
                    ? 'border-[#10b981]/55 bg-[#10b981]/12 text-[#a7f3d0]'
                    : 'border-[#ff4d6d]/60 bg-[#ff4d6d]/12 text-[#ffc2cd]'
                }`}
              >
                {roleActionMessage.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{roleActionMessage.text}</span>
              </div>
            )}

            {/* 1. CUSTOMER BANKING INTERFACE */}
            {session.portalId === 'net-banking' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Available Balance</div>
                    <div className="text-2xl font-semibold text-white mt-1 tabular-nums">
                      ₹{customerBalance.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Account Verification</div>
                    <div className="text-lg font-semibold text-[#6ee7b7] mt-1 flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4" />
                      Verified by Staff
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">My Transfers</div>
                    <div className="text-2xl font-semibold text-white mt-1 tabular-nums">
                      {transactions.length}
                    </div>
                  </div>
                </div>

                {/* Send Money by Username */}
                <form
                  onSubmit={handleSendMoney}
                  className="rounded-lg border border-[#38bdf8]/30 bg-[#081525] p-5 space-y-4"
                >
                  <div className="flex items-center gap-2">
                    <Send className="w-4 h-4 text-[#38bdf8]" />
                    <h2 className="text-sm font-semibold text-white">Send Money by Username</h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-[#adc2d8] mb-1">Recipient Username</label>
                      <input
                        type="text"
                        required
                        value={sendToUsername}
                        onChange={(e) => setSendToUsername(e.target.value)}
                        placeholder="e.g. john.doe"
                        className="w-full rounded-lg border border-white/15 bg-[#0c1d33] px-3 py-2 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#adc2d8] mb-1">Amount (₹)</label>
                      <input
                        type="number"
                        required
                        min={1}
                        step="1"
                        value={sendAmount}
                        onChange={(e) => setSendAmount(e.target.value)}
                        placeholder="500"
                        className="w-full rounded-lg border border-white/15 bg-[#0c1d33] px-3 py-2 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#adc2d8] mb-1">Note (optional)</label>
                      <input
                        type="text"
                        value={sendNote}
                        onChange={(e) => setSendNote(e.target.value)}
                        placeholder="Rent, dinner, etc."
                        className="w-full rounded-lg border border-white/15 bg-[#0c1d33] px-3 py-2 text-sm text-white placeholder-[#56718e] focus:outline-none focus:border-[#38bdf8]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={sendingMoney}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] disabled:bg-[#1e3a5f] text-[#031221] font-semibold px-4 py-2 text-xs transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingMoney ? 'Sending...' : 'Send Money'}
                  </button>
                </form>

                {/* Customer Transaction History */}
                <div className="rounded-lg border border-white/10 bg-[#081525] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                      <ArrowRightLeft className="w-4 h-4 text-[#38bdf8]" />
                      My Transaction History
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleExport('statement')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#38bdf8]/40 bg-[#38bdf8]/10 text-xs text-[#bae6fd] hover:bg-[#38bdf8]/20 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Statement
                    </button>
                  </div>
                  {transactions.length === 0 ? (
                    <div className="text-xs text-[#8ea8c2] py-3">
                      No transactions yet. Send money to another verified customer username above.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-[#8aa5c0] border-b border-white/10">
                          <tr>
                            <th className="py-2 pr-3">ID</th>
                            <th className="py-2 pr-3">Type</th>
                            <th className="py-2 pr-3">Counterparty</th>
                            <th className="py-2 pr-3">Amount</th>
                            <th className="py-2 pr-3">Note</th>
                            <th className="py-2">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {transactions.map((tx) => {
                            const isSent = tx.fromUsername === session.username.toLowerCase();
                            return (
                              <tr key={tx.id}>
                                <td className="py-2 pr-3 font-mono text-[#94adc7]">{tx.id}</td>
                                <td className="py-2 pr-3">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                      isSent
                                        ? 'bg-[#f59e0b]/15 text-[#fde68a]'
                                        : 'bg-[#10b981]/15 text-[#6ee7b7]'
                                    }`}
                                  >
                                    {isSent ? 'Sent' : 'Received'}
                                  </span>
                                </td>
                                <td className="py-2 pr-3 text-white">
                                  {isSent ? tx.toDisplayUsername : tx.fromDisplayUsername}
                                </td>
                                <td className="py-2 pr-3 font-mono text-white">
                                  {isSent ? '-' : '+'}₹{tx.amount.toLocaleString('en-IN')}
                                </td>
                                <td className="py-2 pr-3 text-[#9cb4cc]">{tx.note || '—'}</td>
                                <td className="py-2 text-[#8aa5c0]">
                                  {new Date(tx.createdAt).toLocaleString()}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {exportStatus && (
                    <div className="rounded-md border border-white/15 bg-[#0c1d33] px-3.5 py-2 text-xs font-mono text-[#e2e8f0]">
                      {exportStatus}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 2. BANK STAFF INTERFACE (Verify New Registered Customers) */}
            {session.portalId === 'staff-teller' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Pending Customer Verifications</div>
                    <div className="text-2xl font-semibold text-[#fbbf24] mt-1 tabular-nums">
                      {customers.filter((c) => !c.verified).length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Verified Customers</div>
                    <div className="text-2xl font-semibold text-[#6ee7b7] mt-1 tabular-nums">
                      {customers.filter((c) => c.verified).length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Security Guard</div>
                    <div className="text-2xl font-semibold text-[#6ee7b7] mt-1">Active</div>
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#081525] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                        <Users className="w-4 h-4 text-[#38bdf8]" />
                        Customer Registration Verification Queue
                      </h2>
                      <p className="text-xs text-[#8ea8c2] mt-0.5">
                        Newly registered Customer Banking users require Bank Staff approval before they can sign in or transfer funds.
                      </p>
                    </div>
                  </div>

                  {customers.length === 0 ? (
                    <div className="text-xs text-[#8ea8c2] py-3">No registered customers yet.</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-[#8aa5c0] border-b border-white/10">
                          <tr>
                            <th className="py-2 pr-3">Username</th>
                            <th className="py-2 pr-3">Email</th>
                            <th className="py-2 pr-3">Balance</th>
                            <th className="py-2 pr-3">Status</th>
                            <th className="py-2">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {customers.map((c) => (
                            <tr key={c.id}>
                              <td className="py-2.5 pr-3 font-medium text-white">{c.displayUsername}</td>
                              <td className="py-2.5 pr-3 text-[#9cb4cc]">{c.email}</td>
                              <td className="py-2.5 pr-3 font-mono text-white">
                                ₹{c.balance.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2.5 pr-3">
                                {c.verified ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#10b981]/15 text-[#6ee7b7]">
                                    <CheckCircle2 className="w-3 h-3" /> Verified
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#f59e0b]/15 text-[#fde68a]">
                                    <Clock className="w-3 h-3" /> Pending
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5">
                                {!c.verified ? (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void handleVerifyCustomer(c.username, true)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#10b981] text-[#031221] font-semibold hover:bg-[#34d399] cursor-pointer"
                                    >
                                      <UserCheck className="w-3 h-3" /> Verify
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleVerifyCustomer(c.username, false)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#ff4d6d]/50 text-[#ffc2cd] hover:bg-[#ff4d6d]/15 cursor-pointer"
                                    >
                                      <XCircle className="w-3 h-3" /> Reject
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[#64748b]">Approved</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 3. MONEY TRANSFER INTERFACE (View All Amount Transactions) */}
            {session.portalId === 'wire-approval' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Total Transactions</div>
                    <div className="text-2xl font-semibold text-white mt-1 tabular-nums">
                      {transactions.length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Total Volume Transferred</div>
                    <div className="text-2xl font-semibold text-[#6ee7b7] mt-1 tabular-nums">
                      ₹{transactions.reduce((acc, t) => acc + t.amount, 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Flagged High-Value</div>
                    <div className="text-2xl font-semibold text-[#fbbf24] mt-1 tabular-nums">
                      {transactions.filter((t) => t.status === 'flagged').length}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#081525] p-5 space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                      <ArrowRightLeft className="w-4 h-4 text-[#38bdf8]" />
                      Bank Amount Transactions Ledger
                    </h2>
                    <p className="text-xs text-[#8ea8c2] mt-0.5">
                      Live monitor of all customer-to-customer amount transfers across Swetha Trusted Bank.
                    </p>
                  </div>
                  {transactions.length === 0 ? (
                    <div className="text-xs text-[#8ea8c2] py-3">
                      No customer money transfers recorded yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-[#8aa5c0] border-b border-white/10">
                          <tr>
                            <th className="py-2 pr-3">Transaction ID</th>
                            <th className="py-2 pr-3">From User</th>
                            <th className="py-2 pr-3">To User</th>
                            <th className="py-2 pr-3">Amount</th>
                            <th className="py-2 pr-3">Note</th>
                            <th className="py-2 pr-3">Status</th>
                            <th className="py-2">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {transactions.map((tx) => (
                            <tr key={tx.id}>
                              <td className="py-2 pr-3 font-mono text-[#94adc7]">{tx.id}</td>
                              <td className="py-2 pr-3 text-white">{tx.fromDisplayUsername}</td>
                              <td className="py-2 pr-3 text-white">{tx.toDisplayUsername}</td>
                              <td className="py-2 pr-3 font-mono font-semibold text-[#6ee7b7]">
                                ₹{tx.amount.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 pr-3 text-[#9cb4cc]">{tx.note || '—'}</td>
                              <td className="py-2 pr-3">
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                    tx.status === 'flagged'
                                      ? 'bg-[#f59e0b]/15 text-[#fde68a]'
                                      : 'bg-[#10b981]/15 text-[#6ee7b7]'
                                  }`}
                                >
                                  {tx.status}
                                </span>
                              </td>
                              <td className="py-2 text-[#8aa5c0]">
                                {new Date(tx.createdAt).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 4. BANK ADMIN INTERFACE (Verify New-Join Bank Staff + System Overview) */}
            {session.portalId === 'bank-admin' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Pending Staff Joins</div>
                    <div className="text-2xl font-semibold text-[#fbbf24] mt-1 tabular-nums">
                      {staffList.filter((s) => !s.verified).length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Verified Staff</div>
                    <div className="text-2xl font-semibold text-[#6ee7b7] mt-1 tabular-nums">
                      {staffList.filter((s) => s.verified).length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Total Customers</div>
                    <div className="text-2xl font-semibold text-white mt-1 tabular-nums">
                      {customers.length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#081525] p-4">
                    <div className="text-xs text-[#8aa5c0]">Total Transfers</div>
                    <div className="text-2xl font-semibold text-white mt-1 tabular-nums">
                      {transactions.length}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#081525] p-5 space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#38bdf8]" />
                      New-Join Bank Staff Verification
                    </h2>
                    <p className="text-xs text-[#8ea8c2] mt-0.5">
                      New Bank Staff members must be verified by Bank Admin before they can access the Bank Staff console.
                    </p>
                  </div>

                  {staffList.length === 0 ? (
                    <div className="text-xs text-[#8ea8c2] py-3">
                      No new-join Bank Staff requests yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-[#8aa5c0] border-b border-white/10">
                          <tr>
                            <th className="py-2 pr-3">Staff Username</th>
                            <th className="py-2 pr-3">Email</th>
                            <th className="py-2 pr-3">Status</th>
                            <th className="py-2">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {staffList.map((s) => (
                            <tr key={s.id}>
                              <td className="py-2.5 pr-3 font-medium text-white">{s.displayUsername}</td>
                              <td className="py-2.5 pr-3 text-[#9cb4cc]">{s.email}</td>
                              <td className="py-2.5 pr-3">
                                {s.verified ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#10b981]/15 text-[#6ee7b7]">
                                    <CheckCircle2 className="w-3 h-3" /> Verified
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#f59e0b]/15 text-[#fde68a]">
                                    <Clock className="w-3 h-3" /> Pending Approval
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5">
                                {!s.verified ? (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void handleVerifyStaff(s.username, true)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#10b981] text-[#031221] font-semibold hover:bg-[#34d399] cursor-pointer"
                                    >
                                      <UserCheck className="w-3 h-3" /> Verify Staff
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleVerifyStaff(s.username, false)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#ff4d6d]/50 text-[#ffc2cd] hover:bg-[#ff4d6d]/15 cursor-pointer"
                                    >
                                      <XCircle className="w-3 h-3" /> Reject
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[#64748b]">Active Staff</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Data Export Trigger (Staff, Money Transfer, Admin) */}
            {session.portalId !== 'net-banking' && (
              <div className="rounded-lg border border-white/10 bg-[#081525] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-white">Report & Ledger Exports</h2>
                    <p className="text-xs text-[#8ea8c2] mt-0.5">
                      Large exports are evaluated by ShieldX before download completes.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <select
                      aria-label="Export location"
                      value={locationId}
                      onChange={(e) => setLocationId(e.target.value)}
                      className="rounded-md border border-white/15 bg-[#0c1d33] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#38bdf8] cursor-pointer"
                    >
                      {LOCATION_OPTIONS.map((loc) => (
                        <option key={loc.id} value={loc.id} className="bg-[#071220] text-white">
                          {loc.label}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-2 text-xs text-[#cbdbe9] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={offHours}
                        onChange={(e) => setOffHours(e.target.checked)}
                        className="accent-[#38bdf8]"
                      />
                      Simulate off-hours window
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => handleExport('statement')}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[#38bdf8]/45 bg-[#38bdf8]/10 text-xs font-medium text-[#bae6fd] hover:bg-[#38bdf8]/20 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Download Monthly Statement (12 MB)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('bulk_ledger')}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[#f59e0b]/55 bg-[#f59e0b]/10 text-xs font-medium text-[#fde68a] hover:bg-[#f59e0b]/20 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Export Full Customer Ledger (850 MB)
                  </button>
                </div>

                {exportStatus && (
                  <div className="rounded-md border border-white/15 bg-[#0c1d33] px-3.5 py-2.5 text-xs font-mono text-[#e2e8f0]">
                    {exportStatus}
                  </div>
                )}
              </div>
            )}

            {/* Restricted Banking Pages Trigger for Unauthorized Access Demo */}
            <div className="rounded-lg border border-white/10 bg-[#081525] p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Restricted Resources</h2>
                <p className="text-xs text-[#8ea8c2] mt-0.5">
                  Role-protected pages checked by ShieldX. Trying a page above your role triggers Unauthorized Access.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => handleRestrictedAccess('/teller/console')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-[#0c1d33] text-xs font-mono text-[#cbdbe9] hover:border-[#38bdf8]/60 hover:text-white cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 text-[#38bdf8]" />
                  /teller/console
                </button>
                <button
                  type="button"
                  onClick={() => handleRestrictedAccess('/wire/approve')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-[#0c1d33] text-xs font-mono text-[#cbdbe9] hover:border-[#f59e0b]/60 hover:text-white cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 text-[#fbbf24]" />
                  /wire/approve
                </button>
                <button
                  type="button"
                  onClick={() => handleRestrictedAccess('/admin/settings')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#ff4d6d]/35 bg-[#ff4d6d]/10 text-xs font-mono text-[#ffc2cd] hover:border-[#ff4d6d]/70 hover:text-white cursor-pointer"
                >
                  <ShieldBan className="w-3.5 h-3.5 text-[#ff4d6d]" />
                  /admin/settings
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
      {transitionLoaderMsg && <NetShieldLoader overlay message={transitionLoaderMsg} />}
    </div>
  );
};
