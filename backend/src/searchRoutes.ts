import { Router } from "express";
import { pool } from "./db.js";
import { parsePositiveId } from "./validation.js";

export const searchRouter = Router();

// Column expressions come from this fixed list, never from user input.
const FIELDS: Record<string, string> = {
  title: "p.title",
  author: "p.author",
  genre: "p.genre",
  isbn: "replace(p.isbn, '-', '')",
};

searchRouter.get("/", async (req, res) => {
  const queryValue = (key: string, fallback: string): string | null => {
    const value = req.query[key];
    if (value === undefined) return fallback;
    return typeof value === "string" ? value.trim() : null;
  };
  const field = queryValue("field", "title");
  const genre = queryValue("genre", "");
  const sort = queryValue("sort", "title-asc");
  let q = queryValue("q", "");
  if (field === null || genre === null || sort === null || q === null ||
      genre.length > 100 || q.length > 200) {
    res.status(400).json({ error: "Invalid search parameters." });
    return;
  }
  const column = FIELDS[field];
  if (!column) {
    res.status(400).json({ error: "field must be title, author, genre, or isbn." });
    return;
  }
  if (field === "isbn") q = q.replace(/[-\s]/g, "");

  const params: string[] = [];
  let where = "p.status = 'approved'";
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, "\\$&")}%`);
    where += ` AND ${column} ILIKE $${params.length}`;
  }
  if (genre) {
    params.push(genre);
    where += ` AND lower(p.genre) = lower($${params.length})`;
  }

  const sortOptions: Record<string, string> = {
    "title-asc": "p.title ASC",
    "title-desc": "p.title DESC",
    "price-asc": "p.price ASC",
    "price-desc": "p.price DESC",
    "newest": "p.created_at DESC",
  };
  const orderBy = sortOptions[sort];
  if (!orderBy) {
    res.status(400).json({ error: "Invalid sort option." });
    return;
  }

  const pageInput = queryValue("page", "1");
  const limitInput = queryValue("limit", "12");
  const page = pageInput !== null && /^\d+$/.test(pageInput) ? Number(pageInput) : NaN;
  const limit = limitInput !== null && /^\d+$/.test(limitInput) ? Number(limitInput) : NaN;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    res.status(400).json({ error: "page must be a positive integer and limit must be between 1 and 100." });
    return;
  }

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM products p JOIN users u ON u.id = p.seller_id
     WHERE ${where}`,
    params,
  );
  const total = countResult.rows[0].total;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  const dataParams = [...params, limit, offset];
  const result = await pool.query(
    `SELECT p.id, p.title, p.author, p.isbn, p.genre, p.condition, p.price, p.stock,
            p.image_path AS "imagePath", (p.stock = 0) AS "outOfStock", u.full_name AS "sellerName"
     FROM products p JOIN users u ON u.id = p.seller_id
     WHERE ${where} ORDER BY ${orderBy}, p.id ASC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams,
  );
  res.json({
    products: result.rows,
    message: result.rows.length ? undefined : "No results found.",
    pagination: {
      page: safePage,
      limit,
      total,
      totalPages,
    },
  });
});

searchRouter.get("/compare", async (req, res) => {
  const idsInput = req.query.ids;
  const rawIds = typeof idsInput === "string" ? idsInput.split(",") : [];
  const parsedIds = rawIds.map(parsePositiveId);
  const ids = [...new Set(parsedIds.filter((value): value is number => value !== null))];
  if (typeof idsInput !== "string" || rawIds.length < 2 || rawIds.length > 4 ||
      parsedIds.some((value) => value === null) || ids.length < 2) {
    res.status(400).json({ error: "Select at least two valid books to compare." });
    return;
  }
  const result = await pool.query(
    `SELECT p.id, p.title, p.author, p.isbn, p.genre, p.condition, p.description, p.price, p.stock,
            p.image_path AS "imagePath", u.full_name AS "sellerName"
     FROM products p JOIN users u ON u.id = p.seller_id
     WHERE p.id = ANY($1::bigint[]) AND p.status = 'approved'
     ORDER BY p.title`,
    [ids],
  );
  res.json({ products: result.rows });
});

searchRouter.get("/genres", async (_req, res) => {
  const result = await pool.query("SELECT name FROM genres ORDER BY name");
  res.json({ genres: result.rows.map((row) => row.name) });
});

searchRouter.get("/:id", async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (id === null) {
    res.status(400).json({ error: "Invalid id." });
    return;
  }
  const result = await pool.query(
    `SELECT p.id, p.title, p.author, p.isbn, p.genre, p.condition, p.description, p.price, p.stock,
            p.image_path AS "imagePath", u.full_name AS "sellerName"
     FROM products p JOIN users u ON u.id = p.seller_id
     WHERE p.id = $1 AND p.status = 'approved'`,
    [id],
  );
  if (!result.rowCount) {
    res.status(404).json({ error: "Listing not found." });
    return;
  }
  res.json({ product: result.rows[0] });
});