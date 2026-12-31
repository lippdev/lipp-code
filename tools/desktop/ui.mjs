// What the installer looks like in a terminal: Lipp Code's name in dither pixels over
// its glow, a menu, and a small dither bar while something runs. Nothing waits
// for an animation: the menu takes keys from its first frame, and a bar shows only
// while its work does. Without a color terminal it is all plain lines.
import { emitKeypressEvents } from "node:readline";

const BAYER = [[0]];
while (BAYER.length < 8) {
  const n = BAYER.length;
  const old = BAYER.map((row) => [...row]);
  for (let y = 0; y < n * 2; y += 1) BAYER[y] = Array.from({ length: n * 2 }, (_, x) => 4 * old[y % n][x % n] + [[0, 2], [3, 1]][y < n ? 0 : 1][x < n ? 0 : 1]);
}
const NAME = [
  "#.....#####.####..####......####..###..####..#####",
  "#.......#...#...#.#...#....#.....#...#.#...#.#....",
  "#.......#...#...#.#...#....#.....#...#.#...#.#....",
  "#.......#...####..####.....#.....#...#.#...#.####.",
  "#.......#...#.....#........#.....#...#.#...#.#....",
  "#.......#...#.....#........#.....#...#.#...#.#....",
  "#####.#####.#.....#.........####..###..####..#####",
];
const GLOW = [[4, 18, 66], [9, 48, 148], [43, 95, 208], [147, 168, 220]];
const WHITE = [255, 255, 255];
export const LOGO = { columns: 60, rows: 8 };

const esc = "\u001b[";
const to256 = ([r, g, b]) => 16 + 36 * Math.round((r / 255) * 5) + 6 * Math.round((g / 255) * 5) + Math.round((b / 255) * 5);

/** The logo at `ms` after it began, as terminal lines. Two pixels per character, one above the other. */
export function logoFrame(ms, depth = 24) {
  const { columns, rows } = LOGO;
  const rise = 1 - (1 - Math.min(1, ms / 450)) ** 3;
  const left = Math.floor((columns - NAME[0].length) / 2);
  const pixel = (x, y) => {
    const ink = (dx, dy) => NAME[y - 4 + dy]?.[x - left + dx] === "#";
    if (ink(0, 0)) return WHITE;
    // The glow is dark right around the letters, so the name reads where it is brightest.
    const beside = [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => ink(dx, dy)));
    const far = Math.hypot((x - columns / 2 + 0.5) / (columns / 2), (rows * 2 + 1 - y) / (rows * 2 + 2));
    const level = (1.12 * rise - far + 0.05 * Math.sin(ms / 420 + x / 5)) * 4.4;
    const step = Math.floor(level + (BAYER[y % 8][x % 8] + 0.5) / 64);
    return step < 1 ? null : GLOW[Math.min(step, beside ? 1 : 4) - 1];
  };
  const paint = (color, back) => (color ? `${esc}${back ? 48 : 38};${depth >= 24 ? `2;${color.join(";")}` : `5;${to256(color)}`}m` : `${esc}${back ? 49 : 39}m`);
  return Array.from({ length: rows }, (_, row) => {
    let line = "";
    let last = "";
    for (let x = 0; x < columns; x += 1) {
      const top = pixel(x, row * 2);
      const bottom = pixel(x, row * 2 + 1);
      const [style, char] = !top && !bottom ? [`${esc}0m`, " "] : top ? [paint(top) + paint(bottom, true), "▀"] : [paint(bottom) + paint(null, true), "▄"];
      if (style !== last) line += style;
      last = style;
      line += char;
    }
    return `  ${line}${esc}0m`;
  });
}

/** A short bar of shade characters with a light running through it. */
export function barFrame(ms, width = 10) {
  return Array.from({ length: width }, (_, i) => " ░▒▓█"[Math.max(0, Math.min(4, Math.round(2 + 2.2 * Math.sin(ms / 110 - i * 0.75))))]).join("");
}

const CONTROL = /\u001b\[[0-9;?]*[A-Za-z]/g;
/** Cuts a line to the terminal's width, so a redraw never has to guess how it wrapped. A cut line ends in an ellipsis. */
export function fit(line, columns) {
  const cut = [...line.replace(CONTROL, "")].length > columns;
  let room = cut ? columns - 1 : columns;
  let out = "";
  let at = 0;
  for (const match of [...line.matchAll(CONTROL), { index: line.length, 0: "" }]) {
    const text = [...line.slice(at, match.index)].slice(0, room);
    room -= text.length;
    out += text.join("") + (cut && room === 0 && text.length ? "…" : "") + match[0];
    at = match.index + match[0].length;
  }
  return out;
}

export class Cancelled extends Error {}

export function createUi({ output = process.stdout, input = process.stdin, env = process.env, now = () => performance.now() } = {}) {
  const depth = output.isTTY && !env.NO_COLOR && !env.CI && env.TERM !== "dumb" ? output.getColorDepth?.(env) ?? 1 : 1;
  const fancy = depth >= 8;
  const color = (code) => (text) => (fancy ? `${esc}${code}m${text}${esc}0m` : text);
  const paint = { blue: color(depth >= 24 ? "38;2;96;150;255" : "38;5;75"), dim: color("2"), bold: color("1"), green: color("32") };
  const write = (text) => output.write(text);
  const began = now();
  let view = null; // what is being redrawn, so a printed line goes above it

  /** Draws `lines(ms)` over itself until `stop`. The last frame stays, or `final` takes its place. */
  function live(lines, { every = 50 } = {}) {
    let height = 0;
    const draw = (rows) => {
      const width = Math.max(20, (output.columns || 80) - 1);
      const body = rows.map((row) => `${fit(row, width)}${esc}0m${esc}K`).join("\n");
      // One update, so a slow terminal never shows half a frame.
      write(`${esc}?2026h${height ? `${esc}${height}A` : ""}\r${body}\n${esc}J${esc}?2026l`);
      height = rows.length;
    };
    write(`${esc}?25l`);
    const show = () => draw(lines(now() - began));
    show();
    const timer = setInterval(show, every);
    view = {
      show,
      above(text) { write(`${height ? `${esc}${height}A` : ""}\r${esc}J${text}\n`); height = 0; show(); },
      stop(final) { clearInterval(timer); view = null; draw(final ?? lines(now() - began)); write(`${esc}?25h`); },
    };
    return view;
  }

  /** Calls `press(name)` for each key until the returned function is called. Ctrl+C always ends the run. */
  function keys(press) {
    emitKeypressEvents(input);
    const raw = Boolean(input.setRawMode);
    if (raw) input.setRawMode(true);
    const heard = (text, key = {}) => press(key.ctrl && key.name === "c" ? "stop" : key.name ?? text ?? "");
    input.on("keypress", heard);
    input.resume();
    return () => { input.off("keypress", heard); if (raw) input.setRawMode(false); input.pause(); };
  }

  const roomForLogo = () => fancy && (output.columns || 0) >= LOGO.columns + 4 && (output.rows || 0) >= LOGO.rows + 12;
  let logoShown = false;

  return {
    fancy, paint,
    log: (line = "") => (view ? view.above(line) : write(`${line}\n`)),

    /** Lets the person pick one of `options` ({ value, label, note }). The logo plays above the first menu. */
    async choose(title, options, { start = 0, intro = "" } = {}) {
      const logo = !logoShown && roomForLogo();
      logoShown = true;
      let at = start;
      const wide = Math.max(...options.map(({ label }) => label.length));
      const lines = (ms, done) => [
        ...(logo ? ["", ...logoFrame(ms, depth), ""] : [""]),
        ...(intro ? [`  ${paint.dim(intro)}`, ""] : []),
        `  ${paint.bold(title)}`, "",
        ...(done ? [`  ${paint.green("✓")} ${options[at].label}`] : [
          ...options.map(({ label, note }, i) => `  ${i === at ? paint.blue("›") : " "} ${i === at ? paint.bold(label) : label}${" ".repeat(wide - label.length)}   ${paint.dim(note ?? "")}`),
          "", paint.dim("  ↑ ↓ and Enter"),
        ]),
      ];
      return new Promise((done, fail) => {
        const menu = live((ms) => lines(ms));
        const free = keys((key) => {
          if (key === "up" || key === "k") at = (at + options.length - 1) % options.length;
          else if (key === "down" || key === "j" || key === "tab") at = (at + 1) % options.length;
          else if (options[Number(key) - 1]) at = Number(key) - 1;
          if (key === "return" || key === "enter" || options[Number(key) - 1]) { free(); menu.stop(lines(now() - began, true)); done(options[at].value); }
          else if (["stop", "escape", "q"].includes(key)) { free(); menu.stop(); fail(new Cancelled("Nothing was changed.")); }
          else menu.show();
        });
      });
    },

    /** Shows `label` with the bar while `work` runs, then a tick. Quick work shows only the tick. */
    async during(label, work) {
      let bar = null;
      const timer = fancy ? setTimeout(() => { bar = live((ms) => [`  ${paint.blue(barFrame(ms))}  ${label}`]); }, 120) : null;
      const end = (mark) => { clearTimeout(timer); const line = `  ${mark} ${label}`; if (bar) bar.stop([line]); else write(`${line}\n`); };
      try {
        const result = await work;
        end(paint.green("✓"));
        return result;
      } catch (error) {
        end("✗");
        throw error;
      }
    },

    /** Shows `lines(bar)`, and at the end `lines("")`, until `until()` is true or a key's action returns how it ended. Resolves to "seen", "left" or "late". */
    async waitFor(lines, { until, actions = {}, every = 400, limit = 15 * 60 * 1000 }) {
      return new Promise((done) => {
        const started = now();
        const guide = live((ms) => lines(paint.blue(barFrame(ms))));
        let checking = false;
        let over = false;
        const finish = (how) => {
          if (over) return;
          over = true;
          clearInterval(timer);
          free();
          guide.stop(lines(""));
          done(how);
        };
        const timer = setInterval(async () => {
          if (checking) return;
          checking = true;
          const seen = await until().catch(() => false);
          checking = false;
          if (seen) finish("seen");
          else if (now() - started > limit) finish("late");
        }, every);
        const free = keys(async (key) => {
          if (["stop", "escape", "q"].includes(key)) finish("left");
          else {
            const how = await actions[key]?.();
            if (how) finish(how); else if (!over) guide.show();
          }
        });
      });
    },
  };
}
