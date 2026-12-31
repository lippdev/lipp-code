// The original 14 × 13 sprites still identify faces in the compact T3 view.
// Redrawn for the larger grid on a 56 × 52 canvas. Each moving part carries
// its own shading and a pivot in SVG coordinates. The order follows FACES.
const paint = (body, shade = "", light = "") => ({ body, shade, light });
const move = (kind, part, x, y, amount, delay = 0) => ({ ...part, kind, x, y, amount, delay });
const swing = (part, x, y, angle, delay) => move("swing", part, x, y, angle + "deg", delay);
const lift = (part, dy, delay) => move("lift", part, 0, 0, dy + "px", delay);
const glow = (part, x, y, delay) => move("glow", part, x, y, null, delay);
const box = (x, y, w, h, r = 2) =>
  'M' + (x+r) + ' ' + y + 'H' + (x+w-r) + 'v' + r + 'h' + r + 'V' + (y+h-r) + 'h-' + r +
  'v' + r + 'H' + (x+r) + 'v-' + r + 'h-' + r + 'V' + (y+r) + 'h' + r + 'Z';
const star = (x, y) => 'M' + x + ' ' + y + 'h2v3h3v2h-3v3h-2v-3h-3v-2h3Z';
const wisp = (x, y, delay) => move("steam", paint(
  'M' + x + ' ' + y + 'c-5-6 4-7 0-13h3c4 6-4 8 0 13Z'
), 0, 0, null, delay);

export const PORTRAITS = [
  { // Octopus. The roots tuck behind the head so the arms can turn independently.
    eyes: [15, 34, 15],
    parts: [
      swing(paint("M14 30h6v8h-3v4h-4v3H5v-2H2v-6h4v3h5v-3h3Z", "M5 43h8v2H5ZM2 41h3v2H2Z"), 17, 31, 26),
      swing(paint("M19 32h6v9h-2v5h-3v3h-6v-4h3v-4h2Z", "M14 47h6v2h-6Z"), 22, 34, 18, 65),
      swing(paint("M25 33h6v9h2v5h-2v3h-5v-2h-2v-5h1Z", "M26 48h5v2h-5Z"), 28, 34, -16, 120),
      swing(paint("M31 32h6v9h2v4h3v4h-6v-3h-3v-5h-2Z", "M36 47h6v2h-6Z"), 34, 34, -20, 165),
      swing(paint("M36 30h6v7h3v3h5v-3h4v6h-3v2h-8v-3h-4v-4h-3Z", "M43 43h8v2h-8Zm8-2h3v2h-3Z"), 39, 31, -26, 215),
      paint("M20 2h16v2h5v2h4v3h3v5h2v6h2v9h-2v4h-4v2h-6v2H16v-2h-6v-2H6v-4H4v-9h2v-6h2V9h3V6h4V4h5Z",
        "M4 25h3v4h5v2h8v2h16v-2h8v-2h5v-4h3v4h-2v4h-4v2h-6v2H16v-2h-6v-2H6v-4H4ZM24 25h8v2h-8v-2Z",
        "M12 10h3V8h4V6h7v3h-6v2h-5v3h-3ZM10 24h5v2h-5Zm31 0h5v2h-5Z"),
    ],
  },
  { // Rocket
    eyes: [18, 31, 18],
    parts: [
      move("flare", paint("M20 39h16v5h-3v2h-3v3h-4v-3h-3v-2h-3Z", "", "M24 40h8v3h-2v2h-4v-2h-2Z"), 28, 39, "1.3"),
      paint("M15 24h26v4h5v4h4v4h2v10h-5v-4h-5v-3H14v3H9v4H4V36h2v-4h4v-4h5Z", "M15 24h26v4h5v4h4v4h2v10h-5v-4h-5v-3H14v3H9v4H4V36h2v-4h4v-4h5Z"),
      paint("M25 2h6v3h4v3h3v5h3v6h2v17h-4v3H17v-3h-4V19h2v-6h3V8h3V5h4Z",
        "M14 32h28v4h-3v3H17v-3h-3ZM38 15h3v4h2v13h-5Z", "M20 11h3V8h5v3h-3v3h-5ZM18 29h20v2H18Z"),
    ],
  },
  { // Guard
    eyes: [14, 35, 18],
    parts: [
      lift(paint("M16 14V9h5V6h4V3h6v3h4v3h5v5Z", "", "M25 7h4v4h-4Z"), -3),
      paint("M4 8h5v4h38V8h5v20h-3v7h-5v4h-5v4h-5v3h-4v3h-4v-3h-4v-3h-5v-4h-5v-4H7v-7H4Z",
        "M4 26h4v4h5v3h6v3h6v3h6v-3h6v-3h6v-3h5v-4h4v2h-3v7h-5v4h-5v4h-5v3h-4v3h-4v-3h-4v-3h-5v-4h-5v-4H7v-7H4ZM23 28h10v3H23Z",
        "M9 13h38v2H9ZM9 17h2v7H9Z"),
    ],
  },
  { // Cat
    eyes: [13, 31, 21],
    parts: [
      swing(paint("M34 42h11v-3h3v-6h-2v-5h5v2h2v11h-3v4h-4v2H34Z", "M34 44h12v3H34Z", "M46 28h5v4h-5Z"), 37, 44, 22),
      swing(paint("M5 4h3v2h4v4h4v3h4v6H5Z", "", "M8 10h3v3h3v3H8Z"), 12, 16, -14, 70),
      swing(paint("M31 19v-6h4v-3h4V6h4V4h3v15Z", "", "M37 13h3v-3h3v6h-6Z"), 39, 16, 15, 150),
      paint("M5 15h41v6h2v12h-3v4h-4v4h-3v6h-7v-4H20v4h-7v-7h-3v-3H6v-4H3V22h2Z",
        "M6 33h6v3h27v-3h6v4h-4v4h-3v6h-7v-4H20v4h-7v-7h-3v-3H6ZM23 29h5v3h-5Z",
        "M9 17h12v2H9ZM1 29h10v2H1Zm39 0h10v2H40Z"),
    ],
  },
  { // Beetle
    eyes: [18, 31, 17],
    parts: [
      swing(paint("M11 3h5v4h3v4h3v4h-5v-4h-3V8h-3Z"), 20, 13, -22),
      swing(paint("M40 3h5v5h-3v3h-3v4h-5v-4h3V7h3Z"), 36, 13, 22, 85),
      paint("M4 16h4v4h8v5H7v-3H4Zm48 0h-4v4h-8v5h9v-3h3ZM11 29h34v4H11ZM5 31h6v5H5Zm40 0h6v5h-6ZM11 39h34v4H11ZM6 42h5v5H6Zm39 0h5v5h-5Z"),
      paint(box(13, 11, 30, 33, 4) + box(18, 40, 20, 8),
        "M14 28h28v3H14Zm12 3h4v15h-4ZM17 40h5v3h12v-3h5v4h-3v4H20v-4h-3Z", "M18 13h12v2H18ZM18 33h4v4h-4Zm16 0h4v4h-4Z"),
    ],
  },
  { // Megaphone
    eyes: [7, 21, 20],
    parts: [
      paint("M13 33h9v5h2v9h-8v-4h-3Z", "M13 33h9v5h-9Z"),
      paint("M3 18h4v-3h10v-2h6v-3h6V7h5V4h7v41h-7v-3h-5v-3h-6v-3h-6v-2H7v-3H3Z",
        "M7 30h12v2h6v3h6v3h6v3h4v4h-7v-3h-5v-3h-6v-3h-6v-2H7Z", "M35 8h3v28h-3ZM11 16h8v2h-8Z"),
      move("echo", paint("M45 15h3v3h2v13h-2v3h-3v-4h2V19h-2Z"), 44, 24, null),
    ],
  },
  { // Mug
    eyes: [10, 27, 28],
    parts: [
      wisp(11, 16, 0), wisp(21, 14, 100), wisp(31, 16, 180),
      paint("M39 22h11v2h4v13h-3v3H39v-5h10v-8H39Z", "M41 37h10v3H41Z"),
      paint("M3 18h39v22h-3v4h-4v3H10v-3H6v-4H3Z",
        "M3 38h5v3h6v2h17v-2h6v-3h5v2h-3v4h-4v3H10v-3H6v-4H3ZM19 37h6v2h-6Z",
        "M4 19h37v3H4ZM6 24h3v7H6Z"),
      paint(box(8, 48, 30, 2, 0), box(8, 48, 30, 2, 0)),
    ],
  },
  { // Ghost
    eyes: [15, 34, 19],
    parts: [
      swing(paint("M7 32h42v14h-4v3h-5v-5h-5v-3h-4v6h-6v-6h-5v3h-4v5h-5v-3H7Z",
        "M7 41h5v4h4v4h-5v-3H7ZM40 45h5v-4h4v5h-4v3h-5ZM25 43h6v4h-6Z"), 28, 35, -9),
      paint("M20 3h16v2h5v3h4v4h2v5h2v21H7V17h2v-5h2V8h4V5h5Z",
        "M25 29h6v4h-6ZM45 17h4v21h-4Z", "M12 14h3v-4h5V8h7v3h-6v2h-5v4h-4ZM12 29h5v2h-5Zm27 0h5v2h-5Z"),
    ],
  },
  { // Crab
    eyes: [15, 34, 27],
    parts: [
      swing(paint("M11 27V19H6v-3H3V8h3V5h7v5H9v4h7V7h5v11h-4v9Z",
        "M6 16h15v2h-4v7h-6v-6H6Z"), 14, 25, -17),
      swing(paint("M45 27V19h5v-3h3V8h-3V5h-7v5h4v4h-7V7h-5v11h4v9Z",
        "M50 16H35v2h4v7h6v-6h5Z"), 42, 25, 17, 115),
      paint(box(6, 22, 44, 19, 4) + "M9 39h7v6h-5v4H7v-6h2Zm9 1h6v7h-6Zm14 0h6v7h-6Zm8 0h7v3h2v6h-4v-4h-5Z",
        "M8 36h40v3h-3v2H11v-2H8Z", "M12 23h14v2H12Z"),
    ],
  },
  { // Robot
    eyes: [15, 34, 19],
    parts: [
      swing(paint(box(24, 2, 8, 7) + "M26 9h4v6h-4Z", "", box(26, 3, 4, 3, 1)), 28, 14, 24),
      paint(box(2, 20, 52, 11) + box(12, 41, 32, 8) + "M23 35h10v7H23Z", box(2, 20, 52, 11) + box(23, 36, 10, 6)),
      paint(box(7, 12, 42, 26, 4), box(11, 16, 34, 13) + "M21 31h14v3H21Z",
        "M12 13h23v2H12ZM20 44h4v2h-4Zm6 0h4v2h-4Zm6 0h4v2h-4Z"),
    ],
  },
  { // Wizard
    eyes: [17, 32, 29],
    parts: [
      paint(box(12, 23, 32, 20, 4) + "M16 41h24v4h-6v3h-4v2h-4v-2h-4v-3h-6Z",
        "M15 23h26v5H15ZM24 38h8v3h-8Z", "M18 39h4v4h-4Zm16 0h4v4h-4Z"),
      swing(paint("M12 22v-6h4v-5h4V7h5V4h7V2h11v4h-7v5h4v5h3v6Z",
        "M12 17h31v5H12Z", star(25, 7)), 27, 21, 10),
      paint(box(3, 21, 50, 5), "", "M7 22h22v1H7Z"),
      glow(paint(star(47, 8), "", star(47, 8)), 48, 12, 110),
    ],
  },
  { // Flame
    eyes: [14, 35, 28],
    parts: [
      swing(paint("M17 28v-9h5v-7h4V3h4v4h4v6h4v5h3v10Z", "", "M27 6h2v6h-2Z"), 28, 25, -13),
      lift(paint(box(10, 12, 4, 6, 1) + box(43, 8, 4, 5, 1)), -6, 100),
      paint("M5 31h3v-7h4v-5h3v5h5v-3h17v4h4v-4h3v-5h3v7h3v6h2v12h-3v4h-5v3H13v-3H8v-4H5Z",
        "M5 37h4v4h5v2h9v-4h10v4h10v-2h5v-4h4v4h-3v4h-5v3H13v-3H8v-4H5Z",
        "M21 46h14v-3h-4v-3h-6v3h-4Z"),
    ],
  },
  { // Scholar
    eyes: [16, 33, 23],
    parts: [
      paint(box(12, 16, 32, 24, 4) + box(19, 38, 6, 9) + box(31, 38, 6, 9),
        "M12 19h32v3H12ZM22 34h12v2H22Z", "M23 25h10v2H23Z"),
      swing(paint("M46 10h2v10h2v6h-6v-6h2Z", "", "M45 21h2v4h-2Z"), 47, 10, -26, 60),
      paint("M2 13h7v-2h8V9h8V7h9V5h8V3h11v5h-6v3h-6v6h-5v3H17v-2H9v-2H2Z",
        "M17 16h10v-2h9v-2h5v5h-5v3H17Z", "M27 9h7V7h8v2h-7v2h-8Z"),
    ],
  },
  { // Compass
    eyes: [15, 34, 25],
    parts: [
      paint("M19 2h18v3h6v3h4v5h4v6h2v14h-3v6h-4v4h-6v4H16v-4h-6v-4H6v-6H3V19h2v-6h4V8h4V5h6Z",
        "M18 9h20v3h5v5h3v15h-4v5h-6v3H20v-3h-6v-5h-4V17h3v-5h5Z", "M26 4h4v4h-4ZM6 23h4v4H6ZM46 23h4v4h-4ZM26 41h4v4h-4Z"),
      swing(paint("M26 24v-5h4v-4h4v-4h5v5h-3v4h-4v4Z", "", "M31 19v-4h4v-3h3v4h-3v3Z"), 28, 24, -55),
      paint(box(25, 21, 6, 6), "", box(26, 22, 4, 4, 1)),
    ],
  },
  { // Hard hat
    eyes: [13, 36, 25],
    parts: [
      paint(box(8, 20, 40, 20, 4) + box(13, 39, 8, 9) + box(35, 39, 8, 9),
        "M9 21h38v5H9ZM21 34h14v3H21Z"),
      lift(paint("M8 17v-6h4V7h8V5h5V3h6v2h5v2h8v4h4v6h5v5H3v-5Z",
        "M3 19h50v3H3ZM20 6h3v10h-3Zm13 0h3v10h-3Z", "M26 5h3v9h-3ZM12 12h4V9h3v5h-7Z"), -3),
    ],
  },
  { // Camera
    eyes: [8, 27, 22],
    parts: [
      paint("M36 21h6v-4h5v-3h6v24h-6v-3h-5v-4h-6ZM16 38h9v6h4v5h-6v-4h-5v4h-6v-5h4Z",
        "M36 21h6v-4h5v18h-5v-4h-6Z"),
      paint(box(3, 14, 36, 24, 3) + box(10, 4, 20, 8), "M6 34h30v4H6Z", "M6 16h13v2H6ZM13 6h10v2H13Z"),
      glow(paint(box(34, 5, 6, 6), "", box(35, 6, 3, 3, 1)), 37, 8, 60),
    ],
  },
  { // Clapperboard
    eyes: [14, 35, 29],
    parts: [
      swing(paint("M5 17h7v-2h7v-2h7v-2h7V9h7V7h9v7h-7v2h-7v2h-7v2h-7v2h-7v2H5Z",
        "", "M12 17h5v5h-5Zm12-3h5v5h-5Zm12-4h5v5h-5Z"), 6, 20, 13),
      paint(box(5, 22, 46, 25, 3), "M6 24h44v3H6ZM9 44h38v3H9Z", "M13 22h6v4h-6Zm12 0h6v4h-6Zm12 0h6v4h-6Z"),
    ],
  },
  { // Flask
    eyes: [14, 35, 30],
    parts: [
      paint("M17 4h22v5h-4v10h3v4h4v5h5v6h4v10h-4v4H9v-4H5V34h4v-6h5v-5h4v-4h3V9h-4ZM25 9v12h-3v4h-3v2h18v-2h-3v-4h-3V9Z",
        "M5 40h5v3h36v-3h5v4h-4v4H9v-4H5Z", "M19 5h18v2H19ZM26 38h4v2h-4Z"),
      move("steam", paint(box(26, 20, 4, 4, 1)), 0, 0, null, 0),
      move("steam", paint(box(27, 13, 3, 3, 1)), 0, 0, null, 175),
    ],
  },
  { // Letter
    eyes: [14, 35, 26],
    parts: [
      paint(box(4, 11, 48, 30, 3) + box(14, 39, 7, 9) + box(35, 39, 7, 9),
        "M5 13h46v3h-8v3h-7v3h-6v2h-4v-2h-6v-3h-7v-3H5ZM7 38h42v3H7Z"),
      lift(paint("M5 10h46v3h-8v3h-7v3h-6v2h-4v-2h-6v-3h-7v-3H5Z", "", "M7 10h42v2H7Z"), -5),
    ],
  },
  { // Charts
    eyes: [14, 35, 27],
    parts: [
      move("flare", paint(box(9, 15, 10, 12), "", "M11 17h6v2h-6Z"), 14, 25, "1.8"),
      move("flare", paint(box(23, 9, 10, 18), "", "M25 11h6v2h-6Z"), 28, 25, ".64", 65),
      move("flare", paint(box(37, 3, 10, 24), "", "M39 5h6v2h-6Z"), 42, 25, ".65", 135),
      paint(box(5, 23, 46, 19, 3) + box(14, 40, 7, 9) + box(35, 40, 7, 9),
        "M8 39h40v3H8Z", "M10 24h36v1H10Z"),
    ],
  },
  { // King
    eyes: [15, 34, 27],
    parts: [
      paint(box(7, 21, 42, 20, 4) + box(14, 39, 7, 9) + box(35, 39, 7, 9),
        "M7 24h42v2H7ZM23 36h10v2H23Z"),
      lift(paint("M6 6h4v3h4v4h5v-3h4V7h3V4h4v3h3v3h4v3h5V9h4V6h4v12h-3v5H9v-5H6Z",
        "M9 20h38v3H9Z", box(25, 12, 6, 6) + box(13, 15, 3, 3, 1) + box(40, 15, 3, 3, 1)), -4),
    ],
  },
  { // Skull
    eyes: [12, 34, 17, 10],
    parts: [
      lift(paint("M16 35h4v4h4v-4h8v4h4v-4h4v8h-3v3H19v-3h-3Z", "M19 43h18v3H19Z"), 4),
      paint("M17 3h22v3h6v3h4v5h3v15h-4v4h-7v3H15v-3H8v-4H4V14h3V9h4V6h6Z",
        "M25 27h6v5h-6ZM7 28h9v3h-6v-1H7Zm33 0h9v2h-3v1h-6Z", "M12 11h5V8h11v3H18v3h-6Z"),
    ],
  },
  { // Chick
    eyes: [15, 34, 21],
    parts: [
      swing(paint("M12 32H6v-4H2v10h4v3h7Z"), 12, 35, 40),
      swing(paint("M44 32h6v-4h4v10h-4v3h-7Z"), 44, 35, -40, 60),
      paint(box(9, 10, 38, 33, 6) + "M25 12V8h-4V4h5v3h4V4h5v4h-4v4ZM17 42h6v6h-8v-3h2ZM33 42h6v3h2v3h-8Z",
        "M24 29h8v3h-2v2h-4v-2h-2ZM15 40h26v3H15Z", "M15 15h4v-2h8v3h-8v2h-4ZM11 30h7v2h-7Zm27 0h7v2h-7Z"),
    ],
  },
  { // Gem
    eyes: [15, 34, 21],
    parts: [
      paint("M14 5h28v3h4v4h4v4h4v6h-4v5h-4v4h-4v4h-4v4h-4v5h-4v4h-4v-4h-4v-5h-4v-4h-4v-4h-4v-4H6v-5H2v-6h4v-4h4V8h4Z",
        "M3 18h50v2H3Zm41 2h10v2h-4v5h-4v4h-4v4h-4v4h-4v5h-4v4h-4v-5h3v-5h4v-4h4v-4h4v-4h3Z",
        "M10 14h4v-4h4V7h6v3h-4v4h-4v3h-6Zm17-7h5v4h4v6h-6v-5h-3Z"),
      glow(paint(star(41, 7), "", star(41, 7)), 42, 11, 80),
    ],
  },
];

export function drawPortrait(doc, svg, index, animate) {
  const { eyes: [left, right, y, size = 7], parts } = PORTRAITS[index];
  svg.setAttribute("viewBox", "0 0 56 52");
  const create = (parent, tag) => {
    const node = doc.createElementNS(svg.namespaceURI, tag);
    parent.append(node);
    return node;
  };
  const path = (parent, d, fill, opacity) => {
    if (!d) return;
    const el = create(parent, "path");
    el.setAttribute("d", d);
    el.setAttribute("fill", fill);
    if (opacity) el.setAttribute("fill-opacity", opacity);
  };
  const portrait = create(svg, "g");
  if (animate) portrait.setAttribute("class", "lipp-c-react");
  for (const part of parts) {
    const layer = create(portrait, "g");
    if (animate && part.kind) {
      layer.setAttribute("class", "lipp-c-" + part.kind);
      layer.style.transformOrigin = part.x + "px " + part.y + "px";
      if (part.amount) layer.style.setProperty("--lipp-range", part.amount);
      if (part.delay) layer.style.setProperty("--lipp-delay", part.delay + "ms");
    }
    path(layer, part.body, "currentColor");
    path(layer, part.shade, "#0e1734", ".23");
    path(layer, part.light, "#fff", ".34");
  }
  const eyes = create(portrait, "g");
  if (animate) eyes.setAttribute("class", "lipp-c-eyes");
  path(eyes, box(left, y, size, size + 1, 1) + box(right, y, size, size + 1, 1), "#fff");
}
