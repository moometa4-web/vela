/**
 * Sync Service — bridges local AppState ↔ Supabase cloud.
 *
 * Strategy: "last-write-wins" with per-entry granularity.
 *   • On save  → upsert profile + upsert daily entries that changed.
 *   • On load  → pull cloud profile, merge entries by latest updatedAt.
 *   • Friends  → always cloud-authoritative.
 *
 * All functions are idempotent and safe to call from any render cycle.
 */

import type { AppState, HealthEntry, PublicFriendCard, FriendProfile, FriendMoodId } from "@/types/health";
import { DEFAULT_SUBSCRIPTION, FRIEND_CARD_VERSION } from "@/lib/health/constants";
import {
  isSupabaseConfigured,
  restRequest,
  type DbProfile,
  type DbPublicCard,
  type DbDailyEntry,
} from "./supabaseClient";

// --------------- helpers ---------------

function nowIso(): string {
  return new Date().toISOString();
}

export function buildPublicCard(
  state: AppState,
  level: number,
  exp: number,
  mood: FriendMoodId,
): PublicFriendCard {
  return {
    version: FRIEND_CARD_VERSION,
    code: state.playerCode,
    name: state.profile.name?.trim() || "Vela",
    level: Math.max(1, Math.round(level)),
    exp: Math.max(0, Math.round(exp)),
    mood,
    profilePhoto: state.profile.profilePhoto ?? null,
    sharedAt: nowIso(),
  };
}

function mapCardRowToFriend(row: DbPublicCard): FriendProfile {
  return {
    code: row.player_code,
    name: row.display_name || "Friend",
    level: Math.max(1, row.level || 1),
    exp: Math.max(0, row.exp || 0),
    mood: (["happy", "sad", "angry", "sleepy"] as FriendMoodId[]).includes(
      row.mood as FriendMoodId,
    )
      ? (row.mood as FriendMoodId)
      : "happy",
    profilePhoto: (row.profile_photo as FriendProfile["profilePhoto"]) ?? null,
    sharedAt: row.updated_at || nowIso(),
  };
}

function buildCloudSafeState(state: AppState): AppState {
  return {
    ...state,
    subscription: {
      ...DEFAULT_SUBSCRIPTION,
    },
    profile: {
      ...state.profile,
      profilePhoto: null,
    },
    entries: Object.fromEntries(
      Object.entries(state.entries).map(([dateKey, entry]) => [
        dateKey,
        {
          ...entry,
          progressPhoto: null,
        },
      ]),
    ),
  };
}

function isLegacyFriendshipUserIdError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    (message.includes("user_id") || message.includes("friend_id")) &&
    (message.includes("null") || message.includes("not-null"))
  );
}

function isDuplicateFriendshipError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return message.includes("duplicate") || message.includes("unique") || message.includes("already exists");
}

function isMissingRpcError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return message.includes("function") || message.includes("schema cache") || message.includes("could not find");
}

// --------------- Cloud CRUD ---------------

export interface SyncResult {
  ok: boolean;
  error?: string;
  mergedEntries?: Record<string, HealthEntry>;
  cloudFriends?: FriendProfile[];
}

/**
 * Push the full profile + changed entries to Supabase.
 */
export async function pushStateToCloud(
  accessToken: string,
  userId: string,
  state: AppState,
  publicCard: PublicFriendCard,
): Promise<SyncResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Supabase not configured." };

  try {
    // 1. Upsert profile
    await restRequest<DbProfile[]>(
      accessToken,
      "/vela_profiles?on_conflict=id",
      {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          id: userId,
          email: state.user.email || "",
          display_name: state.profile.name?.trim() || "Vela",
          username: state.user.username,
          player_code: state.playerCode,
          app_state: buildCloudSafeState(state),
          public_card: publicCard,
          updated_at: nowIso(),
        }),
      },
    );

    // 2. Upsert public card
    await restRequest<DbPublicCard[]>(
      accessToken,
      "/vela_public_cards?on_conflict=owner_id",
      {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          owner_id: userId,
          player_code: publicCard.code,
          display_name: publicCard.name,
          level: publicCard.level,
          exp: publicCard.exp,
          mood: publicCard.mood,
          profile_photo: publicCard.profilePhoto ?? null,
          updated_at: publicCard.sharedAt,
        }),
      },
    );

    // 3. Upsert daily entries (batch)
    const entryRows = Object.entries(state.entries).map(
      ([dateKey, entry]) => ({
        user_id: userId,
        date_key: dateKey,
        entry,
        source: "sync",
        updated_at: nowIso(),
      }),
    );

    if (entryRows.length > 0) {
      // Batch in groups of 50 to avoid payload limits
      for (let i = 0; i < entryRows.length; i += 50) {
        const batch = entryRows.slice(i, i + 50);
        await restRequest<DbDailyEntry[]>(
          accessToken,
          "/vela_daily_entries?on_conflict=user_id,date_key",
          {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
            body: JSON.stringify(batch),
          },
        );
      }
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Push failed." };
  }
}

/**
 * Pull cloud profile and merge entries with local state.
 */
export async function pullStateFromCloud(
  accessToken: string,
  userId: string,
): Promise<{
  ok: boolean;
  error?: string;
  cloudState?: AppState;
}> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Supabase not configured." };

  try {
    const rows = await restRequest<DbProfile[]>(
      accessToken,
      `/vela_profiles?id=eq.${encodeURIComponent(userId)}&select=*`,
    );
    const profile = rows[0];
    if (!profile || !profile.app_state) {
      return { ok: true }; // no cloud data yet
    }

    return {
      ok: true,
      cloudState: profile.app_state as unknown as AppState,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Pull failed." };
  }
}

/**
 * Fetch friends list from cloud.
 */
export async function fetchCloudFriends(
  accessToken: string,
  userId: string,
): Promise<FriendProfile[]> {
  if (!isSupabaseConfigured()) return [];

  try {
    // Get friendship rows
    interface FriendshipRow {
      requester_id: string;
      addressee_id: string;
      status: string;
    }
    const friendships = await restRequest<FriendshipRow[]>(
      accessToken,
      `/vela_friendships?or=(requester_id.eq.${encodeURIComponent(userId)},addressee_id.eq.${encodeURIComponent(userId)})&status=eq.accepted&select=requester_id,addressee_id,status`,
    );

    const friendIds = Array.from(
      new Set(
        friendships
          .map((f) =>
            f.requester_id === userId ? f.addressee_id : f.requester_id,
          )
          .filter((id) => id && id !== userId),
      ),
    );

    if (friendIds.length === 0) return [];

    const encodedIds = friendIds.map((id) => encodeURIComponent(id)).join(",");
    let cards: DbPublicCard[];
    try {
      cards = await restRequest<DbPublicCard[]>(
        accessToken,
        "/rpc/vela_public_cards_by_owner_ids",
        {
          method: "POST",
          body: JSON.stringify({ owner_ids: friendIds }),
        },
      );
    } catch (error) {
      if (!isMissingRpcError(error)) throw error;
      cards = await restRequest<DbPublicCard[]>(
        accessToken,
        `/vela_public_cards?owner_id=in.(${encodedIds})&select=*`,
      );
    }

    return cards.map(mapCardRowToFriend);
  } catch {
    return [];
  }
}

/**
 * Look up a friend by their 6-character player code.
 */
export async function findFriendByCode(
  accessToken: string,
  code: string,
): Promise<{ ownerId: string; card: PublicFriendCard } | null> {
  const normalized = code.toUpperCase().trim();
  if (!/^[A-Z0-9]{6}$/.test(normalized)) return null;

  try {
    let rows: DbPublicCard[];
    try {
      rows = await restRequest<DbPublicCard[]>(
        accessToken,
        "/rpc/vela_find_public_card_by_code",
        {
          method: "POST",
          body: JSON.stringify({ lookup_code: normalized }),
        },
      );
    } catch (error) {
      if (!isMissingRpcError(error)) throw error;
      rows = await restRequest<DbPublicCard[]>(
        accessToken,
        `/vela_public_cards?player_code=eq.${encodeURIComponent(normalized)}&select=*&limit=1`,
      );
    }
    const row = rows[0];
    if (!row) return null;

    return {
      ownerId: row.owner_id,
      card: {
        version: FRIEND_CARD_VERSION,
        code: row.player_code,
        name: row.display_name || "Friend",
        level: Math.max(1, row.level || 1),
        exp: Math.max(0, row.exp || 0),
        mood: (["happy", "sad", "angry", "sleepy"] as FriendMoodId[]).includes(
          row.mood as FriendMoodId,
        )
          ? (row.mood as FriendMoodId)
          : "happy",
        profilePhoto: (row.profile_photo as PublicFriendCard["profilePhoto"]) ?? null,
        sharedAt: row.updated_at || nowIso(),
      },
    };
  } catch {
    return null;
  }
}

/**
 * Add a cloud friendship.
 */
export async function addCloudFriend(
  accessToken: string,
  userId: string,
  friendOwnerId: string,
): Promise<void> {
  if (friendOwnerId === userId) throw new Error("Cannot add yourself.");

  const body = {
    requester_id: userId,
    addressee_id: friendOwnerId,
    status: "accepted",
  };
  const insertFriendship = (payload: Record<string, string>) =>
    restRequest(
      accessToken,
      "/vela_friendships?on_conflict=requester_id,addressee_id",
      {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(payload),
      },
    );

  try {
    await insertFriendship(body);
  } catch (error) {
    if (isDuplicateFriendshipError(error)) return;
    if (isLegacyFriendshipUserIdError(error)) {
      await insertFriendship({ ...body, user_id: userId, friend_id: friendOwnerId });
      return;
    }
    throw error;
  }
}
