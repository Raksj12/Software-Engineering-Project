import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { app } from "../src/index.js";
import { createToken, type AuthUser } from "../src/auth.js";
import { pool } from "../src/db.js";
import { warehouseSignature } from "../src/warehouse.js";

async function request(path: string, init: RequestInit = {}) {
  const server = app.listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Could not start test server.");
    return await fetch(`http://localhost:${address.port}${path}`, init);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

function authHeaders(user: AuthUser): Record<string, string> {
  return {
    Authorization: `Bearer ${createToken(user)}`,
    "Content-Type": "application/json",
  };
}

async function createSeller(): Promise<AuthUser> {
  const email = `sprint5-${randomUUID()}@example.test`;
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, role, status)
     VALUES ($1, 'test-hash', 'Sprint 5 Seller', 'seller', 'approved') RETURNING id`,
    [email],
  );
  return {
    id: Number(result.rows[0].id),
    email,
    fullName: "Sprint 5 Seller",
    role: "seller",
    status: "approved",
  };
}

async function createBuyer(): Promise<AuthUser> {
  const email = `sprint5-buyer-${randomUUID()}@example.test`;
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, role, status)
     VALUES ($1, 'test-hash', 'Sprint 5 Buyer', 'buyer', 'approved') RETURNING id`,
    [email],
  );
  return {
    id: Number(result.rows[0].id),
    email,
    fullName: "Sprint 5 Buyer",
    role: "buyer",
    status: "approved",
  };
}

test("Sprint 5 rejects malformed JSON before route work", async () => {
  const response = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{broken",
  });
  assert.equal(response.status, 400);
});

test("Sprint 5 rejects JSON arrays at mutation endpoints", async () => {
  const response = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "[]",
  });
  assert.equal(response.status, 400);
});

test("Sprint 5 rejects invalid registration input", async () => {
  const response = await request("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "not-an-email", password: "123", fullName: "", role: "admin" }),
  });
  assert.equal(response.status, 400);
});

test("Warehouse signatures are deterministic and secret-specific", () => {
  const payload = '{"event":"warehouse.test"}';
  const first = warehouseSignature(payload, "seller-secret-123");
  assert.equal(first, warehouseSignature(payload, "seller-secret-123"));
  assert.notEqual(first, warehouseSignature(payload, "different-secret"));
  assert.match(first, /^[a-f0-9]{64}$/);
});

test("Sprint 5 rejects invalid path, query, and webhook configuration inputs", async () => {
  const buyer: AuthUser = {
    id: 2,
    email: "buyer@bookhaven.test",
    fullName: "Test Buyer",
    role: "buyer",
    status: "approved",
  };
  const admin: AuthUser = {
    id: 1,
    email: "admin@bookhaven.test",
    fullName: "Test Admin",
    role: "admin",
    status: "approved",
  };
  const seller: AuthUser = { ...buyer, role: "seller" };
  const cases: Array<{ path: string; method: string; user: AuthUser; body?: object; headers?: Record<string, string> }> = [
    { path: "/api/auth/register", method: "POST", user: buyer },
    { path: "/api/auth/login", method: "POST", user: buyer },
    { path: "/api/auth/me", method: "PATCH", user: buyer, body: { fullName: "Buyer", email: "bad-email" } },
    {
      path: "/api/seller/listings/1",
      method: "PATCH",
      user: seller,
      body: {
        title: "Test Listing",
        author: "Test Author",
        isbn: "9780132350884",
        genre: "Programming",
        condition: "new",
        description: "Test description",
        price: 10,
        stock: null,
      },
    },
    {
      path: "/api/orders",
      method: "POST",
      user: buyer,
      body: {
        productId: 1,
        quantity: 1,
        shippingAddress: "1 Test Street",
        taxState: "CA",
        card: { name: "Test Buyer", number: "4242424242424242", expiry: "12/30", cvv: "123" },
      },
      headers: { "X-Forwarded-For": "not-an-ip" },
    },
    { path: "/api/cart/not-an-id", method: "DELETE", user: buyer },
    { path: "/api/notifications/not-an-id/read", method: "PATCH", user: buyer },
    { path: "/api/listings?page=abc", method: "GET", user: buyer },
    { path: "/api/products/9007199254740993/reviews", method: "GET", user: buyer },
    { path: "/api/orders/not-an-id/refund", method: "POST", user: buyer, body: { reason: "Test", refundMethod: "original_payment" } },
    { path: "/api/admin/orders?status=unexpected", method: "GET", user: admin },
    { path: "/api/seller/warehouse/config", method: "PUT", user: seller, body: { endpointUrl: "ftp://example.test/warehouse" } },
    { path: "/api/seller/warehouse/config", method: "PUT", user: seller, body: { endpointUrl: "https://user:pass@example.test/warehouse" } },
    { path: "/api/seller/warehouse/config", method: "PUT", user: seller, body: { endpointUrl: "https://127.0.0.1/warehouse" } },
    { path: "/api/seller/warehouse/config", method: "PUT", user: seller, body: { endpointUrl: "https://example.test/warehouse", enabled: "yes" } },
  ];

  for (const testCase of cases) {
    const response = await request(testCase.path, {
      method: testCase.method,
      headers: { ...authHeaders(testCase.user), ...testCase.headers },
      ...(testCase.body ? { body: JSON.stringify(testCase.body) } : {}),
    });
    assert.equal(response.status, 400, `${testCase.method} ${testCase.path}`);
  }

  const invalidImageId = await request("/api/images/not-a-uuid");
  assert.equal(invalidImageId.status, 404);
});

test("Warehouse configuration and signed delivery are isolated per seller", async () => {
  const seller = await createSeller();
  const otherSeller = await createSeller();
  let temporaryBuyer: AuthUser | undefined;
  const signingSecret = "seller-owned-secret-123";
  type Delivery = { payload: string; event: string | string[] | undefined; signature: string | string[] | undefined };
  const deliveries: Delivery[] = [];
  const deliveryWaiters: Array<(delivery: Delivery) => void> = [];
  let receivedRequestCount = 0;
  const nextDelivery = (): Promise<Delivery> => new Promise((resolve) => {
    const delivery = deliveries.shift();
    if (delivery) resolve(delivery);
    else deliveryWaiters.push(resolve);
  });
  let productId: string | undefined;
  let orderId: string | undefined;
  let adminNotice: string | undefined;
  const receiver = createServer((incoming, outgoing) => {
    receivedRequestCount += 1;
    let payload = "";
    incoming.setEncoding("utf8");
    incoming.on("data", (chunk: string) => { payload += chunk; });
    incoming.on("end", () => {
      const delivery = {
        payload,
        event: incoming.headers["x-bookhaven-event"],
        signature: incoming.headers["x-bookhaven-signature"],
      };
      const resolve = deliveryWaiters.shift();
      if (resolve) resolve(delivery);
      else deliveries.push(delivery);
      outgoing.writeHead(incoming.url === "/warehouse/fail" ? 503 : 204).end();
    });
  });

  try {
    temporaryBuyer = await createBuyer();
    await new Promise<void>((resolve) => receiver.listen(0, "127.0.0.1", resolve));
    const address = receiver.address();
    if (!address || typeof address === "string") throw new Error("Could not start warehouse test receiver.");
    const endpointUrl = `http://127.0.0.1:${address.port}/warehouse`;
    const configResponse = await request("/api/seller/warehouse/config", {
      method: "PUT",
      headers: authHeaders(seller),
      body: JSON.stringify({ endpointUrl, signingSecret }),
    });
    assert.equal(configResponse.status, 200);

    const sellerConfig = await request("/api/seller/warehouse/config", {
      headers: authHeaders(seller),
    });
    const sellerConfigBody = await sellerConfig.json() as { configured: boolean; signingSecret?: string };
    assert.equal(sellerConfigBody.configured, true);
    assert.equal("signingSecret" in sellerConfigBody, false);

    const otherConfig = await request("/api/seller/warehouse/config", {
      headers: authHeaders(otherSeller),
    });
    assert.deepEqual(await otherConfig.json(), { configured: false });

    const buyerAccount: AuthUser = {
      id: 2,
      email: "buyer@bookhaven.test",
      fullName: "Test Buyer",
      role: "buyer",
      status: "approved",
    };
    const buyerConfig = await request("/api/seller/warehouse/config", {
      headers: authHeaders(buyerAccount),
    });
    assert.equal(buyerConfig.status, 403);

    const testDeliveryPromise = nextDelivery();
    const testEvent = await request("/api/seller/warehouse/test", {
      method: "POST",
      headers: authHeaders(seller),
    });
    assert.equal(testEvent.status, 200);
    const testDelivery = await testDeliveryPromise;
    assert.equal(testDelivery.event, "warehouse.test");
    assert.equal(testDelivery.signature, `sha256=${warehouseSignature(testDelivery.payload, signingSecret)}`);

    const title = `Sprint 5 webhook ${randomUUID()}`;
    const product = await pool.query<{ id: string }>(
      `INSERT INTO products (seller_id, title, author, isbn, genre, condition, description, price, stock, status)
       VALUES ($1, $2, 'Test Author', '9780000000000', 'Programming', 'new', 'Webhook test listing', 10, 1, 'approved')
       RETURNING id`,
      [seller.id, title],
    );
    productId = product.rows[0].id;
    const order = await pool.query<{ id: string }>(
      `INSERT INTO orders (buyer_id, status, total_amount, shipping_address)
       VALUES ($1, 'paid', 10, 'Webhook test address') RETURNING id`,
      [temporaryBuyer.id],
    );
    orderId = order.rows[0].id;
    await pool.query(
      `INSERT INTO order_items (order_id, product_id, seller_id, quantity, unit_price)
       VALUES ($1, $2, $3, 1, 10)`,
      [orderId, productId, seller.id],
    );

    adminNotice = `Seller #${seller.id} changed order #${orderId} item "${title}" to processing.`;
    const fulfillmentDeliveryPromise = nextDelivery();
    const fulfillmentResponse = await request(
      `/api/seller/orders/${orderId}/items/${productId}/process`,
      { method: "POST", headers: authHeaders(seller) },
    );
    assert.equal(fulfillmentResponse.status, 200);
    const fulfillmentDelivery = await fulfillmentDeliveryPromise;
    assert.equal(fulfillmentDelivery.event, "order_item.fulfillment_changed");
    assert.equal(
      fulfillmentDelivery.signature,
      `sha256=${warehouseSignature(fulfillmentDelivery.payload, signingSecret)}`,
    );
    const fulfillmentPayload = JSON.parse(fulfillmentDelivery.payload) as {
      event: string;
      data: { orderId: number; productId: number; fulfillmentStatus: string };
    };
    assert.equal(fulfillmentPayload.event, "order_item.fulfillment_changed");
    assert.equal(fulfillmentPayload.data.fulfillmentStatus, "processing");

    const failingConfig = await request("/api/seller/warehouse/config", {
      method: "PUT",
      headers: authHeaders(seller),
      body: JSON.stringify({ endpointUrl: `${endpointUrl}/fail`, signingSecret }),
    });
    assert.equal(failingConfig.status, 200);
    const failedDelivery = await request("/api/seller/warehouse/test", {
      method: "POST",
      headers: authHeaders(seller),
    });
    assert.equal(failedDelivery.status, 502);
    assert.equal(receivedRequestCount, 3);

    const privateDestinationConfig = await request("/api/seller/warehouse/config", {
      method: "PUT",
      headers: authHeaders(seller),
      body: JSON.stringify({
        endpointUrl: `https://localhost:${address.port}/warehouse`,
        signingSecret,
      }),
    });
    assert.equal(privateDestinationConfig.status, 200);
    const blockedPrivateDelivery = await request("/api/seller/warehouse/test", {
      method: "POST",
      headers: authHeaders(seller),
    });
    assert.equal(blockedPrivateDelivery.status, 502);
    assert.equal(receivedRequestCount, 3);
  } finally {
    if (receiver.listening) {
      await new Promise<void>((resolve, reject) => {
        receiver.close((error) => error ? reject(error) : resolve());
      });
    }
    if (adminNotice) await pool.query("DELETE FROM notifications WHERE message=$1", [adminNotice]);
    if (orderId) await pool.query("DELETE FROM orders WHERE id=$1", [orderId]);
    if (productId) await pool.query("DELETE FROM products WHERE id=$1", [productId]);
    if (temporaryBuyer) await pool.query("DELETE FROM users WHERE id=$1", [temporaryBuyer.id]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::bigint[])", [[seller.id, otherSeller.id]]);
  }
});
