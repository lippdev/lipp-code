import { BOT_COLORS, BOT_LIMITS, BOT_SHAPES } from "./config.js";
import { THREAD_KEY } from "./threadKey.js";

export const FIELD_LIMITS = { name: 48, role: 72, provider: 80, model: 96, instructions: 8000 };
export const ACCESS = {
  direct: "Só recebe suas missões",
  respond: "Recebe e responde aos colegas",
  coordinate: "Pode chamar outros bots",
};

function assignments(value) {
  const entries = new Map();
  for (const p of Array.isArray(value) ? value.slice(0, 256) : []) {
    const id = typeof p?.id === "string" && /^[a-zA-Z0-9][\w.:-]{0,127}$/.test(p.id) ? p.id : "";
    if (id) entries.set(id, {
      id, title: text(p.title, 120), responsibility: text(p.responsibility, 600),
      permission: typeof p.permission === "string" && Object.hasOwn(ACCESS, p.permission) ? p.permission : "direct",
    });
  }
  return [...entries.values()];
}
const text = (value, size) => typeof value === "string" ? value.trim().slice(0, size) : "";
const safeId = (value) => typeof value === "string" && /^[\w-]{1,80}$/.test(value) ? value : "";
const safeKey = (value) => typeof value === "string" && value.length <= 512 && THREAD_KEY.test(value)
  && !/[\\/?#\u0000-\u001f]/.test(value) && !/^(?:\.{1,2}:|[^:]+:\.{1,2}$)/.test(value) ? value : "";

export const ROUTINES = {
  manual: "Manual",
  interval: "A cada intervalo",
  daily: "Todos os dias",
  weekdays: "Segunda a sexta",
};

export const CHIEF = {
  role: "Chief of Staff", color: "purple", shape: "hexagon",
  instructions: "Organize as prioridades da equipe e identifique bloqueios. Nas missões com contatos autorizados, distribua pedidos específicos a esses colegas. Consolide o progresso em um resumo curto com decisões pendentes e próximos passos. Confirme comigo antes de publicar algo.",
};

export function memberFields(input) {
  const fields = Object.fromEntries(Object.entries(FIELD_LIMITS).map(([key, limit]) => [key, text(input[key], limit)]));
  return {
    ...fields,
    id: safeId(input.id),
    manager: safeId(input.manager),
    projects: assignments(input.projects),
    thread: safeKey(input.thread),
    shape: Object.hasOwn(BOT_SHAPES, input.shape) ? input.shape : "circle",
    color: Object.hasOwn(BOT_COLORS, input.color) ? input.color : "blue",
    routine: Object.hasOwn(ROUTINES, input.routine) ? input.routine : "manual",
    time: typeof input.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(input.time) ? input.time : "09:00",
    minutes: Number.isInteger(+input.minutes) && +input.minutes >= 1 && +input.minutes <= 10080 ? +input.minutes : 60,
  };
}

/** Iterative so corrupt backups cannot make the tree recurse forever. */
export function descendants(team, id) {
  const found = new Set([id]);
  for (const parent of found) {
    for (const member of team) if (member.manager === parent) found.add(member.id);
  }
  return found;
}

export function normalizeTeam(raw) {
  if (!Array.isArray(raw)) return [];
  const team = [];
  for (const item of raw.slice(0, BOT_LIMITS.maxBots)) {
    if (!item || typeof item !== "object") continue;
    const bot = memberFields(item);
    if (!bot.id || !bot.name || team.some((m) => m.id === bot.id)) continue;
    if (bot.thread && team.some((m) => m.thread === bot.thread)) bot.thread = "";
    team.push(bot);
  }
  for (const bot of team) {
    if (!team.some((m) => m.id === bot.manager) || descendants(team, bot.id).has(bot.manager)) bot.manager = "";
  }
  return team;
}

export function putMember(team, fields) {
  const bot = memberFields(fields);
  if (!bot.id || !bot.name) throw new Error("Dê um nome ao bot.");
  if (fields.thread && !bot.thread) throw new Error("Escolha uma conversa válida.");
  if (bot.manager && (!team.some((m) => m.id === bot.manager) || descendants(team, bot.id).has(bot.manager))) {
    throw new Error("Escolha um responsável fora da equipe deste bot.");
  }
  const others = team.filter((m) => m.id !== bot.id);
  if (others.length >= BOT_LIMITS.maxBots) throw new Error(`A equipe já tem ${BOT_LIMITS.maxBots} bots.`);
  if (others.some((m) => m.name.toLowerCase() === bot.name.toLowerCase())) throw new Error("Já existe um bot com esse nome.");
  if (bot.thread && others.some((m) => m.thread === bot.thread)) throw new Error("Essa conversa já pertence a outro bot.");
  return others.length === team.length ? [...team, bot] : team.map((m) => m.id === bot.id ? bot : m);
}

/** Keep the whole branch intact and promote direct reports by one level. */
export function removeMember(team, bot) {
  return team.filter((m) => m.id !== bot.id).map((m) => m.manager === bot.id ? { ...m, manager: bot.manager } : m);
}

export function routineLabel(bot) {
  if (bot.routine === "manual") return "Manual";
  if (bot.routine === "interval") return `A cada ${bot.minutes} min`;
  return `${ROUTINES[bot.routine]} às ${bot.time}`;
}

export function briefing(team, bot, schedule = false) {
  const manager = team.find((m) => m.id === bot.manager);
  const reports = team.filter((m) => m.manager === bot.id);
  const identify = (m) => [m.name, m.role].filter(Boolean).join(" — ");
  return [
    schedule && bot.routine !== "manual" && `Configure uma tarefa recorrente nesta conversa. ${routineLabel(bot)} (horário local). Use as instruções abaixo em cada execução.`,
    `Você é ${identify(bot)}.`,
    manager && `Você responde a ${identify(manager)}.`,
    reports.length && `Sua equipe direta inclui ${reports.map(identify).join(", ")}.`,
    bot.model && `Modelo preferido para esta tarefa: ${bot.model}.`,
    bot.instructions,
  ].filter(Boolean).join("\n\n");
}
