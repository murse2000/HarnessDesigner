import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const version = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).version;

function update(path, transform) {
  const file = resolve(root, path);
  const before = readFileSync(file, "utf8");
  const after = transform(before);
  if (after !== before) {
    writeFileSync(file, after);
    console.log(`synced ${path} -> ${version}`);
  }
}

update("src-tauri/tauri.conf.json", (content) => {
  const config = JSON.parse(content);
  config.version = version;
  if (config.app?.windows?.[0]) config.app.windows[0].title = "Harness Designer";
  return `${JSON.stringify(config, null, 2)}\n`;
});

update("src-tauri/Cargo.toml", (content) => content.replace(
  /(\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m,
  `$1${version}$2`,
));

update("src-tauri/Cargo.lock", (content) => content.replace(
  /(name = "harness-designer"\r?\nversion = ")[^"]+(")/,
  `$1${version}$2`,
));

update("package-lock.json", (content) => {
  const lock = JSON.parse(content);
  lock.version = version;
  if (lock.packages?.[""]) lock.packages[""].version = version;
  return `${JSON.stringify(lock, null, 2)}\n`;
});
