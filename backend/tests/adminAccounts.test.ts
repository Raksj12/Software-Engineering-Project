import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { app } from "../src/index.js";
import { createToken, type AuthUser } from "../src/auth.js";
import { pool } from "../src/db.js";

async function getAdmin(): Promise<AuthUser> {
  const result = await pool.query<{
    id: string;
    email: string;
    fullName: string;
  }>(
    `SELECT id, email, full_name AS "fullName"
     FROM users WHERE email = 'admin@bookhaven.test' AND status = 'approved'`,
  );
  assert.ok(result.rowCount, "Seeded administrator is required for account-management tests.");
  return {
    id: Number(result.rows[0].id),
    email: result.rows[0].email,
    fullName: result.rows[0].fullName,
    role: "admin",
    status: "approved",
  };
}

async function createAccount(
  role: "buyer" | "seller" | "admin",
  status: "pending" | "approved" | "disabled" = "approved",
): Promise<AuthUser> {
  const email = `account-test-${randomUUID()}@bookhaven.test`;
  const fullName = "Account Test User";
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, role, status)
     VALUES ($1, 'test-hash', $2, $3, $4) RETURNING id`,
    [email, fullName, role, status],
  );
  return {
    id: Number(result.rows[0].id),
    email,
    fullName,
    role,
    status,
  };
}

async function request(path: string, user: AuthUser, method = "GET") {
  const server = app.listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Could not start test server.");
    const response = await fetch(`http://localhost:${address.port}${path}`, {
      method,
      headers: { Authorization: `Bearer ${createToken(user)}` },
    });
    const data = await response.json();
    return { status: response.status, data };
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test("Admin account directory includes pending, approved, and disabled users", async () => {
  const accounts = await Promise.all([
    createAccount("buyer", "pending"),
    createAccount("seller", "approved"),
    createAccount("buyer", "disabled"),
  ]);
  try {
    const response = await request("/api/admin/users", await getAdmin());
    assert.equal(response.status, 200);
    for (const account of accounts) {
      const listed = response.data.users.find((user: AuthUser) => user.email === account.email);
      assert.ok(listed);
      assert.equal(listed.status, account.status);
    }
  } finally {
    await Promise.all(accounts.map((account) => pool.query("DELETE FROM users WHERE id = $1", [account.id])));
  }
});

test("Disabling an account revokes its existing session and approving re-enables it", async () => {
  const account = await createAccount("buyer");
  const admin = await getAdmin();
  try {
    const disabled = await request(`/api/admin/users/${account.id}/disable`, admin, "POST");
    assert.equal(disabled.status, 200);

    const deniedSession = await request("/api/auth/me", account);
    assert.equal(deniedSession.status, 403);

    const enabled = await request(`/api/admin/users/${account.id}/enable`, admin, "POST");
    assert.equal(enabled.status, 200);

    const allowedSession = await request("/api/auth/me", account);
    assert.equal(allowedSession.status, 200);

    const auditResult = await pool.query(
      "SELECT id FROM admin_actions WHERE action = 'enable_user' AND target_id = $1",
      [account.id],
    );
    assert.equal(auditResult.rowCount, 1);
  } finally {
    await pool.query("DELETE FROM users WHERE id = $1", [account.id]);
  }
});

test("Admin cannot permanently delete an account with marketplace history", async () => {
  const buyer = await createAccount("buyer");
  const admin = await getAdmin();
  const orderResult = await pool.query<{ id: string }>(
    `INSERT INTO orders (buyer_id, status, total_amount, shipping_address)
     VALUES ($1, 'paid', 20.00, 'Account deletion test address') RETURNING id`,
    [buyer.id],
  );
  const orderId = orderResult.rows[0].id;
  try {
    const response = await request(`/api/admin/users/${buyer.id}`, admin, "DELETE");
    assert.equal(response.status, 409);
    assert.match(response.data.error, /orders/);

    const accountResult = await pool.query("SELECT id FROM users WHERE id = $1", [buyer.id]);
    assert.equal(accountResult.rowCount, 1);
  } finally {
    await pool.query("DELETE FROM orders WHERE id = $1", [orderId]);
    await pool.query("DELETE FROM users WHERE id = $1", [buyer.id]);
  }
});

test("Admin cannot permanently delete a seller with listings", async () => {
  const seller = await createAccount("seller");
  const productResult = await pool.query<{ id: string }>(
    `INSERT INTO products (seller_id, title, author, price)
     VALUES ($1, 'Account deletion test listing', 'Test Author', 12.00)
     RETURNING id`,
    [seller.id],
  );
  const productId = productResult.rows[0].id;
  try {
    const response = await request(`/api/admin/users/${seller.id}`, await getAdmin(), "DELETE");
    assert.equal(response.status, 409);
    assert.match(response.data.error, /listings/);

    const product = await pool.query("SELECT id FROM products WHERE id = $1", [productId]);
    assert.equal(product.rowCount, 1);
  } finally {
    await pool.query("DELETE FROM products WHERE id = $1", [productId]);
    await pool.query("DELETE FROM users WHERE id = $1", [seller.id]);
  }
});

test("Admin can permanently delete an account without marketplace history", async () => {
  const account = await createAccount("seller", "disabled");
  try {
    const response = await request(`/api/admin/users/${account.id}`, await getAdmin(), "DELETE");
    assert.equal(response.status, 200);
    assert.equal(response.data.message, "Account permanently deleted.");

    const accountResult = await pool.query("SELECT id FROM users WHERE id = $1", [account.id]);
    assert.equal(accountResult.rowCount, 0);

    const auditResult = await pool.query(
      "SELECT id FROM admin_actions WHERE action = 'delete_user' AND target_id = $1",
      [account.id],
    );
    assert.equal(auditResult.rowCount, 1);
  } finally {
    await pool.query("DELETE FROM users WHERE id = $1", [account.id]);
  }
});

test("Administrator accounts cannot be permanently deleted", async () => {
  const account = await createAccount("admin");
  try {
    const response = await request(`/api/admin/users/${account.id}`, await getAdmin(), "DELETE");
    assert.equal(response.status, 403);

    const accountResult = await pool.query("SELECT id FROM users WHERE id = $1", [account.id]);
    assert.equal(accountResult.rowCount, 1);
  } finally {
    await pool.query("DELETE FROM users WHERE id = $1", [account.id]);
  }
});
