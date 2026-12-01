import { pool } from "./db.js";
import { hashPassword } from "./auth.js";

async function bootstrapAdmin(): Promise<void> {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Set BOOTSTRAP_ADMIN_EMAIL to a valid email address.");
  }
  if (!password || password.length < 12) {
    throw new Error("Set BOOTSTRAP_ADMIN_PASSWORD to a password of at least 12 characters.");
  }

  const existing = await pool.query<{ id: number; role: string }>(
    "SELECT id, role FROM users WHERE email = $1",
    [email],
  );
  if (existing.rowCount) {
    if (existing.rows[0].role !== "admin") {
      throw new Error("The bootstrap email already belongs to a non-admin account.");
    }
    await pool.query("UPDATE users SET status = 'approved' WHERE id = $1", [existing.rows[0].id]);
    console.log("Bootstrap admin account is already present.");
    return;
  }

  await pool.query(
    "INSERT INTO users (email, password_hash, full_name, role, status) VALUES ($1, $2, $3, 'admin', 'approved')",
    [email, hashPassword(password), "BookHaven Administrator"],
  );
  console.log("Bootstrap admin account created.");
}

try {
  await bootstrapAdmin();
} finally {
  await pool.end();
}
