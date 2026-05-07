/**
 * Cloud module barrel export.
 *
 * Consolidates all Supabase / cloud-related utilities so the rest of the
 * codebase can simply:
 *
 *   import { isSupabaseConfigured, pushStateToCloud, … } from "@/lib/health/cloud";
 */

export {
  isSupabaseConfigured,
  getSupabaseConfig,
  authRequest,
  restRequest,
  type SupabaseConfig,
  type DbProfile,
  type DbPublicCard,
  type DbDailyEntry,
  type DbFriendship,
  type DbSubscription,
} from "./supabaseClient";

export {
  buildPublicCard,
  pushStateToCloud,
  pullStateFromCloud,
  fetchCloudFriends,
  findFriendByCode,
  addCloudFriend,
  type SyncResult,
} from "./syncService";
