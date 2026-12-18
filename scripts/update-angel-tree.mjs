#!/usr/bin/env node

// Pulls adoptable cats and cats in foster from Shelterluv and writes the
// ornaments for the Wishlist Angel Tree page to _data/angel_tree.json.
//
//   SHELTERLUV_API_KEY=key_xxx node scripts/update-angel-tree.mjs
//
// Writes every eligible cat (adoptable, plus cats in foster that aren't up for
// adoption yet) that has a published profile photo. The page picks a random
// set of them on each visit.
// Optional: ANGEL_TREE_COUNT  most cats to write (default 200)

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const SHELTERLUV_API_BASE_URL = "https://www.shelterluv.com/api/v1";
const PAGE_SIZE = 100;
const OUTPUT_FILE = resolve("_data/angel_tree.json");
const COUNT = Number.parseInt(process.env.ANGEL_TREE_COUNT || "200", 10);

async function fetchShelterluvJson(path, query = {}) {
  const apiKey = process.env.SHELTERLUV_API_KEY;
  if (!apiKey) {
    throw new Error("SHELTERLUV_API_KEY is required to update the angel tree");
  }

  const url = new URL(`${SHELTERLUV_API_BASE_URL}/${path}`);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, String(value));
  }

  const response = await fetch(url, { headers: { "X-API-Key": apiKey } });
  if (!response.ok) {
    throw new Error(`Shelterluv ${path} request failed: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function listAnimals(statusType) {
  const animals = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const response = await fetchShelterluvJson("animals", {
      status_type: statusType,
      limit: PAGE_SIZE,
      offset,
    });
    animals.push(...(response.animals || []));
    if (!response.has_more || animals.length >= (response.total_count ?? Infinity)) {
      break;
    }
  }
  return animals;
}

// Only the cat's published profile photo (CoverPhoto). Cats with no profile
// photo, or Shelterluv's placeholder, are left off the tree.
function pickPhoto(animal) {
  const url = animal.CoverPhoto;
  return typeof url === "string" && url.startsWith("http") && !/default/i.test(url) ? url : undefined;
}

// Cats still in Pre-Intake aren't ready for the tree. Shelterluv can show this
// in the status or in the location, so check both.
function isPreIntake(animal) {
  const fields = [animal.Status, animal.CurrentLocation && JSON.stringify(animal.CurrentLocation)];
  return fields.some((value) => /pre[\s-]?intake/i.test(String(value || "")));
}

// Cats living in a foster home. Shelterluv flags this with InFoster and
// usually also in the status ("In Foster") or the location.
function isInFoster(animal) {
  if (animal.InFoster === true || animal.InFoster === "true") return true;
  const fields = [animal.Status, animal.CurrentLocation && JSON.stringify(animal.CurrentLocation)];
  return fields.some((value) => /foster/i.test(String(value || "")));
}

// Cats on hold (for an adopter, medical, etc.) stay off the tree. Shelterluv
// shows this in the status ("... - On Hold") and sometimes as an attribute.
function isOnHold(animal) {
  const attributes = Array.isArray(animal.Attributes)
    ? animal.Attributes.map((a) => (a && (a.AttributeName || a.Name)) || a)
    : [];
  return [animal.Status, animal.HoldReason, ...attributes].some((value) => /\bon[\s-]?hold\b|\bhold\b/i.test(String(value || "")));
}

function intakeTime(animal) {
  const t = Number(animal.LastIntakeUnixTime);
  return Number.isFinite(t) && t > 0 ? t : null;
}

function toOrnament(animal, adoptable) {
  const ageMonths = Number(animal.Age);
  return {
    id: String(animal["Internal-ID"] || animal.ID || ""),
    // Drop anything in parentheses, like the collar color in "Scooby (blue)".
    name: String(animal.Name || "").replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim(),
    photo: pickPhoto(animal),
    age_months: Number.isFinite(ageMonths) ? ageMonths : null,
    intake: intakeTime(animal),
    sex: animal.Sex || null,
    adoptable,
  };
}

function isCat(animal) {
  return !animal.Type || /cat/i.test(animal.Type);
}

function byIntake(a, b) {
  return (a.intake ?? Infinity) - (b.intake ?? Infinity);
}

async function main() {
  const publishable = (await listAnimals("publishable")).filter(isCat);

  // Everyone in our care, to find foster cats who aren't listed for adoption yet.
  // If this call fails the tree still updates with adoptable cats only.
  let inCustody = [];
  try {
    inCustody = (await listAnimals("in custody")).filter(isCat);
  } catch (error) {
    console.warn(`Couldn't load cats in foster, using adoptable cats only: ${error.message || error}`);
  }

  const skipped = [...publishable, ...inCustody].filter(isPreIntake);
  if (skipped.length) {
    const names = [...new Set(skipped.map((a) => a.Name))];
    console.log(`Skipping ${names.length} Pre-Intake cats: ${names.join(", ")}`);
  }

  const seen = new Set();
  const keep = (cat) => {
    if (!cat.name || !cat.photo || seen.has(cat.id)) return false;
    seen.add(cat.id);
    return true;
  };
  const onHold = [...publishable, ...inCustody].filter(isOnHold);
  if (onHold.length) {
    const names = [...new Set(onHold.map((a) => a.Name))];
    console.log(`Skipping ${names.length} cats on hold: ${names.join(", ")}`);
  }

  const adoptable = publishable
    .filter((animal) => !isPreIntake(animal) && !isOnHold(animal))
    .map((animal) => toOrnament(animal, true))
    .filter(keep)
    .sort(byIntake);
  const fostered = inCustody
    .filter((animal) => isInFoster(animal) && !isPreIntake(animal) && !isOnHold(animal))
    .map((animal) => toOrnament(animal, false))
    .filter(keep)
    .sort(byIntake);

  const ornaments = [...adoptable, ...fostered].slice(0, COUNT);

  const cats = [...adoptable, ...fostered];
  if (cats.length && cats.every((cat) => cat.intake === null)) {
    console.warn("Warning: no intake dates came back from Shelterluv, so cats are in Shelterluv's order.");
  }

  const output = {
    generatedAt: new Date().toISOString(),
    kittens: ornaments,
  };

  await mkdir(dirname(OUTPUT_FILE), { recursive: true });
  await writeFile(OUTPUT_FILE, `${JSON.stringify(output, null, 2)}\n`);
  console.log(
    `Wrote ${ornaments.length} ornaments to ${OUTPUT_FILE} (${adoptable.length} adoptable, ${fostered.length} in foster, with photos)`,
  );
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
