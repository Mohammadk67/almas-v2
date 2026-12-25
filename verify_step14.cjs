const fs = require("fs");
const { execSync } = require("child_process");

function runCmd(cmd) {
  try {
    const out = execSync(cmd, {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }
    });
    return { ok: true, out: out.trim() };
  } catch (err) {
    const out = ((err.stdout || "") + "\n" + (err.stderr || "")).trim();
    return { ok: false, out };
  }
}

const lines = [];
lines.push("================================================================");
lines.push("گزارش اجرای گام ۱-۴ — رابط کاربری فاز ۱، بیلد و دیپلوی زنده");
lines.push("زمان اجرا: " + new Date().toLocaleString("fa-IR"));
lines.push("================================================================\n");

// Update package.json deploy script
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
pkg.scripts.deploy = "npm run build:client && wrangler deploy";
fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n", "utf8");

lines.push("1) نصب کتابخانه آیکون اصلی (@phosphor-icons/react):");
const instIcons = runCmd("npm install @phosphor-icons/react");
lines.push(instIcons.ok ? "   [OK] @phosphor-icons/react نصب شد." : "   [ERR]\n" + instIcons.out);

lines.push("\n2) نتیجه تحلیل ایستا (Static Analysis):");
const tscClient = runCmd("npx tsc --noEmit");
const tscWorker = runCmd("npx tsc -p tsconfig.worker.json --noEmit");
const eslintRes = runCmd("npx eslint src");

lines.push("   - TypeScript (Client + Shared): " + (tscClient.ok ? "[OK] 0 errors" : "[ERR]\n" + tscClient.out));
lines.push("   - TypeScript (Worker + Shared): " + (tscWorker.ok ? "[OK] 0 errors" : "[ERR]\n" + tscWorker.out));
lines.push("   - ESLint: " + (eslintRes.ok ? "[OK] 0 errors" : "[ERR]\n" + eslintRes.out));

lines.push("\n3) بیلد فرانت‌اند (npm run build:client):");
const buildRes = runCmd("npm run build:client");
lines.push(buildRes.ok ? "   [OK] بیلد موفق:\n" + buildRes.out : "   [ERR] خطای بیلد:\n" + buildRes.out);

lines.push("\n4) استقرار روی سایت زنده کلودفلر (npx wrangler deploy):");
if (buildRes.ok && tscClient.ok && tscWorker.ok && eslintRes.ok) {
  const deployRes = runCmd("npx wrangler deploy");
  lines.push(deployRes.ok ? "   [OK] دیپلوی زنده انجام شد:\n" + deployRes.out : "   [ERR] خطای دیپلوی:\n" + deployRes.out);
} else {
  lines.push("   [SKIP] به دلیل خطا در تحلیل ایستا یا بیلد، دیپلوی انجام نشد.");
}

lines.push("\n5) وضعیت گیت محلی (Git Commit):");
runCmd("git add .");
const commitRes = runCmd('git commit -m "Phase 1: core source of truth, individual auth, audit logs, backups"');
lines.push("   " + (commitRes.ok ? "[OK] کامیت محلی ثبت شد." : commitRes.out.split("\n")[0]));

lines.push("\n6) فایل‌های ساخته‌شده یا تغییرکرده در گام ۱-۴:");
[
  "index.html",
  "src/client/styles.css",
  "src/client/api.ts",
  "src/client/overlay.tsx",
  "src/client/App.tsx",
  "src/client/main.tsx",
  "package.json"
].forEach((f) => lines.push("   - " + f));

fs.writeFileSync("STEP_1_4_OUTPUT.txt", lines.join("\n"), "utf8");