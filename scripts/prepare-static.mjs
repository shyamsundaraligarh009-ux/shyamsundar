import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "dist-public");
const publicSrc = path.join(root, "public");
const publicOut = path.join(outDir, "public");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(publicOut, { recursive: true });

// Copy all files in public/ to dist-public/public/ AND dist-public/ (except index.html)
for (const entry of fs.readdirSync(publicSrc, { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const srcPath = path.join(publicSrc, entry.name);
  fs.copyFileSync(srcPath, path.join(publicOut, entry.name));
  if (entry.name !== "index.html") {
    fs.copyFileSync(srcPath, path.join(outDir, entry.name));
  }
}

// Copy root index.html as verity.html so "/" rewrites cleanly to portfolio.html on Vercel CDN
fs.copyFileSync(path.join(root, "index.html"), path.join(outDir, "verity.html"));
console.log("Prepared static Vercel CDN output in dist-public/");
