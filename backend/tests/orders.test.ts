import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { app } from "../src/index.js";
import { createToken } from "../src/auth.js";
import { pool } from "../src/db.js";

const buyer = {
  id: 2,
  email: "buyer@bookhaven.test",
  fullName: "Test Buyer",
  role: "buyer" as const,
  status: "approved" as const,
};

async function createTestOrder(
  daysOld = 0,
  refundStatus = "none"
) {
  const result = await pool.query(
    `INSERT INTO orders
      (buyer_id, status, total_amount, shipping_address, created_at, refund_status)
     VALUES ($1, 'paid', 20.00, 'Test Address',
       NOW() - make_interval(days => $2::int), $3)
     RETURNING id`,
    [buyer.id, daysOld, refundStatus]
  );

  return result.rows[0].id;
}

async function deleteTestOrder(orderId: number | string) {
  await pool.query("DELETE FROM orders WHERE id = $1", [orderId]);
}

async function createAnotherBuyer() {
  const email = `anotherbuyer-${randomUUID()}@bookhaven.test`;
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, role, status)
     VALUES ($1, 'test-hash', 'Another Buyer', 'buyer', 'approved') RETURNING id`,
    [email],
  );
  return {
    id: Number(result.rows[0].id),
    email,
    fullName: "Another Buyer",
    role: "buyer" as const,
    status: "approved" as const,
  };
}

async function sendOrderRequest(
  method: "GET" | "POST",
  path: string,
  loggedIn = true,
  body?: object,
  user = buyer
) {
  const server = app.listen(0);

  try {
    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Could not start test server.");
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (loggedIn) {
      headers.Authorization = `Bearer ${createToken(user)}`;
    }

    const response = await fetch(
      `http://localhost:${address.port}/api/orders${path}`,
      {
        method,
        headers,
        ...(body ? { body: JSON.stringify(body) } : {}),
      }
    );

    const data = await response.json();

    return {
      status: response.status,
      data,
    };
  } finally {
    server.close();
  }
}

// Buyers must log in to view order history
test("Order history requires login", async () => {
  const response = await sendOrderRequest("GET", "/", false);

  assert.equal(response.status, 401);
});

// Buyers can view their order history
test("Buyer can view order history", async () => {
  const response = await sendOrderRequest("GET", "/");

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(response.data.orders));
});

// Buyers should only see their own orders
test("Buyer cannot view another buyer's orders", async () => {
  const anotherBuyer = await createAnotherBuyer();
  try {
    const response = await sendOrderRequest(
      "GET",
      "/",
      true,
      undefined,
      anotherBuyer
    );

    assert.equal(response.status, 200);
    assert.deepEqual(response.data.orders, []);
  } finally {
    await pool.query("DELETE FROM users WHERE id = $1", [anotherBuyer.id]);
  }
});

// Buyers must log in to request refunds
test("Refund request requires login", async () => {
  const response = await sendOrderRequest(
    "POST",
    "/1/refund",
    false,
    { reason: "Damaged book" }
  );

  assert.equal(response.status, 401);
});

// Refund requests must include a reason
test("Refund request requires a reason", async () => {
  const response = await sendOrderRequest(
    "POST",
    "/1/refund",
    true,
    { reason: "" }
  );

  assert.equal(response.status, 400);
});

// Invalid order IDs should be rejected
test("Refund rejects invalid order ID", async () => {
  const response = await sendOrderRequest(
    "POST",
    "/-1/refund",
    true,
    { reason: "Damaged book" }
  );

  assert.equal(response.status, 400);
});

// Refunds cannot be requested for missing orders
test("Refund rejects missing orders", async () => {
  const response = await sendOrderRequest(
    "POST",
    "/999999/refund",
    true,
    { reason: "Damaged book", refundMethod: "original_payment" }
  );

  assert.equal(response.status, 404);
});

// Order history should include the refund deadline
test("Order history includes refund deadlines", async () => {
  const orderId = await createTestOrder();

  try {
    const response = await sendOrderRequest("GET", "/");

    assert.equal(response.status, 200);

    const order = response.data.orders.find(
      (order: { id: number | string }) =>
        String(order.id) === String(orderId)
    );

    assert.ok(order);
    assert.ok(order.refundDeadline);
    assert.ok(Number.isFinite(Date.parse(order.refundDeadline)));

    assert.ok(
      new Date(order.refundDeadline).getTime() >
      new Date(order.createdAt).getTime()
    );
  } finally {
    await deleteTestOrder(orderId);
  }
});

// Refund requests must use a valid refund method
test("Refund rejects invalid refund method", async () => {
  const response = await sendOrderRequest(
    "POST",
    "/1/refund",
    true,
    {
      reason: "Damaged book",
      refundMethod: "invalid_method",
    }
  );

  assert.equal(response.status, 400);
});

// Refund reasons cannot contain only spaces
test("Refund rejects whitespace-only reason", async () => {
  const response = await sendOrderRequest(
    "POST",
    "/1/refund",
    true,
    {
      reason: "   ",
      refundMethod: "original_payment",
    }
  );

  assert.equal(response.status, 400);
});

// Buyers cannot request refunds for another buyer's order
test("Refund rejects another buyer's order", async () => {
  const anotherBuyer = await createAnotherBuyer();
  const orderId = await createTestOrder();

  try {
    const response = await sendOrderRequest(
      "POST",
      `/${orderId}/refund`,
      true,
      {
        reason: "Damaged book",
        refundMethod: "original_payment",
      },
      anotherBuyer
    );

    assert.equal(response.status, 404);
  } finally {
    await deleteTestOrder(orderId);
    await pool.query("DELETE FROM users WHERE id = $1", [anotherBuyer.id]);
  }
});

// Completed refunds cannot be requested again
test("Refund rejects duplicate requests", async () => {
  const orderId = await createTestOrder(0, "requested");

  try {
    const response = await sendOrderRequest(
      "POST",
      `/${orderId}/refund`,
      true,
      {
        reason: "Another refund request",
        refundMethod: "original_payment",
      }
    );

    assert.equal(response.status, 409);
  } finally {
    await deleteTestOrder(orderId);
  }
});

// Expired orders cannot receive refund requests
test("Refund rejects expired orders", async () => {
  const refundWindow = Number(process.env.REFUND_WINDOW_DAYS) || 30;
  const orderId = await createTestOrder(refundWindow + 1);

  try {
    const response = await sendOrderRequest(
      "POST",
      `/${orderId}/refund`,
      true,
      {
        reason: "Damaged book",
        refundMethod: "original_payment",
      }
    );

    assert.ok([400, 409].includes(response.status));
  } finally {
    await deleteTestOrder(orderId);
  }
});