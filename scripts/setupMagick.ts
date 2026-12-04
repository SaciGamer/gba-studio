import decompress from "decompress";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function cleanDir(dir: string) {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  fs.mkdirSync(dir, { recursive: true });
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
    case "darwin":
      console.log("Extracting ImageMagick for:", target);
      await decompress(path.join(__dirname, "..", "tools/image-magick/", "apple-magick.tar.gz"), dest);
      fs.chmodSync(path.join(dest, "ImageMagick-7.0.10", "bin", "magick"), 0o755);
      break;
    case "linux":
      console.log("Extracting ImageMagick for:", target);
      fs.copyFileSync(path.join(__dirname, "..", "tools/image-magick/", "magick"), path.join(dest, "magick"));
      fs.chmodSync(path.join(dest, "magick"), 0o755);
      break;
    default:
      console.error("Plataforma não suportada:", target);
      process.exit(1);
  }

}

setupMagick().catch(err => {
  console.error("Erro ao configurar ImageMagick:", err);
  process.exitCode = 1;
});
