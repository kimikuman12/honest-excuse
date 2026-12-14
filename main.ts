// The Honest Excuse — one line, honestly too honest.
//
// The deck was finished early. The crime was not the work; it was the
// six hours of theatre afterwards, polishing a done thing until it
// *looked* like a full day's work — by which point the day was gone
// and the deadline with it. Every office knows this person. Some
// mornings, every office is this person.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LINE =
  "Sorry it's late: the deck was done at 9, but I spent six hours making it look like it took until 5, and by the time it looked expensive, it was tomorrow.";

// Gate: UTF-8 text, 1..280 characters, one line, one sentence.
if (LINE.length < 1 || LINE.length > 280) throw new Error(`line is ${LINE.length} chars`);
if (LINE.includes("\n")) throw new Error("line must be one line");
if ((LINE.match(/\./g) ?? []).length !== 1) throw new Error("line must be one sentence");

// ---------------------------------------------------------------- PNG ----
const crcTable = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

type RGB = [number, number, number];
const CREAM: RGB = [250, 243, 226];
const INK: RGB = [24, 32, 56];
const CORAL: RGB = [238, 96, 72];
const GOLD: RGB = [232, 176, 32];
const TEAL: RGB = [24, 128, 128];
const PAPER: RGB = [255, 253, 248];
const GREY: RGB = [120, 126, 140];
const SKY: RGB = [168, 216, 234];

class Canvas {
  px: Buffer;
  w: number;
  h: number;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w;
    this.h = h;
    this.px = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i++) this.px.set(bg, i * 3);
  }
  set(x: number, y: number, c: RGB) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px.set(c, (y * this.w + x) * 3);
  }
  rect(x: number, y: number, w: number, h: number, c: RGB) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c);
  }
  frame(x: number, y: number, w: number, h: number, t: number, c: RGB) {
    this.rect(x, y, w, t, c); this.rect(x, y + h - t, w, t, c);
    this.rect(x, y, t, h, c); this.rect(x + w - t, y, t, h, c);
  }
  disc(cx: number, cy: number, r: number, c: RGB) {
    for (let y = cy - r; y <= cy + r; y++)
      for (let x = cx - r; x <= cx + r; x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.set(x, y, c);
  }
  ring(cx: number, cy: number, r: number, t: number, c: RGB) {
    for (let y = cy - r; y <= cy + r; y++)
      for (let x = cx - r; x <= cx + r; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r && d >= r - t) this.set(x, y, c);
      }
  }
  line(x0: number, y0: number, x1: number, y1: number, t: number, c: RGB) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++)
      this.disc(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, t / 2, c);
  }
  text(s: string, x: number, y: number, scale: number, c: RGB) {
    let cx = x;
    for (const ch of s.toUpperCase()) {
      const glyph = FONT[ch] ?? FONT[" "];
      glyph.forEach((row, gy) => {
        [...row].forEach((bit, gx) => {
          if (bit === "#") this.rect(cx + gx * scale, y + gy * scale, scale, scale, c);
        });
      });
      cx += 6 * scale;
    }
    return cx - x;
  }
  textWidth(s: string, scale: number) { return s.length * 6 * scale - scale; }
  centered(s: string, cx: number, y: number, scale: number, c: RGB) {
    this.text(s, Math.round(cx - this.textWidth(s, scale) / 2), y, scale, c);
  }
  wrap(s: string, x: number, y: number, maxChars: number, scale: number, c: RGB, leading: number) {
    const words = s.split(" ");
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      if ((cur + " " + w).trim().length > maxChars) { lines.push(cur.trim()); cur = w; }
      else cur += " " + w;
    }
    if (cur.trim()) lines.push(cur.trim());
    lines.forEach((l, i) => this.text(l, x, y + i * leading, scale, c));
    return lines.length;
  }
  clock(cx: number, cy: number, r: number, hour: number, minute: number, face: RGB, rim: RGB) {
    this.disc(cx, cy, r, rim);
    this.disc(cx, cy, r - 14, face);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.disc(cx + Math.sin(a) * (r - 34), cy - Math.cos(a) * (r - 34), i % 3 === 0 ? 7 : 4, GREY);
    }
    const ha = ((hour % 12) + minute / 60) / 12 * Math.PI * 2;
    const ma = (minute / 60) * Math.PI * 2;
    this.line(cx, cy, cx + Math.sin(ha) * (r - 62), cy - Math.cos(ha) * (r - 62), 13, INK);
    this.line(cx, cy, cx + Math.sin(ma) * (r - 40), cy - Math.cos(ma) * (r - 40), 9, CORAL);
    this.disc(cx, cy, 11, INK);
  }
  toPNG(): Buffer {
    const raw = Buffer.alloc(this.h * (1 + this.w * 3));
    for (let y = 0; y < this.h; y++)
      this.px.copy(raw, y * (1 + this.w * 3) + 1, y * this.w * 3, (y + 1) * this.w * 3);
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0); ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

// 5x7 bitmap font, uppercase only (text() uppercases its input).
const FONT: Record<string, string[]> = {
  " ": ["     ","     ","     ","     ","     ","     ","     "],
  A: [" ### ","#   #","#   #","#####","#   #","#   #","#   #"],
  B: ["#### ","#   #","#   #","#### ","#   #","#   #","#### "],
  C: [" ####","#    ","#    ","#    ","#    ","#    "," ####"],
  D: ["#### ","#   #","#   #","#   #","#   #","#   #","#### "],
  E: ["#####","#    ","#    ","#### ","#    ","#    ","#####"],
  F: ["#####","#    ","#    ","#### ","#    ","#    ","#    "],
  G: [" ####","#    ","#    ","#  ##","#   #","#   #"," ### "],
  H: ["#   #","#   #","#   #","#####","#   #","#   #","#   #"],
  I: ["#####","  #  ","  #  ","  #  ","  #  ","  #  ","#####"],
  J: ["#####","    #","    #","    #","    #","#   #"," ### "],
  K: ["#   #","#  # ","# #  ","##   ","# #  ","#  # ","#   #"],
  L: ["#    ","#    ","#    ","#    ","#    ","#    ","#####"],
  M: ["#   #","## ##","# # #","# # #","#   #","#   #","#   #"],
  N: ["#   #","##  #","# # #","#  ##","#   #","#   #","#   #"],
  O: [" ### ","#   #","#   #","#   #","#   #","#   #"," ### "],
  P: ["#### ","#   #","#   #","#### ","#    ","#    ","#    "],
  Q: [" ### ","#   #","#   #","#   #","# # #","#  # "," ## #"],
  R: ["#### ","#   #","#   #","#### ","# #  ","#  # ","#   #"],
  S: [" ####","#    ","#    "," ### ","    #","    #","#### "],
  T: ["#####","  #  ","  #  ","  #  ","  #  ","  #  ","  #  "],
  U: ["#   #","#   #","#   #","#   #","#   #","#   #"," ### "],
  V: ["#   #","#   #","#   #","#   #","#   #"," # # ","  #  "],
  W: ["#   #","#   #","#   #","# # #","# # #","## ##","#   #"],
  X: ["#   #"," # # ","  #  ","  #  ","  #  "," # # ","#   #"],
  Y: ["#   #","#   #"," # # ","  #  ","  #  ","  #  ","  #  "],
  Z: ["#####","    #","   # ","  #  "," #   ","#    ","#####"],
  "0": [" ### ","#  ##","# # #","##  #","#   #","#   #"," ### "],
  "1": ["  #  "," ##  ","# #  ","  #  ","  #  ","  #  ","#####"],
  "2": [" ### ","#   #","    #","   # ","  #  "," #   ","#####"],
  "3": ["#####","   # ","  #  ","   # ","    #","#   #"," ### "],
  "4": ["   # ","  ## "," # # ","#  # ","#####","   # ","   # "],
  "5": ["#####","#    ","#### ","    #","    #","#   #"," ### "],
  "6": [" ### ","#    ","#    ","#### ","#   #","#   #"," ### "],
  "7": ["#####","    #","   # ","  #  ","  #  ","  #  ","  #  "],
  "8": [" ### ","#   #","#   #"," ### ","#   #","#   #"," ### "],
  "9": [" ### ","#   #","#   #"," ####","    #","    #"," ### "],
  ".": ["     ","     ","     ","     ","     ","     ","  #  "],
  ",": ["     ","     ","     ","     ","     ","  #  "," #   "],
  ":": ["     ","  #  ","     ","     ","     ","  #  ","     "],
  "'": ["  #  ","  #  "," #   ","     ","     ","     ","     "],
  "-": ["     ","     ","     ","#####","     ","     ","     "],
  ">": ["#    "," #   ","  #  ","   # ","  #  "," #   ","#    "],
  "/": ["    #","   # ","   # ","  #  "," #   "," #   ","#    "],
  "!": ["  #  ","  #  ","  #  ","  #  ","  #  ","     ","  #  "],
  "$": ["  #  "," ####","# #  "," ### ","  # #","#### ","  #  "],
};

// -------------------------------------------------------------- scenes ----
// 1) Hero: one enormous clock, the finished deck beside it, the line.
function sceneHero(): Buffer {
  const c = new Canvas(1200, 675, CREAM);
  c.rect(0, 560, 1200, 115, INK);
  c.clock(265, 285, 225, 9, 0, PAPER, CORAL);
  c.centered("DONE AT 9", 265, 590, 5, CREAM);
  // The deck: a slide card, already finished, gold seal and all.
  c.rect(585, 85, 530, 400, PAPER);
  c.frame(585, 85, 530, 400, 8, INK);
  c.rect(585, 85, 530, 64, TEAL);
  c.text("THE DECK", 620, 102, 4, PAPER);
  c.disc(1052, 117, 24, GOLD);
  c.centered("$", 1052, 103, 4, INK);
  c.wrap(LINE, 620, 178, 26, 3, INK, 34);
  c.rect(620, 428, 300, 10, CORAL);
  c.text("153 / 280 CHARS", 620, 450, 2, GREY);
  return c.toPNG();
}

// 2) The six hours of theatre: 9 done, 5 looked right, 12 tomorrow.
function sceneTheatre(): Buffer {
  const c = new Canvas(1200, 675, SKY);
  c.rect(0, 545, 1200, 130, INK);
  const stops: Array<[number, number, string, string, RGB]> = [
    [215, 9, "9 AM", "ACTUALLY DONE", TEAL],
    [600, 5, "5 PM", "LOOKED EXPENSIVE", GOLD],
    [985, 12, "12 AM", "IT WAS TOMORROW", CORAL],
  ];
  for (const [x, hour, big, small, rim] of stops) {
    c.clock(x, 255, 165, hour, 0, PAPER, rim);
    c.centered(big, x, 452, 6, INK);
    c.centered(small, x, 585, 3, CREAM);
  }
  for (const x of [400, 785]) {
    c.line(x, 255, x + 48, 255, 12, INK);
    c.line(x + 48, 255, x + 24, 232, 12, INK);
    c.line(x + 48, 255, x + 24, 278, 12, INK);
  }
  // Sparkles appear only once the deck starts looking expensive.
  for (const [x, y] of [[505, 95], [700, 80], [660, 140], [540, 150]] as const) {
    c.line(x - 16, y, x + 16, y, 6, GOLD);
    c.line(x, y - 16, x, y + 16, 6, GOLD);
  }
  return c.toPNG();
}

// 3) Tomorrow: sunrise, a calendar page turned, the gilded deck delivered.
function sceneTomorrow(): Buffer {
  const c = new Canvas(1200, 675, INK);
  c.disc(1020, 150, 95, GOLD); // sunrise, unpaid overtime's witness
  c.rect(0, 520, 1200, 155, [16, 20, 38]);
  // Calendar page, already turned.
  c.rect(90, 90, 330, 400, PAPER);
  c.rect(90, 90, 330, 74, CORAL);
  c.centered("TOMORROW", 255, 108, 4, PAPER);
  for (let r = 0; r < 4; r++)
    for (let col = 0; col < 5; col++)
      c.rect(122 + col * 56, 196 + r * 62, 40, 44, r === 0 && col === 0 ? GOLD : [226, 228, 234]);
  c.frame(122, 196, 40, 44, 5, CORAL); // today, already spent
  // The deck, now in a gold frame it never needed.
  c.rect(520, 150, 560, 340, PAPER);
  c.frame(520, 150, 560, 340, 16, GOLD);
  c.frame(548, 178, 504, 284, 5, INK);
  c.centered("THE DECK", 800, 225, 7, INK);
  c.centered("FINISHED AT 9", 800, 305, 4, TEAL);
  c.centered("DELIVERED TOMORROW", 800, 360, 4, CORAL);
  c.centered("SORRY IT'S LATE", 600, 578, 6, CREAM);
  return c.toPNG();
}

// ----------------------------------------------------------------- run ----
const here = dirname(fileURLToPath(import.meta.url));
const shots: Array<[string, Buffer]> = [
  ["01-done-at-nine.png", sceneHero()],
  ["02-six-hours-of-theatre.png", sceneTheatre()],
  ["03-delivered-tomorrow.png", sceneTomorrow()],
];
mkdirSync(join(here, "screenshots"), { recursive: true });
for (const [name, png] of shots) writeFileSync(join(here, "screenshots", name), png);

mkdirSync(join(here, "out"), { recursive: true });
writeFileSync(join(here, "out", "entry.txt"), LINE + "\n");
try {
  mkdirSync("/output", { recursive: true });
  writeFileSync("/output/entry.txt", LINE + "\n");
} catch {
  // Outside the grading sandbox /output may not be writable; out/ has it.
}
console.log(LINE);
console.log(`(${LINE.length} of 280 characters, one line, one sentence)`);
