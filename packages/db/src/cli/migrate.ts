// Usage: DATABASE_URL_ADMIN=postgres://... npm run db:migrate
import { openPg } from "../client.js";
import { migrate } from "../migrate.js";

const url = process.env.DATABASE_URL_ADMIN;
if (!url) {
  console.error("DATABASE_URL_ADMIN is required (admin role that owns the schema).");
  process.exit(2);
}

const handle = await openPg(url, { max: 1 });
try {
  const ran = await migrate(handle, { log: (m) => console.log(m) });
  console.log(ran.length === 0 ? "already up to date" : `applied ${ran.length} migration(s)`);
} finally {
  await handle.close();
}
