import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getSqliteDb, runInSqliteTransaction } from "@/lib/db/sqlite";
import { getLocalSecret, hashPassword, verifyPassword } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from "@/lib/constants";

export const ADMIN_SESSION_COOKIE = "pfm_admin_session";
const ADMIN_SESSION_MAX_AGE_SEC = 60 * 60 * 8; // 8 hours
const ADMIN_SETTINGS_KEY = "admin_passcode_hash";

export interface AdminUserSummary {
  id: string;
  email: string;
  full_name: string;
  created_at: string;
  updated_at: string;
  accounts_count: number;
  transactions_count: number;
  bills_count: number;
}

export interface AdminStatus {
  configured: boolean;
  authenticated: boolean;
  usingEnvPasscode: boolean;
  storageMode: "supabase" | "sqlite";
}

function signAdminToken(): string {
  const exp = Math.floor(Date.now() / 1000) + ADMIN_SESSION_MAX_AGE_SEC;
  const payload = Buffer.from(JSON.stringify({ role: "admin", exp })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getLocalSecret())
    .update(`admin:${payload}`)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", getLocalSecret())
      .update(`admin:${payload}`)
      .digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      role?: string;
      exp?: number;
    };
    return (
      decoded.role === "admin" &&
      Boolean(decoded.exp) &&
      (decoded.exp as number) >= Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

export async function setAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, signAdminToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE_SEC,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return false;
  return verifyAdminToken(token);
}

function getStoredAdminHash(): string | null {
  const db = getSqliteDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(ADMIN_SETTINGS_KEY) as { value: string } | undefined;
  return row?.value ?? null;
}

export async function getAdminStatus(): Promise<AdminStatus> {
  const usingEnvPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const storedHash = usingEnvPasscode ? null : getStoredAdminHash();
  const configured = usingEnvPasscode || Boolean(storedHash);
  const authenticated = configured ? await isAdminAuthenticated() : false;
  return {
    configured,
    authenticated,
    usingEnvPasscode,
    storageMode: isSupabaseConfigured() ? "supabase" : "sqlite",
  };
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = crypto.createHash("sha256").update(passcode).digest();
    const b = crypto.createHash("sha256").update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const storedHash = getStoredAdminHash();
  if (!storedHash) return false;
  return verifyPassword(passcode, storedHash);
}

export function setupAdminPasscode(passcode: string): void {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    throw new Error("รหัสแอดมินถูกตั้งค่าไว้ผ่านตัวแปรสภาพแวดล้อม ADMIN_PASSCODE แล้ว");
  }
  if (passcode.length < 6) {
    throw new Error("รหัสแอดมินต้องมีอย่างน้อย 6 ตัวอักษร");
  }
  const existing = getStoredAdminHash();
  if (existing) {
    throw new Error("ระบบมีการตั้งรหัสแอดมินไว้แล้ว กรุณาเข้าสู่ระบบแอดมินแทน");
  }
  const db = getSqliteDb();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)"
  ).run(ADMIN_SETTINGS_KEY, hashPassword(passcode), now);
}

export function changeAdminPasscode(currentPasscode: string, nextPasscode: string): void {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    throw new Error("ไม่สามารถเปลี่ยนรหัสผ่านหน้าเว็บได้ เนื่องจากถูกกำหนดไว้ในตัวแปร ADMIN_PASSCODE");
  }
  if (!verifyAdminPasscode(currentPasscode)) {
    throw new Error("รหัสแอดมินปัจจุบันไม่ถูกต้อง");
  }
  if (nextPasscode.length < 6) {
    throw new Error("รหัสแอดมินใหม่ต้องมีอย่างน้อย 6 ตัวอักษร");
  }
  const db = getSqliteDb();
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE app_settings SET value = ?, updated_at = ? WHERE key = ?"
  ).run(hashPassword(nextPasscode), now, ADMIN_SETTINGS_KEY);
}

function assertLocalUserManagementSupported(): void {
  if (isSupabaseConfigured()) {
    throw new Error(
      "โปรเจกต์กำลังเชื่อมต่อ Supabase Auth กรุณาจัดการหรือรีเซ็ตรหัสผ่านผู้ใช้ผ่าน Supabase Dashboard (Authentication → Users)"
    );
  }
}

export function adminListUsers(): AdminUserSummary[] {
  assertLocalUserManagementSupported();
  const db = getSqliteDb();
  const rows = db
    .prepare(
      `SELECT
        u.id,
        u.email,
        u.full_name,
        u.created_at,
        u.updated_at,
        (SELECT COUNT(*) FROM accounts a WHERE a.user_id = u.id) AS accounts_count,
        (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id) AS transactions_count,
        (SELECT COUNT(*) FROM monthly_bills b WHERE b.user_id = u.id) AS bills_count
       FROM users u
       ORDER BY u.created_at DESC`
    )
    .all() as unknown as AdminUserSummary[];
  return rows;
}

export function adminCreateUser(input: {
  email: string;
  full_name: string;
  password: string;
}): AdminUserSummary {
  assertLocalUserManagementSupported();
  const normalizedEmail = input.email.trim().toLowerCase();
  const fullName = input.full_name.trim();
  if (!fullName || !normalizedEmail) {
    throw new Error("กรุณากรอกชื่อและอีเมลให้ครบถ้วน");
  }
  if (input.password.length < 6) {
    throw new Error("รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร");
  }

  return runInSqliteTransaction((db) => {
    const existing = db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(normalizedEmail);
    if (existing) {
      throw new Error("อีเมลนี้ถูกใช้งานแล้ว");
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(input.password);

    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, currency, theme, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'THB', 'system', ?, ?)`
    ).run(userId, normalizedEmail, passwordHash, fullName, now, now);

    const insertCat = db.prepare(
      `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    );
    for (const cat of [...DEFAULT_INCOME_CATEGORIES, ...DEFAULT_EXPENSE_CATEGORIES]) {
      insertCat.run(crypto.randomUUID(), userId, cat.name, cat.type, cat.icon, cat.color, now);
    }

    return {
      id: userId,
      email: normalizedEmail,
      full_name: fullName,
      created_at: now,
      updated_at: now,
      accounts_count: 0,
      transactions_count: 0,
      bills_count: 0,
    };
  });
}

export function adminResetUserPassword(userId: string, newPassword: string): void {
  assertLocalUserManagementSupported();
  if (newPassword.length < 6) {
    throw new Error("รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร");
  }
  const db = getSqliteDb();
  const existing = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);
  if (!existing) {
    throw new Error("ไม่พบบัญชีผู้ใช้งานนี้");
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
    hashPassword(newPassword),
    now,
    userId
  );
}

export function adminResetPasswordByEmail(
  email: string,
  adminPasscode: string,
  newPassword: string
): { full_name: string; email: string } {
  assertLocalUserManagementSupported();
  const hasAdmin = Boolean(process.env.ADMIN_PASSCODE?.trim()) || Boolean(getStoredAdminHash());
  if (!hasAdmin) {
    throw new Error("ยังไม่ได้ตั้งรหัสแอดมิน กรุณาตั้งรหัสแอดมินครั้งแรกก่อน");
  }
  if (!verifyAdminPasscode(adminPasscode)) {
    throw new Error("รหัสแอดมินไม่ถูกต้อง ไม่สามารถรีเซ็ตรหัสผ่านได้");
  }
  if (newPassword.length < 6) {
    throw new Error("รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร");
  }
  const normalizedEmail = email.trim().toLowerCase();
  const db = getSqliteDb();
  const user = db
    .prepare("SELECT id, email, full_name FROM users WHERE email = ?")
    .get(normalizedEmail) as { id: string; email: string; full_name: string } | undefined;
  if (!user) {
    throw new Error("ไม่พบบัญชีผู้ใช้งานที่ใช้อีเมลนี้");
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
    hashPassword(newPassword),
    now,
    user.id
  );
  return { full_name: user.full_name, email: user.email };
}

export function adminUpdateUser(
  userId: string,
  updates: { full_name?: string; email?: string }
): void {
  assertLocalUserManagementSupported();
  const db = getSqliteDb();
  const existing = db
    .prepare("SELECT id, email, full_name FROM users WHERE id = ?")
    .get(userId) as { id: string; email: string; full_name: string } | undefined;
  if (!existing) {
    throw new Error("ไม่พบบัญชีผู้ใช้งานนี้");
  }
  const nextName = (updates.full_name ?? existing.full_name).trim();
  const nextEmail = (updates.email ?? existing.email).trim().toLowerCase();
  if (!nextName || !nextEmail) {
    throw new Error("กรุณากรอกชื่อและอีเมลให้ครบถ้วน");
  }
  const dup = db
    .prepare("SELECT id FROM users WHERE email = ? AND id != ?")
    .get(nextEmail, userId);
  if (dup) {
    throw new Error("อีเมลนี้ถูกใช้งานโดยบัญชีอื่นแล้ว");
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE users SET full_name = ?, email = ?, updated_at = ? WHERE id = ?").run(
    nextName,
    nextEmail,
    now,
    userId
  );
}

export function adminDeleteUser(userId: string): void {
  assertLocalUserManagementSupported();
  const db = getSqliteDb();
  const result = db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  if (result.changes === 0) {
    throw new Error("ไม่พบบัญชีผู้ใช้งานนี้");
  }
}
