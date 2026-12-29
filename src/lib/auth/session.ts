import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { getSqliteDb, runInSqliteTransaction } from "@/lib/db/sqlite";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from "@/lib/constants";
import type { ThemePreference, UserProfile } from "@/types/finance";

export const SESSION_COOKIE_NAME = "pfm_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

export function getLocalSecret(): string {
  if (process.env.LOCAL_AUTH_SECRET) return process.env.LOCAL_AUTH_SECRET;
  const secretPath = path.join(process.cwd(), "data", ".auth_secret");
  fs.mkdirSync(path.dirname(secretPath), { recursive: true });
  if (fs.existsSync(secretPath)) {
    return fs.readFileSync(secretPath, "utf8").trim();
  }
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signSessionToken(userId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getLocalSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): string | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", getLocalSecret())
      .update(payload)
      .digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: string;
      exp?: number;
    };
    if (!decoded.uid || !decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded.uid;
  } catch {
    return null;
  }
}

export async function getAuthUser(): Promise<UserProfile | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;

    const { data: profile } = await supabase
      .from("users")
      .select("*")
      .eq("id", user.id)
      .single();

    if (profile) {
      return profile as UserProfile;
    }

    return {
      id: user.id,
      email: user.email ?? "",
      full_name: (user.user_metadata?.full_name as string) || user.email?.split("@")[0] || "",
      currency: "THB",
      theme: "system",
      created_at: user.created_at,
      updated_at: user.created_at,
    };
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const userId = verifySessionToken(token);
  if (!userId) return null;

  const db = getSqliteDb();
  const row = db
    .prepare(
      "SELECT id, email, full_name, currency, theme, created_at, updated_at FROM users WHERE id = ?"
    )
    .get(userId) as UserProfile | undefined;

  return row ?? null;
}

export async function registerUser(input: {
  email: string;
  password: string;
  full_name: string;
}): Promise<UserProfile> {
  const normalizedEmail = input.email.trim().toLowerCase();

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: input.password,
      options: {
        data: { full_name: input.full_name.trim() },
      },
    });

    if (error) {
      throw new Error(
        error.message.includes("already registered")
          ? "อีเมลนี้ถูกใช้งานแล้ว กรุณาเข้าสู่ระบบ"
          : error.message
      );
    }
    if (!data.user) {
      throw new Error("ไม่สามารถสมัครสมาชิกได้ กรุณาลองใหม่อีกครั้ง");
    }

    return {
      id: data.user.id,
      email: data.user.email ?? normalizedEmail,
      full_name: input.full_name.trim(),
      currency: "THB",
      theme: "system",
      created_at: data.user.created_at,
      updated_at: data.user.created_at,
    };
  }

  const user = runInSqliteTransaction((db) => {
    const existing = db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(normalizedEmail);
    if (existing) {
      throw new Error("อีเมลนี้ถูกใช้งานแล้ว กรุณาเข้าสู่ระบบ");
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(input.password);

    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, currency, theme, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'THB', 'system', ?, ?)`
    ).run(userId, normalizedEmail, passwordHash, input.full_name.trim(), now, now);

    // Seed default Thai categories for the new user (no fake transactions or accounts)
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
      full_name: input.full_name.trim(),
      currency: "THB",
      theme: "system" as ThemePreference,
      created_at: now,
      updated_at: now,
    };
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, signSessionToken(user.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });

  return user;
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<UserProfile> {
  const normalizedEmail = input.email.trim().toLowerCase();

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: input.password,
    });
    if (error || !data.user) {
      throw new Error("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
    }

    const { data: profile } = await supabase
      .from("users")
      .select("*")
      .eq("id", data.user.id)
      .single();

    return (
      (profile as UserProfile | null) ?? {
        id: data.user.id,
        email: data.user.email ?? normalizedEmail,
        full_name: (data.user.user_metadata?.full_name as string) || normalizedEmail.split("@")[0],
        currency: "THB",
        theme: "system",
        created_at: data.user.created_at,
        updated_at: data.user.created_at,
      }
    );
  }

  const db = getSqliteDb();
  const row = db
    .prepare(
      "SELECT id, email, password_hash, full_name, currency, theme, created_at, updated_at FROM users WHERE email = ?"
    )
    .get(normalizedEmail) as (UserProfile & { password_hash: string }) | undefined;

  if (!row || !verifyPassword(input.password, row.password_hash)) {
    throw new Error("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, signSessionToken(row.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });

  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    currency: row.currency,
    theme: row.theme,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function logoutUser(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
    return;
  }
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function updateProfile(
  userId: string,
  updates: { full_name?: string; theme?: ThemePreference }
): Promise<UserProfile> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("users")
      .update(updates)
      .eq("id", userId)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "อัปเดตโปรไฟล์ไม่สำเร็จ");
    return data as UserProfile;
  }

  const db = getSqliteDb();
  const now = new Date().toISOString();
  if (updates.full_name !== undefined) {
    db.prepare("UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?").run(
      updates.full_name,
      now,
      userId
    );
  }
  if (updates.theme !== undefined) {
    db.prepare("UPDATE users SET theme = ?, updated_at = ? WHERE id = ?").run(
      updates.theme,
      now,
      userId
    );
  }
  const updated = db
    .prepare(
      "SELECT id, email, full_name, currency, theme, created_at, updated_at FROM users WHERE id = ?"
    )
    .get(userId) as unknown as UserProfile;
  return updated;
}

export async function changeOwnPassword(
  user: UserProfile,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (newPassword.length < 6) {
    throw new Error("รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร");
  }

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (signInErr) {
      throw new Error("รหัสผ่านปัจจุบันไม่ถูกต้อง");
    }
    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updateErr) {
      throw new Error(updateErr.message || "ไม่สามารถเปลี่ยนรหัสผ่านได้");
    }
    return;
  }

  const db = getSqliteDb();
  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(user.id) as { password_hash: string } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    throw new Error("รหัสผ่านปัจจุบันไม่ถูกต้อง");
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
    hashPassword(newPassword),
    now,
    user.id
  );
}
