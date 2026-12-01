import type { PoolClient } from "pg";
import { hashPassword } from "./auth.js";
import { pool } from "./db.js";

type UserRow = { id: string };
type ProductRow = { id: string; price: string; image_path: string | null };
type RefundStatus = "none" | "requested" | "approved" | "rejected" | "completed";

type OrderFixture = {
  key: string;
  buyerId: string;
  sellerId: string;
  productId: string;
  price: string;
  refundStatus: RefundStatus;
  daysAgo: number;
};

function assertLocalDemoEnvironment(): string {
  const host = (process.env.DB_HOST || "localhost").toLowerCase();
  if (
    process.env.NODE_ENV === "production"
    || process.env.DATABASE_URL
    || !["localhost", "127.0.0.1", "::1"].includes(host)
  ) {
    throw new Error("Demo seeding is allowed only with a local DB_HOST connection, never DATABASE_URL or production.");
  }

  const password = process.env.DEMO_ACCOUNT_PASSWORD;
  if (!password || password.length < 12) {
    throw new Error("Set DEMO_ACCOUNT_PASSWORD to a demo-only password of at least 12 characters.");
  }
  return password;
}

async function upsertUser(
  client: PoolClient,
  email: string,
  fullName: string,
  role: "buyer" | "seller",
  passwordHash: string,
  storeName: string | null,
): Promise<UserRow> {
  const result = await client.query<UserRow>(
    `INSERT INTO users (email, password_hash, full_name, role, status, store_name)
     VALUES ($1, $2, $3, $4, 'approved', $5)
     ON CONFLICT (email) DO UPDATE SET
       password_hash=EXCLUDED.password_hash,
       full_name=EXCLUDED.full_name,
       role=EXCLUDED.role,
       status='approved',
       store_name=EXCLUDED.store_name,
       updated_at=NOW()
     RETURNING id::text`,
    [email, passwordHash, fullName, role, storeName],
  );
  return result.rows[0];
}

function isbn13(index: number): string {
  const body = `978${String(100_000_000 + index).padStart(9, "0")}`;
  const sum = [...body].reduce(
    (total, digit, position) => total + Number(digit) * (position % 2 === 0 ? 1 : 3),
    0,
  );
  return `${body}${(10 - (sum % 10)) % 10}`;
}

async function upsertDemoProduct(
  client: PoolClient,
  sellerId: string,
  index: number,
  imagePath: string | null,
): Promise<ProductRow> {
  const title = `BookHaven Demo Collection ${String(index).padStart(2, "0")}`;
  const price = (12.99 + index).toFixed(2);
  const existing = await client.query<{ id: string }>(
    "SELECT id::text FROM products WHERE seller_id=$1 AND title=$2 ORDER BY id LIMIT 1",
    [sellerId, title],
  );

  if (existing.rowCount) {
    const updated = await client.query<ProductRow>(
      `UPDATE products SET author='BookHaven Demo Author', isbn=$1, genre='Classics',
         condition='new', description=$2, price=$3, stock=20, image_path=$4,
         status='approved', rejection_reason=NULL, updated_at=NOW()
       WHERE id=$5 RETURNING id::text, price::text, image_path`,
      [isbn13(index), `Sample listing for demo seller ${index}.`, price, imagePath, existing.rows[0].id],
    );
    return updated.rows[0];
  }

  const inserted = await client.query<ProductRow>(
    `INSERT INTO products
       (seller_id, title, author, isbn, genre, condition, description, price, stock, image_path, status)
     VALUES ($1, $2, 'BookHaven Demo Author', $3, 'Classics', 'new', $4, $5, 20, $6, 'approved')
     RETURNING id::text, price::text, image_path`,
    [sellerId, title, isbn13(index), `Sample listing for demo seller ${index}.`, price, imagePath],
  );
  return inserted.rows[0];
}

async function upsertOrder(
  client: PoolClient,
  fixture: OrderFixture,
): Promise<void> {
  const reason = fixture.refundStatus === "none"
    ? null
    : `Demo fixture showing ${fixture.refundStatus} refund status.`;
  const orderStatus = fixture.refundStatus === "completed" ? "refunded" : "delivered";
  const shippingAddress = `BookHaven Demo Fixture / ${fixture.key}`;
  const existing = await client.query<{ id: string }>(
    "SELECT id::text FROM orders WHERE buyer_id=$1 AND shipping_address=$2 ORDER BY id LIMIT 1",
    [fixture.buyerId, shippingAddress],
  );
  let orderId: string;

  if (existing.rowCount) {
    orderId = existing.rows[0].id;
    await client.query(
      `UPDATE orders SET status=$1, total_amount=$2, shipping_address=$3,
         refund_status=$4, refund_reason=$5,
         refunded_at=CASE WHEN $4='completed' THEN NOW() ELSE NULL END,
         payment_amount=$2, card_brand='Visa', card_last4='4242',
         created_at=NOW()-($6::int * INTERVAL '1 day'), updated_at=NOW()
       WHERE id=$7`,
      [orderStatus, fixture.price, shippingAddress, fixture.refundStatus, reason, fixture.daysAgo, orderId],
    );
  } else {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO orders
         (buyer_id, status, total_amount, shipping_address, refund_status, refund_reason,
          refunded_at, payment_amount, card_brand, card_last4, created_at)
       VALUES ($1, $2, $3, $4, $5, $6,
         CASE WHEN $5='completed' THEN NOW() ELSE NULL END,
         $3, 'Visa', '4242', NOW()-($7::int * INTERVAL '1 day'))
       RETURNING id::text`,
      [fixture.buyerId, orderStatus, fixture.price, shippingAddress, fixture.refundStatus, reason, fixture.daysAgo],
    );
    orderId = inserted.rows[0].id;
  }

  await client.query(
    `INSERT INTO order_items (order_id, product_id, seller_id, quantity, unit_price, fulfillment_status)
     VALUES ($1, $2, $3, 1, $4, 'shipped')
     ON CONFLICT (order_id, product_id) DO UPDATE SET
       seller_id=EXCLUDED.seller_id,
       quantity=EXCLUDED.quantity,
       unit_price=EXCLUDED.unit_price,
       fulfillment_status='shipped'`,
    [orderId, fixture.productId, fixture.sellerId, fixture.price],
  );

  if (fixture.refundStatus === "none") {
    await client.query("DELETE FROM refund_requests WHERE order_id=$1", [orderId]);
    return;
  }

  const refundMethod = fixture.refundStatus === "completed" ? "store_credit" : "original_payment";
  const reviewed = ["approved", "rejected", "completed"].includes(fixture.refundStatus);
  await client.query(
    `INSERT INTO refund_requests
       (order_id, buyer_id, reason, refund_method, refund_amount, status, reviewed_by, reviewed_at, processed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7,
       CASE WHEN $8 THEN NOW() ELSE NULL END,
       CASE WHEN $6='completed' THEN NOW() ELSE NULL END)
     ON CONFLICT (order_id) DO UPDATE SET
       buyer_id=EXCLUDED.buyer_id,
       reason=EXCLUDED.reason,
       refund_method=EXCLUDED.refund_method,
       refund_amount=EXCLUDED.refund_amount,
       status=EXCLUDED.status,
       reviewed_by=EXCLUDED.reviewed_by,
       reviewed_at=EXCLUDED.reviewed_at,
       processed_at=EXCLUDED.processed_at`,
    [
      orderId,
      fixture.buyerId,
      reason,
      refundMethod,
      fixture.price,
      fixture.refundStatus,
      reviewed ? fixture.sellerId : null,
      reviewed,
    ],
  );
}

async function seedDemo(): Promise<void> {
  const demoPassword = assertLocalDemoEnvironment();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const adminResult = await client.query<UserRow>(
      "SELECT id::text FROM users WHERE email='admin@bookhaven.test' AND role='admin' AND status='approved'",
    );
    const baseSellerResult = await client.query<UserRow>(
      "SELECT id::text FROM users WHERE email='seller@bookhaven.test' AND role='seller' AND status='approved'",
    );
    const baseBuyerResult = await client.query<UserRow>(
      "SELECT id::text FROM users WHERE email='buyer@bookhaven.test' AND role='buyer' AND status='approved'",
    );
    if (!adminResult.rowCount || !baseSellerResult.rowCount || !baseBuyerResult.rowCount) {
      throw new Error("Run npm run db:seed on an empty local demo database before npm run db:seed-demo.");
    }

    const baseSellerId = baseSellerResult.rows[0].id;
    const baseBuyerId = baseBuyerResult.rows[0].id;
    const passwordHash = hashPassword(demoPassword);

    const existingProducts = await client.query<{ image_path: string | null }>(
      "SELECT image_path FROM products WHERE seller_id=$1 AND status='approved' ORDER BY id",
      [baseSellerId],
    );
    const baseProduct = await client.query<ProductRow>(
      "SELECT id::text, price::text, image_path FROM products WHERE seller_id=$1 AND status='approved' ORDER BY id LIMIT 1",
      [baseSellerId],
    );
    if (!baseProduct.rowCount) {
      throw new Error("The seeded seller needs at least one approved listing before demo data can be added.");
    }

    const demoSellers: UserRow[] = [];
    const demoProducts: ProductRow[] = [];
    for (let index = 1; index <= 9; index++) {
      const suffix = String(index).padStart(2, "0");
      const seller = await upsertUser(
        client,
        `demo-seller-${suffix}@bookhaven.test`,
        `Demo Seller ${suffix}`,
        "seller",
        passwordHash,
        `Demo Books ${suffix}`,
      );
      demoSellers.push(seller);
      demoProducts.push(
        await upsertDemoProduct(
          client,
          seller.id,
          index,
          existingProducts.rows[(index - 1) % existingProducts.rows.length]?.image_path ?? null,
        ),
      );
    }

    const demoBuyers: UserRow[] = [];
    for (let index = 2; index <= 4; index++) {
      const suffix = String(index).padStart(2, "0");
      demoBuyers.push(
        await upsertUser(
          client,
          `demo-buyer-${suffix}@bookhaven.test`,
          `Demo Buyer ${suffix}`,
          "buyer",
          passwordHash,
          null,
        ),
      );
    }

    const refundStates: RefundStatus[] = ["none", "requested", "approved", "rejected", "completed"];
    const fixtureOrders: OrderFixture[] = refundStates.map((refundStatus, index) => ({
      key: `buyer-main-${refundStatus}`,
      buyerId: baseBuyerId,
      sellerId: baseSellerId,
      productId: baseProduct.rows[0].id,
      price: baseProduct.rows[0].price,
      refundStatus,
      daysAgo: index + 2,
    }));

    for (let index = 0; index < demoBuyers.length; index++) {
      const product = demoProducts[index];
      fixtureOrders.push({
        key: `buyer-${index + 2}-purchase`,
        buyerId: demoBuyers[index].id,
        sellerId: demoSellers[index].id,
        productId: product.id,
        price: product.price,
        refundStatus: "none",
        daysAgo: index + 2,
      });
    }

    for (const fixture of fixtureOrders) {
      await upsertOrder(client, fixture);
    }

    const completedOrder = fixtureOrders.find((fixture) => fixture.refundStatus === "completed");
    if (completedOrder) {
      await client.query(
        "UPDATE users SET store_credit=$1, updated_at=NOW() WHERE id=$2",
        [completedOrder.price, baseBuyerId],
      );
    }

    const totals = await client.query<{ sellers: string; buyers: string }>(
      `SELECT
         COUNT(*) FILTER (WHERE role='seller' AND status='approved')::text AS sellers,
         COUNT(*) FILTER (WHERE role='buyer' AND status='approved')::text AS buyers
       FROM users`,
    );
    await client.query("COMMIT");
    console.log(
      `Demo fixtures ready: ${totals.rows[0].sellers} approved sellers and ${totals.rows[0].buyers} approved buyers. `
      + "The seeded buyer has orders in all five refund states; run this command again safely to refresh fixtures.",
    );
    console.log("The 9 demo seller accounts and 3 additional demo buyer accounts use DEMO_ACCOUNT_PASSWORD.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

seedDemo()
  .catch((error: unknown) => {
    console.error("Demo data setup failed:", error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
