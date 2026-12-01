import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db.js";

const schemaPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../sql/schema.sql");

try {
  await pool.query(await fs.readFile(schemaPath, "utf8"));
  console.log("Database schema is up to date.");
} finally {
  await pool.end();
}
