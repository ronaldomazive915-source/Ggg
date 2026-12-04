import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { systemSettings } from '../db/schema.ts';
import { getOrCreateUser } from '../db/users.ts';

const DEFAULT_ADMIN_EMAIL = 'estefaniojoao6@gmail.com';
const CREDENTIALS_KEY = 'admin_credentials';
const SESSION_SECRET_KEY = 'session_secret';
export const ADMIN_SESSION_COOKIE = 'vagaplay_admin_session';
export const ADMIN_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

let cachedSessionSecret: Buffer | null = null;

async function getSessionSecret(): Promise<Buffer> {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return Buffer.from(envSecret, 'utf-8');
  }
  if (cachedSessionSecret) {
    return cachedSessionSecret;
  }
  try {
    const rows = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, SESSION_SECRET_KEY))
      .limit(1);
    const existingHex = (rows[0]?.valueJson as { hex?: string } | undefined)?.hex;
    if (existingHex && existingHex.length >= 32) {
      cachedSessionSecret = Buffer.from(existingHex, 'hex');
      return cachedSessionSecret;
    }
    const newHex = crypto.randomBytes(32).toString('hex');
    await db
      .insert(systemSettings)
      .values({ key: SESSION_SECRET_KEY, valueJson: { hex: newHex } })
      .onConflictDoNothing();
    const confirmRows = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, SESSION_SECRET_KEY))
      .limit(1);
    const persistedHex =
      (confirmRows[0]?.valueJson as { hex?: string } | undefined)?.hex || newHex;
    cachedSessionSecret = Buffer.from(persistedHex, 'hex');
    return cachedSessionSecret;
  } catch {
    cachedSessionSecret = crypto.randomBytes(32);
    return cachedSessionSecret;
  }
}

function getConfiguredAdminEmail(): string {
  return (process.env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL).toLowerCase();
}

function getConfiguredAdminPasscode(): string | null {
  let pass = process.env.ADMIN_PASSCODE?.trim();
  if (!pass) return null;
  if (
    (pass.startsWith('"') && pass.endsWith('"') && pass.length >= 2) ||
    (pass.startsWith("'") && pass.endsWith("'") && pass.length >= 2)
  ) {
    pass = pass.slice(1, -1).trim();
  }
  return pass.length > 0 ? pass : null;
}

const RESET_PENDING_KEY = 'admin_reset_pending';

interface StoredAdminCredentials {
  email: string;
  salt: string;
  passwordHash: string;
  claimedAt: string;
  overrideEnv?: boolean;
}

async function isResetPending(): Promise<boolean> {
  try {
    const rows = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, RESET_PENDING_KEY))
      .limit(1);
    return Boolean((rows[0]?.valueJson as { pending?: boolean } | undefined)?.pending);
  } catch {
    return false;
  }
}

async function clearResetPending(): Promise<void> {
  try {
    await db.delete(systemSettings).where(eq(systemSettings.key, RESET_PENDING_KEY));
  } catch {
    // ignore cleanup error
  }
}

async function getStoredCredentials(): Promise<StoredAdminCredentials | null> {
  const rows = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, CREDENTIALS_KEY))
    .limit(1);
  if (rows.length === 0 || !rows[0].valueJson) return null;
  const val = rows[0].valueJson as unknown as Partial<StoredAdminCredentials>;
  if (!val.email || !val.salt || !val.passwordHash) return null;
  return val as StoredAdminCredentials;
}

function hashPassword(password: string, saltHex?: string): {
  salt: string;
  hash: string;
} {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function issueAdminSessionToken(
  email: string,
  uid: string
): Promise<string> {
  const payload = {
    sub: uid,
    email,
    role: 'admin',
    exp: Date.now() + ADMIN_SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString(
    'base64url'
  );
  const secret = await getSessionSecret();
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
  return `vga.${payloadB64}.${sig}`;
}

export async function verifyAdminBearerToken(token: string): Promise<{
  uid: string;
  email: string;
  role: 'admin';
} | null> {
  if (!token.startsWith('vga.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, sigB64] = parts;

  const secret = await getSessionSecret();
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');

  if (!safeCompareStrings(sigB64, expectedSig)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf-8')
    ) as { sub?: string; email?: string; role?: string; exp?: number };

    if (
      !payload.sub ||
      !payload.email ||
      payload.role !== 'admin' ||
      !payload.exp ||
      payload.exp < Date.now()
    ) {
      return null;
    }

    return {
      uid: payload.sub,
      email: payload.email,
      role: 'admin',
    };
  } catch {
    return null;
  }
}

export async function getAdminAuthStatus() {
  const envPass = getConfiguredAdminPasscode();
  const stored = await getStoredCredentials();
  const resetPending = !stored && (await isResetPending());
  return {
    claimed: Boolean(stored),
    envConfigured: resetPending ? false : Boolean(envPass),
    adminEmailHint: getConfiguredAdminEmail(),
  };
}

export async function claimFirstAdmin(emailInput: string, passwordInput: string) {
  const email = emailInput.trim().toLowerCase();
  const password = passwordInput.trim();
  const allowedEmail = getConfiguredAdminEmail();
  const resetPending = await isResetPending();

  if (getConfiguredAdminPasscode() && !resetPending) {
    return {
      ok: false as const,
      status: 403,
      error: 'As credenciais de administrador já estão definidas no servidor.',
    };
  }

  if (email !== allowedEmail) {
    return {
      ok: false as const,
      status: 403,
      error: `Apenas o e-mail de administrador autorizado (${allowedEmail}) pode ativar o acesso.`,
    };
  }

  if (password.length < 6) {
    return {
      ok: false as const,
      status: 400,
      error: 'A palavra-passe deve ter pelo menos 6 caracteres.',
    };
  }

  const existing = await getStoredCredentials();
  if (existing) {
    return {
      ok: false as const,
      status: 409,
      error: 'O acesso administrativo já foi configurado anteriormente. Utilize o login normal.',
    };
  }

  const { salt, hash } = hashPassword(password);
  const inserted = await db
    .insert(systemSettings)
    .values({
      key: CREDENTIALS_KEY,
      valueJson: {
        email,
        salt,
        passwordHash: hash,
        claimedAt: new Date().toISOString(),
        overrideEnv: resetPending,
      },
    })
    .onConflictDoNothing()
    .returning();

  if (inserted.length === 0) {
    return {
      ok: false as const,
      status: 409,
      error: 'O acesso administrativo já foi reivindicado.',
    };
  }

  if (resetPending) {
    await clearResetPending();
  }

  const uid = `admin:${email}`;
  const dbUser = await getOrCreateUser(uid, email, 'Administrador VagaPlay');
  const token = await issueAdminSessionToken(email, uid);

  return {
    ok: true as const,
    token,
    user: dbUser,
  };
}

export async function verifyAdminLogin(emailInput: string, passwordInput: string) {
  const email = emailInput.trim().toLowerCase();
  const password = passwordInput.trim();
  const allowedEmail = getConfiguredAdminEmail();

  if (!email || !password) {
    return {
      ok: false as const,
      status: 400,
      error: 'Informe o e-mail e a palavra-passe.',
    };
  }

  if (email !== allowedEmail) {
    return {
      ok: false as const,
      status: 401,
      error: `Utilize o e-mail de administrador autorizado (${allowedEmail}).`,
    };
  }

  const stored = await getStoredCredentials();
  const envPass = getConfiguredAdminPasscode();
  const resetPending = !stored && (await isResetPending());

  if (stored && stored.email.toLowerCase() === email) {
    const { hash } = hashPassword(password, stored.salt);
    const matchesStored = safeCompareStrings(hash, stored.passwordHash);
    const matchesEnv =
      !stored.overrideEnv && envPass ? safeCompareStrings(password, envPass) : false;
    if (!matchesStored && !matchesEnv) {
      return {
        ok: false as const,
        status: 401,
        error: 'Palavra-passe incorreta. Verifique ou utilize "Entrar com Google" para redefinir.',
      };
    }
  } else if (envPass && !resetPending) {
    if (!safeCompareStrings(password, envPass)) {
      return {
        ok: false as const,
        status: 401,
        error: 'Palavra-passe incorreta. Verifique ou utilize "Entrar com Google" para entrar e definir uma nova.',
      };
    }
  } else {
    return {
      ok: false as const,
      status: 401,
      error: 'Defina primeiro a palavra-passe de administrador.',
    };
  }

  const uid = `admin:${email}`;
  const dbUser = await getOrCreateUser(uid, email, 'Administrador VagaPlay');
  const token = await issueAdminSessionToken(email, uid);

  return {
    ok: true as const,
    token,
    user: dbUser,
  };
}

export async function updateAdminPassword(
  actorEmail: string,
  newPasswordInput: string
) {
  const email = getConfiguredAdminEmail();
  if (actorEmail.trim().toLowerCase() !== email) {
    return {
      ok: false as const,
      status: 403,
      error: `Apenas a conta principal (${email}) pode alterar a palavra-passe de administrador.`,
    };
  }

  const password = newPasswordInput.trim();
  if (password.length < 6) {
    return {
      ok: false as const,
      status: 400,
      error: 'A nova palavra-passe deve ter pelo menos 6 caracteres.',
    };
  }

  const { salt, hash } = hashPassword(password);
  const valueJson = {
    email,
    salt,
    passwordHash: hash,
    claimedAt: new Date().toISOString(),
    overrideEnv: true,
  };

  await db
    .insert(systemSettings)
    .values({ key: CREDENTIALS_KEY, valueJson })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { valueJson, updatedAt: new Date() },
    });

  await clearResetPending();

  const uid = `admin:${email}`;
  const dbUser = await getOrCreateUser(uid, email, 'Administrador VagaPlay');
  const token = await issueAdminSessionToken(email, uid);

  return {
    ok: true as const,
    token,
    user: dbUser,
  };
}
