// Checks a résumé pasted as plain text against a job post.
//
// Same rule as the AgentCV matcher: code finds the evidence, the AI only phrases it.
// For each skill the job asks for, the result says where the résumé shows it:
//   - "shown": a line about work, a project or study mentions it (the line is the proof)
//   - "listed": only a skills list mentions it, with no line showing it used
//   - "missing": the résumé does not mention it
// Pure functions: no DOM and no fetch.
import { skillsInText, canonicalSkill, skillLabel, skillGroup, aliasPattern, SKILLS, RELATED } from "./skills.js";

export const RESUME_LIMIT = 15000;
export const JOB_LIMIT = 6000;
export const MAX_CHECK_SKILLS = 25;

const SECTION_PATTERNS = [
  ["skills", /^(technical\s+)?(skills|technologies|tech stack|tools|core competencies|competencies|languages\s*(and|&)\s*tools)\b/i],
  ["experience", /^(work\s+|professional\s+)?(experience|employment|work history|internships?)\b/i],
  ["projects", /^(personal\s+|selected\s+|academic\s+)?projects?\b/i],
  ["education", /^(education|academics?|qualifications)\b/i],
  ["achievements", /^(achievements|awards|honou?rs|accomplishments|certifications?|publications)\b/i],
  ["summary", /^(summary|profile|about( me)?|objective)\b/i],
];

/**
 * Split pasted résumé text into numbered lines, each with the section it sits in.
 *
 * :param text: The résumé as plain text (copied from a PDF or a document).
 * :return: {lines: [{n, text, section}], name, chars}.
 */
export function parseResume(text) {
  const clean = String(text || "").replace(/\r/g, "").slice(0, RESUME_LIMIT);
  const rawLines = clean
    .split(/\n|(?:\s[•▪●◦·]\s)/)
    .flatMap((line) => (line.length > 400 ? line.split(/(?<=[.;])\s+/) : [line]))
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .reduce(joinWrapped, [])
    .map((line) => line.replace(/^[\s•▪●◦·\-*–]+/, "").trim())
    .filter(Boolean);
  let section = "top";
  const lines = [];
  for (const line of rawLines) {
    const heading = line.length <= 40 && SECTION_PATTERNS.find(([, pattern]) => pattern.test(line.replace(/[:|]+$/, "")));
    if (heading) {
      section = heading[0];
      lines.push({ n: lines.length + 1, text: line, section, heading: true });
      continue;
    }
    // "Skills: Python, React" on one line counts as a skills list too.
    const inlineSkills = /^(technical\s+)?(skills|technologies|tech stack|tools|languages)\s*[:\-–]/i.test(line);
    lines.push({ n: lines.length + 1, text: line, section: inlineSkills ? "skills" : section });
  }
  const name = lines.find((l) => !l.heading && l.text.length <= 40 && !/[@\d]/.test(l.text))?.text || "";
  return { lines, name, chars: clean.length };
}

/**
 * PDFs wrap long bullets onto several lines. Join a line onto the one before when it
 * clearly continues it: it starts in lower case (or with a closing bracket or comma),
 * and the line before did not end a sentence or a heading.
 */
function joinWrapped(out, line) {
  const prev = out[out.length - 1];
  const continues = prev
    && /^[a-z(),;&]/.test(line)
    && !/[.:!?]$/.test(prev)
    && prev.length > 40
    && !/^[•▪●◦·\-*–]/.test(line);
  if (continues) {
    out[out.length - 1] = `${prev} ${line}`;
  } else {
    out.push(line);
  }
  return out;
}

/**
 * Check a résumé against a job post or a list of skills.
 *
 * :param resumeText: The résumé as plain text.
 * :param request: {jobText?, skills?, role?}.
 * :return: {ok: true, ...} or {ok: false, reason}.
 */
export function checkResume(resumeText, request = {}) {
  const resume = parseResume(resumeText);
  if (resume.lines.length < 3) {
    return { ok: false, reason: "Paste the résumé text first (copy it from the PDF or document)." };
  }
  const jobText = String(request.jobText || "").slice(0, JOB_LIMIT);
  const phrases = Array.isArray(request.skills) ? request.skills.map((s) => String(s).trim().slice(0, 60)).filter(Boolean) : [];
  if (!jobText.trim() && !phrases.length) {
    return { ok: false, reason: "Paste the job post, or list the skills to check." };
  }
  const requested = [];
  const seen = new Set();
  const add = (entry) => {
    const key = entry.id || `raw:${entry.phrase.toLowerCase()}`;
    if (!seen.has(key) && requested.length < MAX_CHECK_SKILLS) {
      seen.add(key);
      requested.push(entry);
    }
  };
  for (const phrase of phrases) {
    const id = canonicalSkill(phrase);
    add(id ? { id, phrase } : { id: null, phrase });
  }
  for (const id of skillsInText(jobText)) add({ id, phrase: skillLabel(id) });
  if (!requested.length) {
    return { ok: false, reason: "No skills were recognised in that job post. List the skills to check instead, such as Python, SQL or React." };
  }

  const shown = [];
  const listed = [];
  const missing = [];
  const linesFor = (patterns) => resume.lines.filter((line) => !line.heading && patterns.some((p) => p.test(` ${line.text.toLowerCase()} `)));
  for (const entry of requested) {
    const hits = linesFor(entry.id ? patternsFor(entry.id) : [aliasPattern(entry.phrase)]);
    const work = hits.filter((line) => line.section !== "skills");
    const item = {
      skill: entry.id || entry.phrase,
      label: entry.id ? skillLabel(entry.id) : entry.phrase,
      group: entry.id ? skillGroup(entry.id) : "Other",
    };
    if (work.length) {
      shown.push({ ...item, lines: work.slice(0, 3).map(({ n, text, section }) => ({ n, text: text.slice(0, 220), section })), count: work.length });
    } else if (hits.length) {
      listed.push({ ...item, lines: hits.slice(0, 1).map(({ n, text }) => ({ n, text: text.slice(0, 220) })) });
    } else {
      const relatedIds = entry.id ? RELATED[entry.id] || [] : [];
      const related = [];
      for (const id of relatedIds) {
        const lines = linesFor(patternsFor(id)).filter((line) => line.section !== "skills");
        if (lines.length) related.push({ skill: id, label: skillLabel(id), line: { n: lines[0].n, text: lines[0].text.slice(0, 220) } });
      }
      missing.push(related.length ? { ...item, related: related.slice(0, 3) } : item);
    }
  }
  const total = requested.length;
  return {
    ok: true,
    role: String(request.role || "").slice(0, 120),
    coverage: {
      shown: shown.length,
      listed: listed.length,
      missing: missing.length,
      requested: total,
      percent: Math.round((100 * (shown.length + listed.length)) / total),
      text: `${shown.length + listed.length} of ${total} skills appear in the résumé (${shown.length} shown in work or projects, ${listed.length} only listed)`,
    },
    shown,
    listed,
    missing,
    tips: tipsFor(listed, missing),
    note: "Found by matching skill names, not by AI. 'Missing' means the résumé does not mention it, not that the person cannot do it. Wording the résumé doesn't use can be missed.",
  };
}

function patternsFor(id) {
  const skill = SKILLS.find((s) => s.id === id);
  return [...(skill.label.length > 2 ? [skill.label] : []), ...skill.aliases].map(aliasPattern);
}

function tipsFor(listed, missing) {
  const tips = [];
  if (listed.length) {
    tips.push(`Only in a skills list: ${listed.map((s) => s.label).join(", ")}. If you have used these, add a line under a job or project saying where and what for.`);
  }
  const near = missing.filter((m) => m.related);
  if (near.length) {
    tips.push(`Related work found for ${near.map((m) => m.label).join(", ")}: say so in your own words, for example "${near[0].label}" next to the ${near[0].related[0].label} line.`);
  }
  const absent = missing.filter((m) => !m.related);
  if (absent.length) {
    tips.push(`Not mentioned: ${absent.map((s) => s.label).join(", ")}. Add them only if you have really used them, ideally with a project that shows it.`);
  }
  if (!listed.length && !missing.length) {
    tips.push("Every skill the post asks for is shown in your work or projects. Put the strongest matches near the top.");
  }
  return tips;
}

/**
 * Remove phone numbers and email addresses from résumé text, for sharing.
 *
 * :param text: The résumé text.
 * :return: {text, removed} where removed counts what was taken out.
 */
export function stripContacts(text) {
  let removed = 0;
  const out = String(text || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, () => { removed += 1; return "[email removed]"; })
    .replace(/(?<![\d-])\+?\d[\d\s().-]{7,}\d(?![\d-])/g, (match) => {
      const digits = match.replace(/\D/g, "");
      if (digits.length < 9 || /^(19|20)\d{2}\D*(19|20)\d{2}$/.test(match.trim())) return match;
      removed += 1;
      return "[phone removed]";
    });
  return { text: out, removed };
}

/**
 * Mark up the résumé for display: each line split into plain and highlighted pieces,
 * with margin notes naming the skills the line proves. Highlights come from the same
 * patterns as the check, so the picture and the numbers always agree.
 *
 * :param resumeText: The résumé as plain text.
 * :param result: A successful checkResume result for the same text.
 * :return: [{n, section, heading, pieces: [{text, mark?, label?}], notes: [{label, kind}]}].
 */
export function markupResume(resumeText, result) {
  const resume = parseResume(resumeText);
  const kinds = [
    ...result.shown.map((s) => ({ ...s, kind: "shown" })),
    ...result.listed.map((s) => ({ ...s, kind: "listed" })),
  ].map((s) => ({
    ...s,
    patterns: SKILLS.some((k) => k.id === s.skill) ? patternsFor(s.skill) : [aliasPattern(s.label)],
  }));
  return resume.lines.map((line) => {
    if (line.heading) return { n: line.n, section: line.section, heading: true, pieces: [{ text: line.text }], notes: [] };
    const lower = line.text.toLowerCase();
    const ranges = [];
    const notes = [];
    for (const skill of kinds) {
      if (line.section === "skills" && skill.kind === "shown") continue;
      let hit = false;
      for (const pattern of skill.patterns) {
        const global = new RegExp(pattern.source, "gi");
        for (let m = global.exec(lower); m; m = global.exec(lower)) {
          const start = m.index + m[1].length;
          const end = m.index + m[0].length;
          if (end > start && !ranges.some((r) => start < r.end && end > r.start)) {
            ranges.push({ start, end, kind: skill.kind, label: skill.label });
            hit = true;
          }
          if (global.lastIndex === m.index) global.lastIndex += 1;
        }
      }
      // A skills-list line only counts as "listed"; a work line counts as "shown".
      if (hit && line.section !== "skills") {
        notes.push({ label: skill.label, kind: line.section === "skills" ? "listed" : skill.kind });
      }
    }
    ranges.sort((a, b) => a.start - b.start);
    const pieces = [];
    let at = 0;
    for (const r of ranges) {
      if (r.start > at) pieces.push({ text: line.text.slice(at, r.start) });
      pieces.push({ text: line.text.slice(r.start, r.end), mark: line.section === "skills" ? "listed" : r.kind, label: r.label });
      at = r.end;
    }
    if (at < line.text.length) pieces.push({ text: line.text.slice(at) });
    return { n: line.n, section: line.section, heading: false, pieces, notes };
  });
}
