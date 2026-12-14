import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDirectory, "..");
const tempDirectory = resolve(projectRoot, ".tmp");

mkdirSync(tempDirectory, { recursive: true });

execFileSync(
  process.execPath,
  [resolve(projectRoot, "node_modules/vite/bin/vite.js"), "build"],
  {
    cwd: projectRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      TEMP: tempDirectory,
      TMP: tempDirectory,
      TMPDIR: tempDirectory
    }
  }
);

const outputDirectory = resolve(projectRoot, "dist");

if (!existsSync(outputDirectory)) {
  mkdirSync(outputDirectory, { recursive: true });
}

copyFileSync(
  resolve(projectRoot, "manifest.json"),
  resolve(outputDirectory, "manifest.json")
);
