// AgentCV matcher: the deterministic core.
//
// Every fact an AgentCV agent gives about a candidate comes from here, computed from the
// candidate's own cv.json. The language model only phrases the result. So an agent can
// say "MCP: built custom MCP tools in the Microsoft internship (link)", but it has no way
// to claim a skill the résumé does not show: that skill comes back under notFound.
//
// Pure functions: no DOM and no fetch. The candidate page, its bridge frame, the
// recruiter site and the Node tests all use this file.

import { SKILLS, skillsInText, canonicalSkill, skillLabel, skillGroup, aliasPattern } from "./skills.js";

export const MATCHER_VERSION = "1.0.0";

/** At most this many skills are checked in one call. */
export const MAX_SKILLS = 20;

/** At most this many evidence items are returned per skill. */
export const MAX_EVIDENCE = 3;

/** The line every match result carries, so no agent turns "not found" into "cannot". */
export const HONESTY_NOTE = "Evidence lists only what this résumé states, with links. 'Not found' means the résumé does not mention it, not that the candidate cannot do it.";

/**
 * Check that a CV object has what the matcher needs. Used by the build and the tests.
 *
 * :param cv: The parsed cv.json.
 * :return: A list of problems, empty when the CV is usable.
 */
export function validateCv(cv) {
  const problems = [];
  if (!cv || typeof cv !== "object") {
    return ["cv.json is not an object."];
  }
  for (const key of ["id", "name", "headline"]) {
    if (typeof cv[key] !== "string" || !cv[key].trim()) {
      problems.push(`cv.${key} must be a non-empty string.`);
    }
  }
  for (const listName of ["experience", "projects"]) {
    if (!Array.isArray(cv[listName])) {
      problems.push(`cv.${listName} must be a list.`);
      continue;
    }
    const ids = new Set();
    cv[listName].forEach((item, index) => {
      const where = `cv.${listName}[${index}]`;
      if (!item.id || ids.has(item.id)) {
        problems.push(`${where} needs a unique id.`);
      }
      ids.add(item.id);
      for (const skill of item.skills || []) {
        if (!SKILLS.some((known) => known.id === skill)) {
          problems.push(`${where} lists unknown skill id "${skill}". Use an id from shared/skills.js.`);
        }
      }
      if (item.link && !/^https:\/\//.test(item.link)) {
        problems.push(`${where}.link must be an https URL.`);
      }
    });
  }
  for (const window of cv.availability || []) {
    if (!isIsoDate(window.from) || (window.to && !isIsoDate(window.to))) {
      problems.push(`Availability "${window.kind}" needs from (and optional to) as YYYY-MM-DD.`);
    }
  }
  const withoutDates = JSON.stringify(cv).replace(/\d{4}-\d{2}(-\d{2})?/g, " ");
  if (/\+?\d(?:[\s-]?\d){9,}/.test(withoutDates)) {
    problems.push("cv.json seems to contain a phone number. Keep phone numbers out: every file here is public.");
  }
  return problems;
}

/**
 * Every item that can be evidence: experience first, then projects, each with the skills
 * it shows (its own tags plus the skills its text mentions).
 *
 * :param cv: The parsed cv.json.
 * :return: Evidence items.
 */
export function evidenceItems(cv) {
  const items = [];
  for (const job of cv.experience || []) {
    items.push({
      kind: "experience",
      id: job.id,
      title: job.role,
      org: job.org,
      when: period(job.start, job.end),
      sortKey: job.end === "present" ? "9999-99" : (job.end || job.start || ""),
      link: job.link || "",
      text: [job.role, job.org, job.summary, ...(job.highlights || [])].join(" "),
      skills: unique([...(job.skills || []), ...skillsInText([job.summary, ...(job.highlights || [])].join(" "))]),
    });
  }
  for (const project of cv.projects || []) {
    items.push({
      kind: "project",
      id: project.id,
      title: project.name,
      org: project.context || "",
      when: String(project.year || ""),
      sortKey: String(project.year || ""),
      link: project.link || "",
      outcome: project.outcome || "",
      text: [project.name, project.context, project.summary, project.outcome].join(" "),
      skills: unique([...(project.skills || []), ...skillsInText([project.summary, project.outcome].join(" "))]),
    });
  }
  return items;
}

/**
 * Match a role against the CV.
 *
 * :param cv: The parsed cv.json.
 * :param request: {role?, jobText?, skills?}. Give jobText (a pasted job post) or skills
 *   (a short list such as ["python", "MCP"]), or both.
 * :return: {ok: true, ...result} or {ok: false, reason}.
 */
export function matchRole(cv, request = {}) {
  const role = cleanText(request.role, 120);
  const jobText = cleanText(request.jobText, 6000);
  const phrases = Array.isArray(request.skills)
    ? request.skills.map((s) => cleanText(s, 60)).filter(Boolean)
    : [];
  if (!jobText && phrases.length === 0) {
    return { ok: false, reason: "Give the job text or a list of skills to check." };
  }

  // Requested skills: canonical ids, plus any phrase the taxonomy does not know.
  const requested = [];
  const seen = new Set();
  const add = (entry) => {
    const key = entry.id || `raw:${entry.phrase.toLowerCase()}`;
    if (!seen.has(key) && requested.length < MAX_SKILLS) {
      seen.add(key);
      requested.push(entry);
    }
  };
  for (const phrase of phrases) {
    const id = canonicalSkill(phrase);
    add(id ? { id, phrase } : { id: null, phrase });
  }
  for (const id of skillsInText(jobText)) {
    add({ id, phrase: skillLabel(id) });
  }
  if (requested.length === 0) {
    return { ok: false, reason: "No skills were found in that job text. List the skills to check instead, such as Python, MCP or React." };
  }

  const items = evidenceItems(cv).sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  const matched = [];
  const notFound = [];
  for (const entry of requested) {
    const hits = entry.id
      ? items.filter((item) => item.skills.includes(entry.id))
      : items.filter((item) => aliasPattern(entry.phrase).test(` ${item.text.toLowerCase()} `));
    if (hits.length) {
      matched.push({
        skill: entry.id || entry.phrase,
        label: entry.id ? skillLabel(entry.id) : entry.phrase,
        group: entry.id ? skillGroup(entry.id) : "Other",
        evidenceCount: hits.length,
        evidence: hits.slice(0, MAX_EVIDENCE).map(publicEvidence),
      });
    } else {
      notFound.push({
        skill: entry.id || entry.phrase,
        label: entry.id ? skillLabel(entry.id) : entry.phrase,
        inTaxonomy: Boolean(entry.id),
      });
    }
  }

  const requestedIds = new Set(requested.map((r) => r.id).filter(Boolean));
  const strengths = topSkills(cv)
    .filter((s) => !requestedIds.has(s.skill))
    .slice(0, 5);

  return {
    ok: true,
    candidate: cv.name,
    candidateId: cv.id,
    sample: Boolean(cv.sample),
    role: role || "(role not named)",
    coverage: {
      matched: matched.length,
      requested: requested.length,
      percent: Math.round((100 * matched.length) / requested.length),
      text: `${matched.length} of ${requested.length} requested skills have evidence`,
    },
    matched,
    notFound,
    otherStrengths: strengths,
    availability: availabilitySummary(cv),
    profileLink: cv.links?.profile || "",
    honesty: HONESTY_NOTE,
    matcher: `agentcv-matcher ${MATCHER_VERSION}`,
  };
}

/**
 * The candidate's most evidenced skills.
 *
 * :param cv: The parsed cv.json.
 * :return: [{skill, label, evidenceCount}], most evidence first.
 */
export function topSkills(cv) {
  const counts = new Map();
  for (const item of evidenceItems(cv)) {
    for (const id of item.skills) {
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([skill, evidenceCount]) => ({ skill, label: skillLabel(skill), evidenceCount }));
}

/**
 * Check whether the candidate is available for a role starting (and maybe ending) on
 * given dates.
 *
 * :param cv: The parsed cv.json.
 * :param request: {kind: "internship"|"full-time"|"any", start: "YYYY-MM-DD", end?: "YYYY-MM-DD"}.
 * :param today: Today's date as YYYY-MM-DD (passed in, so tests are stable).
 * :return: {ok: true, fits, ...} or {ok: false, reason}.
 */
export function checkAvailability(cv, request = {}, today = isoToday()) {
  const kind = request.kind || "any";
  const start = request.start;
  const end = request.end || "";
  if (!isIsoDate(start)) {
    return { ok: false, reason: "Give the start date as YYYY-MM-DD.", field: "start" };
  }
  if (end && !isIsoDate(end)) {
    return { ok: false, reason: "Give the end date as YYYY-MM-DD, or leave it out.", field: "end" };
  }
  if (end && end < start) {
    return { ok: false, reason: "The end date is before the start date.", field: "end" };
  }
  const windows = (cv.availability || []).filter((w) => kind === "any" || w.kind === kind);
  if (windows.length === 0) {
    return {
      ok: true,
      fits: false,
      answer: `This résumé lists no ${kind} availability.`,
      windows: availabilitySummary(cv),
      today: withWeekday(today),
    };
  }
  const fitting = windows.filter((w) => start >= w.from && (!w.to || !end || end <= w.to) && (!w.to || start <= w.to));
  const best = fitting[0] || null;
  let answer;
  if (best) {
    answer = `Yes: ${describeWindow(best)}.`;
  } else {
    const nearest = windows.slice().sort((a, b) => a.from.localeCompare(b.from))[0];
    answer = start < nearest.from
      ? `Not from ${withWeekday(start)}. The earliest ${nearest.kind} start is ${withWeekday(nearest.from)}.`
      : `Not for those dates. The résumé lists: ${windows.map(describeWindow).join("; ")}.`;
  }
  return {
    ok: true,
    fits: Boolean(best),
    answer,
    requested: { kind, start: withWeekday(start), end: end ? withWeekday(end) : "" },
    windows: availabilitySummary(cv),
    today: withWeekday(today),
  };
}

/**
 * The public profile: everything an agent may say about the candidate. It leaves out the
 * contact email, which only the candidate's own interview window shows.
 *
 * :param cv: The parsed cv.json.
 * :param today: Today's date as YYYY-MM-DD.
 * :return: Plain JSON.
 */
export function publicProfile(cv, today = isoToday()) {
  return {
    candidate: cv.name,
    candidateId: cv.id,
    sample: Boolean(cv.sample),
    sampleNote: cv.sample ? "This is a fictional sample candidate, made to demonstrate AgentCV." : "",
    headline: cv.headline,
    summary: cv.summary || "",
    location: cv.location || "",
    links: cv.links || {},
    education: (cv.education || []).map((e) => ({ school: e.school, degree: e.degree, when: period(e.start, e.end) })),
    experience: (cv.experience || []).map((job) => ({
      id: job.id,
      role: job.role,
      org: job.org,
      place: job.place || "",
      when: period(job.start, job.end),
      summary: job.summary,
      highlights: job.highlights || [],
      skills: (job.skills || []).map(skillLabel),
      link: job.link || "",
    })),
    projects: (cv.projects || []).map((p) => ({
      id: p.id,
      name: p.name,
      year: p.year,
      context: p.context || "",
      summary: p.summary,
      outcome: p.outcome || "",
      skills: (p.skills || []).map(skillLabel),
      link: p.link || "",
    })),
    achievements: cv.achievements || [],
    topSkills: topSkills(cv).slice(0, 12),
    availability: availabilitySummary(cv),
    today: withWeekday(today),
    honesty: HONESTY_NOTE,
  };
}

/**
 * Availability windows as readable lines.
 *
 * :param cv: The parsed cv.json.
 * :return: [{kind, from, to, text}].
 */
export function availabilitySummary(cv) {
  return (cv.availability || []).map((w) => ({
    kind: w.kind,
    from: w.from,
    to: w.to || "",
    text: describeWindow(w),
  }));
}

function describeWindow(w) {
  const range = w.to ? `${withWeekday(w.from)} to ${withWeekday(w.to)}` : `from ${withWeekday(w.from)}`;
  return `${w.kind} ${range}${w.note ? ` (${w.note})` : ""}`;
}

function publicEvidence(item) {
  const out = { kind: item.kind, title: item.title, org: item.org, when: item.when };
  if (item.outcome) {
    out.outcome = item.outcome;
  }
  if (item.link) {
    out.link = item.link;
  }
  return out;
}

/**
 * Format a YYYY-MM or YYYY-MM-DD range for people.
 */
export function period(start, end) {
  const fmt = (value) => {
    if (!value) return "";
    if (value === "present") return "present";
    const [year, month] = String(value).split("-");
    if (!month) return year;
    const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${names[Number(month) - 1] || ""} ${year}`.trim();
  };
  const a = fmt(start);
  const b = fmt(end);
  return a && b ? `${a} – ${b}` : a || b;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Today's date in the visitor's time zone, as YYYY-MM-DD. */
export function isoToday() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/** "2027-01-15" → "Fri, Jan 15, 2027 (2027-01-15)". */
export function withWeekday(iso) {
  if (!isIsoDate(iso)) {
    return String(iso || "");
  }
  const date = new Date(`${iso}T00:00:00Z`);
  const text = date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${text} (${iso})`;
}

function cleanText(value, max) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function unique(list) {
  return [...new Set(list)];
}
