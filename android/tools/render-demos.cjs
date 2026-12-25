// Run only when the shared exercise drawings change. No Node or ffmpeg in Gradle.
const fs = require("node:fs");
const path = require("node:path");
const {createRequire} = require("node:module");
const {spawnSync} = require("node:child_process");
const web = createRequire(path.join(__dirname, "../../web/package.json"));
const ts = web("typescript");
const {createElement} = web("react");
const {renderToStaticMarkup} = web("react-dom/server");
const sharp = createRequire(web.resolve("next/package.json"))("sharp");
const dir = path.join(__dirname, "../app/src/main/assets/technique");
fs.mkdirSync(dir, {recursive:true});

for (const ext of [".ts", ".tsx"]) {
  require.extensions[ext] = (mod, fileName) => {
    const {outputText} = ts.transpileModule(fs.readFileSync(fileName, "utf8"), {
      fileName,
      compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
    });
    mod._compile(outputText, fileName);
  };
}
const {motions} = web("./src/features/exercises/motion/index.ts");
const {Figure} = web("./src/features/exercises/motion/figure.tsx");

// Pack the small plan icons into a strip so visible rows need no video decoders.
async function renderStrip(image, motion, base) {
  const size = 96;
  const count = Math.round(motion.duration / 100);
  const frames = [];
  for (let i = 0; i < count; i++) {
    const phase = (motion.preview + i / count) % 1;
    const input = await image(phase).resize(size).png().toBuffer();
    frames.push({input, top: 0, left: i * size});
  }
  await sharp({create: {width: size * count, height: size, channels: 4, background: "transparent"}})
    .composite(frames).webp({lossless: true}).toFile(base + ".frames.webp");
  return Math.round(motion.duration / count);
}

async function render() {
  const iconsOnly = process.argv.includes("--icons-only");
  const indexFile = path.join(dir, "index.json");
  const index = iconsOnly ? JSON.parse(fs.readFileSync(indexFile)) : {};
  for (const [name, motion] of motions) {
    const file = iconsOnly ? index[name]?.file : "exercise_" + String(Object.keys(index).length + 1).padStart(2, "0");
    if (!file) throw Error(`Missing demo for ${name}. Run without --icons-only to update the catalog.`);
    if (!iconsOnly) index[name] = {file, description: motion.description};
    const image = (phase) => {
      const svg = renderToStaticMarkup(createElement(Figure, {pose: motion.pose(phase)}));
      return sharp(Buffer.from(svg), {density:144});
    };
    const base = path.join(dir, file);
    index[name].frameDurationMs = await renderStrip(image, motion, base);
    if (iconsOnly) continue;
    await image(motion.preview).resize(192).webp({lossless:true}).toFile(base + ".webp");
    const count = Math.round(motion.duration * 24 / 1000);
    const frames = [];
    for (let i=0;i<count;i++) {
      frames.push(await image(i / count).resize(512).flatten({background:"#e8f0ec"}).png().toBuffer());
    }
    const result = spawnSync("ffmpeg", ["-v","error","-y","-f","image2pipe","-framerate","24",
      "-i","pipe:0","-an","-threads","3","-c:v","libx264","-profile:v","baseline","-crf","19",
      "-pix_fmt","yuv420p","-movflags","+faststart",base + ".mp4"], {input:Buffer.concat(frames)});
    if (result.status !== 0) throw result.error || Error(result.stderr.toString());
    console.log(file, name);
  }
  fs.writeFileSync(indexFile, JSON.stringify(index,null,2)+"\n");
}
render().catch(error => { console.error(error); process.exitCode = 1; });
