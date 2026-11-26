// Usage: DATABASE_URL_ADMIN=postgres://... npm run db:add-owner -- --clerk-user-id user_xxx [--email you@example.com]
import { parseArgs } from "node:util";
import { openPg } from "../client.js";
import { addOwner } from "../owners.js";

const { values } = parseArgs({
  options: {
    "clerk-user-id": { type: "string" },
    email: { type: "string" },
  },
});

const clerkUserId = values["clerk-user-id"];
const url = process.env.DATABASE_URL_ADMIN;
if (!url || !clerkUserId) {
  console.error("Required: DATABASE_URL_ADMIN env and --clerk-user-id <id>. Optional: --email <address>.");
  process.exit(2);
}

const handle = await openPg(url, { max: 1 });
try {
  const result = await addOwner(handle.raw, { clerkUserId, email: values.email ?? null });
  console.log(`${result.created ? "created" : "updated"} owner ${result.id}`);
} finally {
  await handle.close();
}
