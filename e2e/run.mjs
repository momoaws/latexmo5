/**
 * Runs the end-to-end tests: `bun run test:e2e`, with Playwright's own arguments behind it.
 *
 * Starts Supabase on this computer (needs Docker) with the SQL of this repository, builds the app
 * against it, and opens it in real browsers. Nothing here can reach the app's live database: its
 * address is replaced before the build, and the browsers refuse every outside address.
 *
 * With E2E_KEEP=1 the database stays on afterwards and is used again; reset it after new SQL with
 * `bunx supabase stop --no-backup --workdir e2e`.
 */
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SUPABASE_CLI = "supabase@3.8.0";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4173;
const APP_PORT = 4174;
const API_PORT = 54321;
const keep = process.env.E2E_KEEP === "1";

function run(command, args, env = {}, quiet = false) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (result.status !== 0)
    throw new Error(
      `${command} ${args.join(" ")} failed\n${result.stdout ?? ""}${result.stderr ?? ""}`,
    );
  return result.stdout ?? "";
}
const supabase = (...args) =>
  run(
    "bunx",
    [SUPABASE_CLI, ...args, "--workdir", "e2e"],
    {
      DO_NOT_TRACK: "1",
      // .env names the live project; the command line tool must not see it.
      SUPABASE_PROJECT_ID: "latexstudio-e2e",
    },
    true,
  );

/** The app's SQL in the order it was applied: drizzle/ first, docs/datenbank/ goes on from there. */
function copyMigrations() {
  const target = path.join(ROOT, "e2e/supabase/migrations");
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  const drizzle = JSON.parse(
    readFileSync(path.join(ROOT, "drizzle/migrations/meta/_journal.json"), "utf8"),
  ).entries.map(({ tag }) => `drizzle/migrations/${tag}.sql`);
  const own = readdirSync(path.join(ROOT, "docs/datenbank"))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => `docs/datenbank/${name}`);
  [...drizzle, ...own].forEach((file, index) =>
    copyFileSync(
      path.join(ROOT, file),
      path.join(target, `${20260101000000 + index}_${path.basename(file)}`),
    ),
  );
}

/**
 * App and Supabase behind one address. The app's own security header only allows encrypted
 * addresses besides its own, and it should stay in force during the tests.
 */
function startGateway() {
  const portOf = (url) =>
    /^\/(auth|rest|realtime|storage|functions)\/v1\//.test(url) ? API_PORT : APP_PORT;
  const server = http.createServer((request, response) => {
    const inner = http.request(
      {
        host: "127.0.0.1",
        port: portOf(request.url),
        path: request.url,
        method: request.method,
        headers: request.headers,
      },
      (answer) => {
        response.writeHead(answer.statusCode, answer.headers);
        answer.pipe(response);
      },
    );
    inner.on("error", () => response.destroy());
    response.on("close", () => inner.destroy());
    request.pipe(inner);
  });
  server.on("upgrade", (request, socket, head) => {
    const inner = net.connect(portOf(request.url), "127.0.0.1", () => {
      const headers = [];
      for (let i = 0; i < request.rawHeaders.length; i += 2)
        headers.push(`${request.rawHeaders[i]}: ${request.rawHeaders[i + 1]}`);
      inner.write(`GET ${request.url} HTTP/1.1\r\n${headers.join("\r\n")}\r\n\r\n`);
      inner.write(head);
      inner.pipe(socket).pipe(inner);
    });
    inner.on("error", () => socket.destroy());
    socket.on("error", () => inner.destroy());
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(PORT, "127.0.0.1", () => resolve(server));
  });
}

async function answers(url) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* Not up yet. */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${url} does not answer`);
}

let app;
let gateway;
let status = 1;
try {
  console.log("Starting Supabase on this computer …");
  copyMigrations();
  supabase("start");
  const { PUBLISHABLE_KEY: key } = JSON.parse(
    supabase("status", "-o", "json").match(/\{[\s\S]*\}/)?.[0] ?? "{}",
  );
  if (!key) throw new Error("The local Supabase did not name its key.");

  const url = `http://127.0.0.1:${PORT}`;
  // These win over .env, which holds the address of the live project.
  const env = {
    NITRO_PRESET: "node-server",
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: key,
    VITE_SUPABASE_PROJECT_ID: "local",
    SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: key,
    SUPABASE_PROJECT_ID: "local",
  };
  console.log("Building the app …");
  run("bun", ["run", "build"], env, true);
  app = spawn("node", [".output/server/index.mjs"], {
    cwd: ROOT,
    env: { ...process.env, ...env, HOST: "127.0.0.1", PORT: String(APP_PORT) },
    stdio: ["ignore", "ignore", "inherit"],
  });
  gateway = await startGateway();
  await answers(`${url}/studio`);

  status = await new Promise((resolve) =>
    spawn(
      "bunx",
      ["playwright", "test", "--config", "e2e/playwright.config.ts", ...process.argv.slice(2)],
      {
        cwd: ROOT,
        env: { ...process.env, E2E_URL: url, E2E_KEY: key },
        stdio: "inherit",
      },
    ).on("close", (code) => resolve(code ?? 1)),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  app?.kill();
  gateway?.closeAllConnections();
  gateway?.close();
  if (!keep)
    try {
      supabase("stop", "--no-backup");
    } catch (error) {
      console.error(error.message);
    }
}
process.exit(status);
