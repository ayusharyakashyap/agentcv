// Unit tests for the deterministic core. Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  matchRole, checkAvailability, publicProfile, validateCv, isIsoDate, HONESTY_NOTE,
} from "../src/shared/matcher.js";
import { skillsInText, canonicalSkill } from "../src/shared/skills.js";

const load = (id) => JSON.parse(readFileSync(new URL(`../candidates/${id}/cv.json`, import.meta.url)));
const ayush = load("ayush");

test("every published cv.json passes its checks", () => {
  for (const id of ["ayush", "meera", "daniel"]) {
    assert.deepEqual(validateCv(load(id)), [], id);
  }
});

test("synonyms map to one skill", () => {
  assert.equal(canonicalSkill("Model Context Protocol"), "mcp");
  assert.equal(canonicalSkill("MCP"), "mcp");
  assert.equal(canonicalSkill("function calling"), "tool_calling");
  assert.equal(canonicalSkill("k8s"), "kubernetes");
  assert.equal(canonicalSkill("experience with FastAPI services"), "fastapi");
});

test("ambiguous words do not become skills", () => {
  assert.deepEqual(skillsInText("Go to market with the rest of the team; each node matters."), []);
  assert.ok(skillsInText("We write Golang and C++ services").includes("go"));
  assert.ok(skillsInText("We write Golang and C++ services").includes("cpp"));
  assert.ok(!skillsInText("JavaScript only").includes("java"));
});

test("a match returns evidence with links, and gaps as not found", () => {
  const r = matchRole(ayush, { role: "AI Engineer", skills: ["MCP", "Kubernetes", "LangGraph"] });
  assert.equal(r.ok, true);
  assert.equal(r.coverage.text, "1 of 3 requested skills have evidence");
  const mcp = r.matched.find((m) => m.skill === "mcp");
  assert.ok(mcp.evidence.some((e) => e.link === "https://github.com/ayusharyakashyap/GraphSentinel"));
  assert.deepEqual(r.notFound.map((n) => n.skill), ["kubernetes", "LangGraph"]);
  assert.equal(r.notFound.find((n) => n.skill === "LangGraph").inTaxonomy, false);
  assert.equal(r.honesty, HONESTY_NOTE);
});

test("the matcher never invents a skill the résumé lacks", () => {
  const all = matchRole(ayush, { skills: ["Rust", "Kubernetes", "Go", "Java"] });
  assert.equal(all.coverage.matched, 0);
  assert.equal(all.matched.length, 0);
});

test("a request with nothing to check is refused, not guessed", () => {
  assert.equal(matchRole(ayush, {}).ok, false);
  assert.equal(matchRole(ayush, { jobText: "We are a friendly team." }).ok, false);
});

test("availability compares dates exactly", () => {
  const today = "2026-11-26";
  assert.equal(checkAvailability(ayush, { kind: "internship", start: "2027-01-15", end: "2027-06-30" }, today).fits, true);
  assert.equal(checkAvailability(ayush, { kind: "internship", start: "2027-01-14" }, today).fits, false);
  assert.equal(checkAvailability(ayush, { kind: "internship", start: "2027-02-01", end: "2027-07-31" }, today).fits, false);
  assert.equal(checkAvailability(ayush, { kind: "full-time", start: "2027-08-01" }, today).fits, true);
  assert.equal(checkAvailability(ayush, { start: "2027-02-30" }, today).ok, false);
  assert.equal(isIsoDate("2027-02-29"), false);
});

test("the public profile never contains the contact email", () => {
  const text = JSON.stringify(publicProfile(ayush));
  assert.ok(!text.includes(ayush.contactEmail));
  assert.ok(!text.includes("contactEmail"));
});

test("samples are labelled as fictional in every answer", () => {
  const meera = load("meera");
  assert.equal(matchRole(meera, { skills: ["React"] }).sample, true);
  assert.match(publicProfile(meera).sampleNote, /fictional/);
});

test("validateCv catches a phone number and unknown skills", () => {
  const bad = structuredClone(ayush);
  bad.summary += " Call +91 98765 43210.";
  bad.projects[0].skills.push("telepathy");
  const problems = validateCv(bad).join(" ");
  assert.match(problems, /phone/);
  assert.match(problems, /telepathy/);
});
