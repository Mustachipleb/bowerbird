import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import {
  ErrorCodes,
  profileSchema,
  type FieldIssue,
  type Profile,
  type ProfileUpdate,
} from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { profiles, type Profile as ProfileRow } from "../db/schema.js";

/** Wire shape: DB timestamps → ISO strings; structured fields default to empty. */
export function toWireProfile(row: ProfileRow): Profile {
  return profileSchema.parse({
    userId: row.userId,
    gender: row.gender,
    genderNote: row.genderNote,
    pronouns: row.pronouns,
    attraction: row.attraction ?? [],
    languages: row.languages ?? [],
    intent: row.intent,
    relationshipStyle: row.relationshipStyle,
    birthYear: row.birthYear,
    city: row.city,
    bio: row.bio,
    ageRangeMin: row.ageRangeMin,
    ageRangeMax: row.ageRangeMax,
    dealbreakers: row.dealbreakers ?? {},
    questionnaire: row.questionnaire ?? {},
    updatedAt: row.updatedAt.toISOString(),
  });
}

/**
 * The bower (spec §4.1/§4.2). One optional row per user, created empty on
 * first read — an empty profile is valid and nothing here can feed a
 * completeness score. Updates are section-wise: `undefined` fields are left
 * untouched, `null` fields are cleared.
 */
@Injectable()
export class ProfilesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async getOrCreate(userId: string): Promise<Profile> {
    const [existing] = await this.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1);
    if (existing !== undefined) return toWireProfile(existing);

    const [created] = await this.db
      .insert(profiles)
      .values({ userId })
      .onConflictDoNothing()
      .returning();
    if (created !== undefined) return toWireProfile(created);

    // Lost an insert race — read the winner's row.
    const [row] = await this.db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
    if (row === undefined) {
      throw new Error(`profile row vanished for user ${userId}`);
    }
    return toWireProfile(row);
  }

  async update(userId: string, patch: ProfileUpdate): Promise<Profile> {
    // The age-range order rule in profileUpdateSchema only sees both bounds
    // when a single PUT carries them; a partial PUT can still invert the
    // stored pair (store max 30, then PUT min 40 — audit F6). Validate the
    // merged state against the stored row and answer the same field-scoped
    // validation envelope the schema produces for same-request inversions.
    const [existing] = await this.db
      .select({ ageRangeMin: profiles.ageRangeMin, ageRangeMax: profiles.ageRangeMax })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1);
    const storedMin = existing?.ageRangeMin ?? null;
    const storedMax = existing?.ageRangeMax ?? null;
    const mergedMin = patch.ageRangeMin !== undefined ? patch.ageRangeMin : storedMin;
    const mergedMax = patch.ageRangeMax !== undefined ? patch.ageRangeMax : storedMax;
    if (mergedMin !== null && mergedMax !== null && mergedMin > mergedMax) {
      const issue: FieldIssue = {
        code: "custom",
        message: "ageRangeMin must not exceed ageRangeMax",
        params: { rule: "ageRangeOrder" },
      };
      throw new BadRequestException({
        code: ErrorCodes.VALIDATION_FAILED,
        message: "Validation failed",
        fields: { ageRangeMin: [issue] },
      });
    }

    // Section-wise merge: only fields present in the request are written.
    const entries = Object.entries(patch).filter(([, value]) => value !== undefined);
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const [field, value] of entries) {
      // "Clearing" a structured field means empty, not NULL: the attraction
      // and languages columns are NOT NULL (a profile always has an
      // attraction *set* / a language list, possibly empty — spec §4.1;
      // for languages `[]` means undeclared — matching falls back to the
      // account locale, product decision 2026-12-26). dealbreakers/
      // questionnaire are never nullable in the contract, so only these
      // two need this.
      const normalized =
        (field === "attraction" || field === "languages") && value === null ? [] : value;
      set[field] = normalized;
    }

    await this.db.insert(profiles).values({ userId }).onConflictDoNothing();
    const [row] = await this.db
      .update(profiles)
      .set(set)
      .where(eq(profiles.userId, userId))
      .returning();
    if (row === undefined) {
      // The upsert above guarantees the row exists; this cannot happen.
      throw new Error(`profile update matched no row for user ${userId}`);
    }
    return toWireProfile(row);
  }
}
