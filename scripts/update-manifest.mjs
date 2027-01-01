// Adds this machine's build to `latest.json`, the file installed copies of Swor read to find an
// update. Run it after `npm run release`, on every machine that builds. See
// docs/core/03-build-and-publish.md.
//
//   node scripts/update-manifest.mjs            writes latest.json and lists the files to upload
//   node scripts/update-manifest.mjs --upload   also uploads them to the draft release

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "mdobydullah/swor";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bundle = join(root, "src-tauri", "target", "release", "bundle");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const tag = `v${version}`;
const arch = { arm64: "aarch64", x64: "x86_64" }[process.arch];

/** What this system builds: the file an update installs and its names in `latest.json`. */
function findBuilds() {
  if (process.platform === "darwin") {
    // The bundler's name has no version or architecture, so two Macs would overwrite each other
    const name = `Swor_${version}_${arch}.app.tar.gz`;
    const built = join(bundle, "macos", "Swor.app.tar.gz");
    if (existsSync(built)) {
      copyFileSync(built, join(bundle, "macos", name));
      copyFileSync(`${built}.sig`, join(bundle, "macos", `${name}.sig`));
    }
    return [{ file: join(bundle, "macos", name), targets: [`darwin-${arch}`] }];
  }
  if (process.platform === "win32") {
    const setup = join(bundle, "nsis", `Swor_${version}_x64-setup.exe`);
    const msi = join(bundle, "msi", `Swor_${version}_x64_en-US.msi`);
    return [
      // The name without an installer is what the updater falls back to
      { file: setup, targets: [`windows-${arch}-nsis`, `windows-${arch}`] },
      { file: msi, targets: [`windows-${arch}-msi`] },
    ];
  }
  const appImage = join(bundle, "appimage", `Swor_${version}_amd64.AppImage`);
  return [{ file: appImage, targets: [`linux-${arch}-appimage`, `linux-${arch}`] }];
}

function gh(args, options = {}) {
  return execFileSync("gh", args, { cwd: root, encoding: "utf8", ...options });
}

/** The file other machines already added to the release, if any. */
function readPublished() {
  try {
    const text = gh(
      ["release", "download", tag, "--repo", REPO, "--pattern", "latest.json", "--output", "-"],
      { stdio: ["ignore", "pipe", "ignore"] }
    );
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const builds = findBuilds();
const missing = builds.flatMap(({ file }) => [file, `${file}.sig`]).filter((f) => !existsSync(f));
if (missing.length > 0) {
  console.error(`Not found:\n  ${missing.join("\n  ")}\nRun "npm run release" first.`);
  process.exit(1);
}

const published = readPublished();
if (published && published.version !== version) {
  console.error(`The release ${tag} has a latest.json for version ${published.version}.`);
  process.exit(1);
}

const manifest = {
  version,
  pub_date: new Date().toISOString(),
  platforms: { ...published?.platforms },
};
for (const { file, targets } of builds) {
  const name = file.split(/[\\/]/).pop();
  const entry = {
    signature: readFileSync(`${file}.sig`, "utf8").trim(),
    url: `https://github.com/${REPO}/releases/download/${tag}/${name}`,
  };
  for (const target of targets) manifest.platforms[target] = entry;
}

const manifestPath = join(bundle, "latest.json");
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${manifestPath} with: ${Object.keys(manifest.platforms).sort().join(", ")}`);

// On Windows the installers are the update files and are uploaded with the release anyway
const uploads = [...builds.map(({ file }) => file), manifestPath];
if (process.argv.includes("--upload")) {
  gh(["release", "upload", tag, "--repo", REPO, "--clobber", ...uploads], { stdio: "inherit" });
  console.log(`Uploaded to the release ${tag}.`);
} else {
  console.log(`Upload to the release ${tag}:\n  ${uploads.join("\n  ")}`);
}
