import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesCard } from "../apps/platform/src/lib/wallet/names.ts";

const card = (type: string, fields: Record<string, string>) => ({
  type,
  fields: Object.entries(fields).map(([label, value]) => ({ label, value })),
});
const PDF = {
  type: "Class 12 marksheet",
  name: "HOLDER ONE DEMO",
  claims: { passingYear: 2025, studentName: "HOLDER ONE DEMO" },
};
const FIELDS = { Name: "Demo Holder One", Year: "2025", Board: "A misread board" };

test("a PDF belongs to a card with the same type, name and year", () => {
  assert.ok(matchesCard(card("Class 12 marksheet", FIELDS), PDF));
  // The class or the year was not readable in the picture.
  assert.ok(matchesCard(card("Marksheet", FIELDS), PDF));
  assert.ok(matchesCard(card("Class 12 marksheet", { ...FIELDS, Year: "" }), PDF));
  assert.ok(
    matchesCard(card("Degree certificate", FIELDS), {
      type: "Degree certificate",
      name: "Demo Holder One",
      claims: { graduationYear: 2025 },
    }),
  );
});

test("another type, name or year, or no name, is no match", () => {
  for (const other of [
    card("Class 10 marksheet", FIELDS),
    card("Degree certificate", FIELDS),
    card("Other document", FIELDS),
    card("Class 12 marksheet", { ...FIELDS, Name: "Demo Holder Two" }),
    card("Class 12 marksheet", { ...FIELDS, Name: "" }),
    card("Class 12 marksheet", { ...FIELDS, Year: "2024" }),
    card("Class 12 marksheet", { Year: "2025" }),
  ])
    assert.equal(matchesCard(other, PDF), false);
  assert.equal(matchesCard(card("Class 12 marksheet", FIELDS), { ...PDF, name: null }), false);
  // A document that gives no year can't confirm the one on the card.
  assert.equal(matchesCard(card("Class 12 marksheet", FIELDS), { ...PDF, claims: {} }), false);
});

test("a licence is compared by its last day", () => {
  const licence = { type: "Driving licence", name: "Demo Holder One", claims: { validUntil: "2041-08-14" } };
  const of = (until: string) => card("Driving licence", { Name: "Demo Holder One", "Valid until": until });
  assert.ok(matchesCard(of("2041-08-14"), licence));
  assert.equal(matchesCard(of("2041-08-15"), licence), false);
});
