import { Router } from "express";
import { pool } from "./db.js";
import { isValidIsbn } from "./isbn.js";
import { detectImageType, saveImage, uploadImage } from "./images.js";
import { notifyAdmins } from "./notifications.js";
import { boundedText, parsePositiveId } from "./validation.js";

export const sellerListingsRouter = Router();

const CONDITIONS = ["new", "used"];

const LISTING_COLUMNS = `id, title, author, isbn, genre, condition, description, price, stock,
  image_path AS "imagePath", status, rejection_reason AS "rejectionReason", created_at AS "createdAt"`;

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const parsePrice = (value: unknown): number | null => {
  const raw = text(String(value ?? ""));
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const price = Number(raw);
  return Number.isFinite(price) && price > 0 ? price : null;
};
const parseStock = (value: unknown): number | null => {
  const raw = typeof value === "number" ? String(value) : text(value);
  if (!/^\d+$/.test(raw)) return null;
  const stock = Number(raw);
  return Number.isSafeInteger(stock) && stock >= 0 ? stock : null;
};

// Returns the canonical genre name from the genres table, or null if it isn't listed
async function canonicalGenre(value: string): Promise<string | null> {
  const result = await pool.query("SELECT name FROM genres WHERE lower(name) = lower($1)", [value]);
  return result.rowCount ? result.rows[0].name : null;
}

// The logged-in seller's own listings, in every review state
sellerListingsRouter.get("/", async (req, res) => {
  const result = await pool.query(
    `SELECT ${LISTING_COLUMNS} FROM products WHERE seller_id = $1 ORDER BY created_at DESC`,
    [req.user!.id],
  );
  res.json({ listings: result.rows });
});

sellerListingsRouter.patch("/:id", async (req, res) => {
  const listingId = parsePositiveId(req.params.id);
  if (listingId === null) { res.status(400).json({ error: "Invalid listing id." }); return; }
  const body = req.body ?? {};
  const title = boundedText(body.title, 1, 200), author = boundedText(body.author, 1, 200);
  const genre = boundedText(body.genre, 1, 100), description = boundedText(body.description, 1, 5000);
  const isbn = text(body.isbn).replace(/[-\s]/g, "");
  const condition = text(body.condition).toLowerCase();
  const price = parsePrice(body.price), stock = parseStock(body.stock);
  if (title === null || author === null || !isbn || isbn.length > 20 || genre === null || description === null ||
      !CONDITIONS.includes(condition) || price === null || stock === null) {
    res.status(400).json({ error: "Enter a valid price greater than 0 with no more than two decimal places (for example, 12.99)." }); return;
  }
  if (!isValidIsbn(isbn)) {
    res.status(400).json({ error: "Invalid ISBN. Enter a valid ISBN-10 or ISBN-13." }); return;
  }
  const validGenre = await canonicalGenre(genre);
  if (!validGenre) { res.status(400).json({ error: "Please choose a genre from the list." }); return; }

  const result = await pool.query(
    `UPDATE products SET title=$1, author=$2, isbn=$3, genre=$4, description=$5, condition=$6, price=$7, stock=$8,
       status=CASE WHEN status='approved' THEN 'pending' ELSE status END, rejection_reason=NULL, updated_at=NOW()
     WHERE id=$9 AND seller_id=$10 RETURNING ${LISTING_COLUMNS}`,
    [title, author, isbn, validGenre, description, condition, price, stock, listingId, req.user!.id],
  );
  if (!result.rowCount) { res.status(404).json({ error: "Listing not found." }); return; }
  await notifyAdmins(`Seller #${req.user!.id} edited listing "${title}" and submitted it for moderation.`);
  res.json({ listing: result.rows[0] });
});

sellerListingsRouter.delete("/:id", async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (id === null) { res.status(400).json({ error: "Invalid listing id." }); return; }
  const result = await pool.query("DELETE FROM products WHERE id=$1 AND seller_id=$2 AND NOT EXISTS (SELECT 1 FROM order_items WHERE product_id=$1) RETURNING id", [id, req.user!.id]);
  if (!result.rowCount) { res.status(409).json({ error: "Listing not found or has existing orders." }); return; }
  res.status(204).send();
});

// New listings start as pending until an admin approves them.
// Sent as multipart/form-data so an optional cover image can be included.
sellerListingsRouter.post("/", uploadImage, async (req, res) => {
  const body = req.body ?? {};
  const title = boundedText(body.title, 1, 200);
  const author = boundedText(body.author, 1, 200);
  const isbn = text(body.isbn).replace(/[-\s]/g, "");
  const genre = boundedText(body.genre, 1, 100);
  const condition = text(body.condition).toLowerCase();
  const description = boundedText(body.description, 1, 5000);
  const price = parsePrice(body.price);
  const stock = parseStock(body.stock);

  if (title === null || author === null || genre === null || description === null || !isbn || isbn.length > 20) {
    res.status(400).json({ error: "Title, author, genre, and description are required." });
    return;
  }
  const validGenre = await canonicalGenre(genre);
  if (!validGenre) {
    res.status(400).json({ error: "Please choose a genre from the list." });
    return;
  }
  if (!isValidIsbn(isbn)) {
    res.status(400).json({ error: "Invalid ISBN. Enter a valid ISBN-10 or ISBN-13." });
    return;
  }
  if (!CONDITIONS.includes(condition)) {
    res.status(400).json({ error: "Condition must be new or used." });
    return;
  }
  if (price === null) {
    res.status(400).json({ error: "Enter a valid price greater than 0 with no more than two decimal places (for example, 12.99)." });
    return;
  }
  if (stock === null) {
    res.status(400).json({ error: "Stock must be a whole number of 0 or more." });
    return;
  }

  const imageType = req.file ? detectImageType(req.file.buffer) : null;
  if (req.file && !imageType) {
    res.status(400).json({ error: "Cover image must be a JPEG, PNG, or WebP file." });
    return;
  }

  // Save the image and the listing together so neither is left behind on failure
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const imagePath = req.file && imageType ? await saveImage(client, req.file.buffer, imageType, req.user!.id) : null;
    const result = await client.query(
      `INSERT INTO products (seller_id, title, author, isbn, genre, condition, description, price, stock, image_path, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending')
       RETURNING ${LISTING_COLUMNS}`,
      [req.user!.id, title, author, isbn, validGenre, condition, description, price, stock, imagePath],
    );
    await client.query("COMMIT");
    await notifyAdmins(`Seller #${req.user!.id} submitted listing "${title}" for moderation.`);
    res.status(201).json({ listing: result.rows[0], message: "Listing submitted for admin review." });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});