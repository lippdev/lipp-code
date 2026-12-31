import { BOT_COLORS, BOT_SHAPES } from "./config.js";
import { botShapeHasOwnColors } from "./botArt.js";
import { applyAvatarVars, resolveBotPresentation } from "./bots.js";
import { CHIEF, FIELD_LIMITS, ROUTINES, descendants, memberFields } from "./botTeam.js";
import { createBuilder, uniqueId } from "./dom.js";

const shapes = { circle: "Círculo", square: "Quadrado", triangle: "Triângulo", diamond: "Losango", hexagon: "Hexágono", star: "Estrela", football: "Bola de futebol americano", basketball: "Bola de basquete" };
const colors = { blue: "Azul", red: "Vermelho", orange: "Laranja", yellow: "Amarelo", green: "Verde", teal: "Turquesa", purple: "Roxo", pink: "Rosa", gray: "Cinza" };

export function face(doc, bot) {
  const el = doc.createElement("span");
  el.className = "t3plus-bot-swatch";
  el.setAttribute("aria-hidden", "true");
  applyAvatarVars(el, resolveBotPresentation({ key: bot.id, titleLabel: bot.name }, bot));
  return el;
}

/** A draft lives in the form. Sidebar scans and live status changes never replace it. */
export function botEditor(doc, { team, initial, threads, onSave, onCancel }) {
  const h = createBuilder(doc);
  const bot = memberFields(initial);
  const editing = team.some((m) => m.id === bot.id);
  const input = (name, attrs = {}) => h("input", { name, type: "text", maxlength: FIELD_LIMITS[name], value: bot[name], ...attrs });
  const select = (name, choices) => h("select", { name }, choices.map(([value, label]) =>
    h("option", { value, text: label, selected: value === bot[name] })));
  function field(title, control, hint) {
    control.id = uniqueId(control.name);
    const note = hint ? h("small", { id: uniqueId("hint"), text: hint }) : null;
    if (note) control.setAttribute("aria-describedby", note.id);
    return h("div", { class: "lt-field" }, [h("label", { text: title, for: control.id }), control, note]);
  }
  const pair = (...children) => h("div", { class: "lt-pair" }, children);
  const name = input("name", { required: true, placeholder: "Ex. Atlas", autocomplete: "off" });
  const role = input("role", { placeholder: "Ex. Chief of Staff" });
  const instructions = h("textarea", { name: "instructions", rows: 4, maxlength: FIELD_LIMITS.instructions,
    placeholder: "Quais decisões pode tomar? O que deve entregar e quando precisa da sua aprovação?" });
  instructions.value = bot.instructions;
  const unavailable = descendants(team, bot.id);
  const manager = select("manager", [["", "Responde a mim"], ...team.filter((m) => !unavailable.has(m.id)).map((m) => [m.id, m.name])]);
  const claimed = new Set(team.filter((m) => m.id !== bot.id).map((m) => m.thread));
  const choices = threads.filter((t) => !claimed.has(t.key)).sort((a, b) => Number(b.current) - Number(a.current))
    .map((t) => [t.key, [t.current && "Atual", t.title, t.projectKey].filter(Boolean).join(" · ")]);
  if (bot.thread && !choices.some(([key]) => key === bot.thread)) choices.push([bot.thread, "Conversa vinculada fora da barra lateral"]);
  const thread = select("thread", [["", "Vincular depois"], ...choices]);
  const routine = select("routine", Object.entries(ROUTINES));
  const minutes = input("minutes", { type: "number", min: 1, max: 10080 });
  const time = input("time", { type: "time" });
  const clock = field("Horário local", time);
  const interval = field("Minutos", minutes);
  const routineNote = h("small", { text: "Após salvar, copie o pedido de agendamento e envie na conversa do T3. Salvar o perfil não ativa nem altera tarefas." });
  const syncRoutine = () => {
    clock.hidden = time.disabled = !["daily", "weekdays"].includes(routine.value);
    interval.hidden = minutes.disabled = routine.value !== "interval";
    time.required = !time.disabled;
    minutes.required = !minutes.disabled;
    routineNote.hidden = routine.value === "manual";
  };
  routine.addEventListener("change", syncRoutine);
  syncRoutine();

  const avatar = face(doc, bot);
  const shape = select("shape", Object.keys(BOT_SHAPES).map((key) => [key, shapes[key]]));
  const swatches = h("div", { class: "lt-colors", role: "group", "aria-label": "Cor do avatar" });
  function paint() {
    bot.shape = shape.value;
    applyAvatarVars(avatar, resolveBotPresentation({ key: bot.id }, bot));
    swatches.hidden = botShapeHasOwnColors(bot.shape);
    for (const button of swatches.children) button.setAttribute("aria-pressed", String(button.value === bot.color));
  }
  for (const [key, { stops }] of Object.entries(BOT_COLORS)) {
    const button = h("button", { type: "button", value: key, "aria-label": colors[key], title: colors[key] });
    button.style.setProperty("--swatch", stops[1]);
    button.addEventListener("click", () => { bot.color = key; paint(); });
    swatches.append(button);
  }
  shape.addEventListener("change", paint);
  paint();
  const cancel = h("button", { type: "button", text: "Cancelar" });
  cancel.addEventListener("click", onCancel);
  const useChief = h("button", { type: "button", class: "lt-link", text: "Usar exemplo de Chief of Staff" });
  useChief.addEventListener("click", () => {
    if ((role.value || instructions.value) && !doc.defaultView.confirm("Substituir cargo e instruções pelo exemplo de Chief of Staff?")) return;
    role.value = CHIEF.role;
    instructions.value = CHIEF.instructions;
    bot.color = CHIEF.color;
    shape.value = CHIEF.shape;
    paint();
    name.focus();
  });
  const form = h("form", { class: "lt-form", autocomplete: "off" }, [
    h("div", { class: "lt-title" }, [h("h3", { text: editing ? "Editar bot" : "Criar bot" }), !editing && useChief]),
    h("div", { class: "lt-avatar" }, [avatar, field("Avatar", shape), swatches]),
    pair(field("Nome", name), field("Cargo", role)),
    field("Responde a", manager),
    pair(field("Provedor do T3 (ID)", input("provider", { placeholder: "Padrão do projeto" })), field("Modelo (ID)", input("model", { placeholder: "Padrão do projeto" }))),
    h("small", { text: "Preencha os dois IDs para escolher o modelo das missões. Em branco, o T3 usa o padrão do projeto." }),
    field("Instruções", instructions),
    field("Conversa do T3", thread, "O vínculo muda o nome e o avatar só no Lipp Code. Envie as instruções na conversa para aplicar o perfil."),
    pair(field("Frequência desejada", routine), clock, interval), routineNote,
    h("div", { class: "lt-actions lt-save" }, [cancel, h("button", { class: "lt-primary", type: "submit", text: editing ? "Salvar alterações" : "Criar bot" })]),
  ]);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new doc.defaultView.FormData(form));
    onSave({ ...bot, ...values });
  });
  return form;
}
