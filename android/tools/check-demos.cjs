const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dir = path.join(__dirname, "../app/src/main/assets/technique");
const catalog = JSON.parse(fs.readFileSync(path.join(dir, "index.json")));
assert.equal(Object.keys(catalog).length, 73);
for (const extension of ["mp4", "webp", "frames.webp"]) {
  const contents = new Set();
  for (const {file, description, frameDurationMs} of Object.values(catalog)) {
    assert.ok(description.length > 0);
    assert.ok(Number.isInteger(frameDurationMs) && frameDurationMs > 0);
    const data = fs.readFileSync(path.join(dir, file + "." + extension));
    assert.equal(data.toString("ascii", 4, 8) === "ftyp", extension === "mp4");
    if (extension.endsWith("webp")) assert.equal(data.toString("ascii", 8, 12), "WEBP");
    contents.add(data.toString("base64"));
  }
  assert.equal(contents.size, Object.keys(catalog).length);
}
