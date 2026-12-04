import decompress from "decompress";
import path from "path";
import fs from "fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function cleanDir(dir: string) {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  fs.mkdirSync(dir, { recursive: true });
}

function copyMacX11Dependencies(executable: string, libraryDir: string) {
  const pending = [executable, ...fs.readdirSync(libraryDir)
    .filter(name => name.endsWith(".dylib"))
    .map(name => path.join(libraryDir, name))];
  const copied = new Set<string>();
  for (const binary of pending) {
    const links = execFileSync("otool", ["-L", binary], { encoding: "utf8" });
    for (const line of links.split("\n")) {
      const source = line.trim().split(" (")[0];
      if (!source.startsWith("/opt/X11/lib/") || !source.endsWith(".dylib") || copied.has(source)) continue;
      copied.add(source);
      const destination = path.join(libraryDir, path.basename(source));
      fs.copyFileSync(source, destination);
      pending.push(destination);
    }
  }
}

async function setupMagick() {
  const hostTarget = process.platform === "win32"
    ? (process.arch === "ia32" ? "win32" : "win64")
    : process.platform === "darwin"
      ? "darwin"
      : process.platform === "linux"
        ? "linux"
        : undefined;
  const target = process.argv[2] || hostTarget;
  const dest = path.join(__dirname, "..", "bin", "image-magick");
  cleanDir(dest);

  switch (target) {
    case "win64":
      console.log("Extracting ImageMagick for:", target);
      await decompress(path.join(__dirname, "..", "tools/image-magick/", "win-magick-x64.zip"), dest);
      break;
    case "win32":
      console.log("Extracting ImageMagick for:", target);
      await decompress(path.join(__dirname, "..", "tools/image-magick/", "win-magick-x86.zip"), dest);
      break;
    case "darwin": {
      console.log("Extracting ImageMagick for:", target);
      await decompress(path.join(__dirname, "..", "tools/image-magick/", "apple-magick.tar.gz"), dest);
      const executable = path.join(dest, "ImageMagick-7.0.10", "bin", "magick");
      copyMacX11Dependencies(executable, path.join(path.dirname(executable), "..", "lib"));
      fs.renameSync(executable, executable + "-bin");
      fs.chmodSync(executable + "-bin", 0o755);
      fs.writeFileSync(executable, [
        '#!/bin/sh',
        'bin_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 1',
        'export MAGICK_HOME="$bin_dir/.."',
        'export DYLD_LIBRARY_PATH="$MAGICK_HOME/lib"',
        'exec "$bin_dir/magick-bin" "$@"',
        '',
      ].join('\n'), { mode: 0o755 });
      break;
    }
    case "linux": {
      console.log("Extracting ImageMagick for:", target);
      const image = path.join(dest, "magick.AppImage");
      fs.copyFileSync(path.join(__dirname, "..", "tools/image-magick/", "magick"), image);
      fs.chmodSync(image, 0o755);
      execFileSync(image, ["--appimage-extract"], { cwd: dest, stdio: ["ignore", "ignore", "inherit"] });
      fs.unlinkSync(image);
      fs.writeFileSync(path.join(dest, "magick"), [
        '#!/bin/sh',
        'tool_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 1',
        'exec "$tool_dir/squashfs-root/AppRun" "$@"',
        '',
      ].join('\n'), { mode: 0o755 });
      break;
    }
    default:
      console.error("Plataforma não suportada:", target);
      process.exit(1);
  }

}

setupMagick().catch(err => {
  console.error("Erro ao configurar ImageMagick:", err);
  process.exitCode = 1;
});
