import { createBuilder, setText } from "./dom.js";

// A stable spiral keeps nearby points apart without a simulation running in the sidebar.
function point(x, y, index, count, radius, phase = 0) {
  const angle = index * Math.PI * (3 - Math.sqrt(5)) - 1.15 + phase;
  const distance = radius * Math.sqrt((index + 1) / count);
  return [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance];
}

export function createProjectMap(doc, { changed, row, badge, button, activate }) {
  const h = createBuilder(doc);
  let selection = null;
  function select(key) {
    selection = key;
    changed();
  }
  function svg(name, attrs) {
    const el = doc.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  }
  function render(items, now) {
    const groups = new Map();
    for (const item of items) {
      const key = item.projectKey || item.project;
      if (!groups.has(key)) groups.set(key, { key, name: item.project, items: [] });
      groups.get(key).items.push(item);
    }
    const active = groups.get(selection);
    if (!active) selection = null;
    const clusters = active ? [active] : [...groups.values()];
    if (!clusters.length) return [h("p", { class: "la-empty", text: "Nenhuma conversa nesta seleção." })];

    const graph = svg("svg", { viewBox: "0 0 300 300", class: "la-map", "aria-hidden": "true" });
    const edges = svg("g", { class: "la-edges" });
    const points = svg("g", {});
    const hubs = svg("g", {});
    graph.append(edges, points, hubs);
    const description = active ? active.name : clusters.length + (clusters.length === 1 ? " projeto · " : " projetos · ") +
      items.length + (items.length === 1 ? " conversa" : " conversas");
    const caption = h("div", { class: "la-map-caption", text: description });
    const rows = [];
    const bots = new Map();
    const radius = 126 / Math.sqrt(clusters.length);
    function link([x1, y1], [x2, y2], shared = false) {
      edges.append(svg("line", { x1, y1, x2, y2, class: shared ? "la-shared" : "" }));
    }
    function node(parent, [cx, cy], r, cls, label, action) {
      const circle = svg("circle", { cx, cy, r, class: cls });
      circle.addEventListener("mouseenter", () => setText(caption, label));
      circle.addEventListener("mouseleave", () => setText(caption, description));
      circle.addEventListener("click", action);
      parent.append(circle);
      return circle;
    }
    clusters.forEach(({ key, name, items }, i) => {
      const center = i ? point(150, 150, i - 1, clusters.length - 1, 141 - radius * .85) : [150, 150];
      const emblem = badge({ project: name });
      const enter = () => select(active ? null : key);
      const label = name + " · " + items.length;
      const hub = node(hubs, center, Math.min(9, radius * .22), "la-hub", label, enter);
      hub.style.setProperty("--la-hue", emblem.style.getPropertyValue("--la-hue"));
      if (!active) {
        const entry = button(label, [emblem, h("span", { class: "la-title", text: name }),
          h("span", { class: "la-age", text: String(items.length) })], enter, { class: "la-row", "data-project": key });
        entry.onmouseenter = entry.onfocus = () => hub.classList.add("la-current");
        entry.onmouseleave = entry.onblur = () => hub.classList.remove("la-current");
        rows.push(entry);
      }
      items.forEach((item, j) => {
        const pos = point(...center, j, items.length, radius * (clusters.length === 1 ? 1 : .84), i);
        if (active) rows.push(row(item, now, true));
        link(center, pos);
        if (item.bot) {
          const previous = bots.get(item.bot.id);
          if (previous) link(previous, pos, true);
          bots.set(item.bot.id, pos);
        }
        const cls = ["la-thread", item.bot && "la-bot", item.settled && "la-saved", item.active && "la-current"].filter(Boolean).join(" ");
        node(points, pos, Math.max(1.7, Math.min(active ? 6 : 2.8, radius / Math.sqrt(items.length) * .49)),
          cls, (item.original || item.title) + " · " + name, () => activate(item));
      });
    });
    const intro = active ? button("Voltar aos projetos", "← Todos os projetos", () => select(null), { class: "la-section" })
      : h("div", { class: "la-map-guide", text: "Escolha um projeto para explorar" });
    const legend = h("div", { class: "la-legend" }, ["Chat", "Guardada", "Bot"].map(text => h("span", { text })));
    return [intro, graph, caption, legend, ...rows];
  }
  return { render, get selection() { return selection; }, reset() { selection = null; } };
}
