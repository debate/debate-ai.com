/**
 * @fileoverview Channels the user follows from the video library.
 *
 * Followed channels sit beside playlists on My Playlists: pick one and the
 * feed lists that channel's videos. Identity is the YouTube **display name**
 * the library already stores on each video (tuple index 3) — there is no
 * stable channel id on every row — so follows key on a slug of that name.
 *
 * Storage mirrors the other video collections: `localStorage` plus
 * `saved_tool_records` account sync (`debateVideoFollowedChannels`).
 *
 * @module state/videoFollowedChannels
 */

import {
  mirrorToolRecordDelete,
  mirrorToolRecordSave,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";
import { requireSignIn } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt";
import { readLocalRecords, writeLocalRecords } from "./localRecordStore";

/** The `localStorage` key and sync collection for followed channels. */
export const VIDEO_FOLLOWED_CHANNELS_KEY = "debateVideoFollowedChannels";

/**
 * How many channels a user may follow. The sync route enforces the same
 * number (`maxRecords` on the catalog entry).
 */
export const MAX_FOLLOWED_CHANNELS = 50;

/** Longest channel display name kept on a follow record. */
export const MAX_CHANNEL_NAME_LENGTH = 120;

/** Message when the follow limit blocks another channel. */
export const CHANNEL_FOLLOW_LIMIT_MESSAGE = `You can follow up to ${MAX_FOLLOWED_CHANNELS} channels. Unfollow one to follow another.`;

/** A channel the user follows. */
export interface FollowedChannel {
  /**
   * Stable id within the collection — `ch_<slug>` of the display name — so the
   * playlist dropdown and `?playlist=` deep-link can select it like a playlist.
   */
  id: string;
  /** Channel display name as stored on videos (trimmed). */
  name: string;
  /** When it was followed, ISO-8601. */
  followedAt: string;
}

/** Outcome of a follow/unfollow that can be refused. */
export type ChannelFollowResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const EPOCH = new Date(0).toISOString();

/** Collapses whitespace and trims a channel display name. */
export function normalizeChannelName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * Builds the follow-record id from a channel display name.
 *
 * @param name - Channel title as shown on videos.
 */
export function channelFollowId(name: string): string {
  const slug = normalizeChannelName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `ch_${slug || "unknown"}`;
}

/**
 * Reads followed channels, dropping unusable records and de-duplicating by id
 * (last write wins). Over-cap records from a sync merge are kept so a follow
 * is never silently discarded — only *new* follows are blocked at the limit.
 *
 * @returns Followed channels, oldest first.
 */
export function listFollowedChannels(): FollowedChannel[] {
  return normalizeFollowedChannels(readLocalRecords(VIDEO_FOLLOWED_CHANNELS_KEY));
}

/** The pure half of {@link listFollowedChannels}, for tests. */
export function normalizeFollowedChannels(entries: readonly unknown[]): FollowedChannel[] {
  const byId = new Map<string, FollowedChannel>();
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const name =
      typeof record.name === "string" ? normalizeChannelName(record.name).slice(0, MAX_CHANNEL_NAME_LENGTH) : "";
    if (name === "") continue;
    const id =
      typeof record.id === "string" && record.id.startsWith("ch_")
        ? record.id.trim()
        : channelFollowId(name);
    const followedAt = typeof record.followedAt === "string" ? record.followedAt : EPOCH;
    byId.set(id, { id, name, followedAt });
  }
  return [...byId.values()].sort((a, b) => (a.followedAt < b.followedAt ? -1 : a.followedAt > b.followedAt ? 1 : 0));
}

/** Whether the user already follows this channel (by display name). */
export function isChannelFollowed(name: string): boolean {
  const id = channelFollowId(name);
  return listFollowedChannels().some((channel) => channel.id === id);
}

/** Whether another follow would exceed {@link MAX_FOLLOWED_CHANNELS}. */
export function isAtChannelFollowLimit(channels: readonly FollowedChannel[] = listFollowedChannels()): boolean {
  return channels.length >= MAX_FOLLOWED_CHANNELS;
}

const FOLLOW_PROMPT = {
  feature: "followed video channels",
  message:
    "Channels you follow are saved in this browser only. Sign in to keep them on your account and open the same list on every device.",
};

/**
 * Follows a channel by its display name.
 *
 * @param rawName - Channel title from a video card or watch page.
 * @param now - Injectable clock, for tests.
 */
export function followChannel(
  rawName: string,
  now: () => Date = () => new Date(),
): ChannelFollowResult<{ channel: FollowedChannel; channels: FollowedChannel[]; changed: boolean }> {
  const name = normalizeChannelName(rawName).slice(0, MAX_CHANNEL_NAME_LENGTH);
  if (name === "") return { ok: false, error: "That channel has no name." };

  const channels = listFollowedChannels();
  const id = channelFollowId(name);
  const existing = channels.find((channel) => channel.id === id);
  if (existing) {
    // Prefer the freshest spelling of the display name if casing/spacing differs.
    if (existing.name !== name) {
      const channel = { ...existing, name };
      const next = channels.map((entry) => (entry.id === id ? channel : entry));
      writeLocalRecords(VIDEO_FOLLOWED_CHANNELS_KEY, next);
      mirrorToolRecordSave(VIDEO_FOLLOWED_CHANNELS_KEY, channel);
      return { ok: true, channel, channels: next, changed: true };
    }
    return { ok: true, channel: existing, channels, changed: false };
  }
  if (isAtChannelFollowLimit(channels)) {
    return { ok: false, error: CHANNEL_FOLLOW_LIMIT_MESSAGE };
  }

  const channel: FollowedChannel = { id, name, followedAt: now().toISOString() };
  const next = [...channels, channel];
  writeLocalRecords(VIDEO_FOLLOWED_CHANNELS_KEY, next);
  mirrorToolRecordSave(VIDEO_FOLLOWED_CHANNELS_KEY, channel);
  requireSignIn(FOLLOW_PROMPT);
  return { ok: true, channel, channels: next, changed: true };
}

/**
 * Stops following a channel.
 *
 * @param idOrName - Follow record id (`ch_…`) or the channel display name.
 */
export function unfollowChannel(
  idOrName: string,
): ChannelFollowResult<{ channels: FollowedChannel[]; changed: boolean }> {
  const channels = listFollowedChannels();
  const trimmed = idOrName.trim();
  const id = trimmed.startsWith("ch_") ? trimmed : channelFollowId(trimmed);
  if (!channels.some((channel) => channel.id === id)) {
    return { ok: true, channels, changed: false };
  }
  const next = channels.filter((channel) => channel.id !== id);
  writeLocalRecords(VIDEO_FOLLOWED_CHANNELS_KEY, next);
  mirrorToolRecordDelete(VIDEO_FOLLOWED_CHANNELS_KEY, id);
  return { ok: true, channels: next, changed: true };
}

/**
 * Follows or unfollows a channel so it matches `follow`.
 *
 * @param rawName - Channel display name.
 * @param follow - Desired followed state afterwards.
 */
export function setChannelFollowed(
  rawName: string,
  follow: boolean,
  now: () => Date = () => new Date(),
): ChannelFollowResult<{ channels: FollowedChannel[]; changed: boolean }> {
  if (follow) {
    const result = followChannel(rawName, now);
    if (!result.ok) return result;
    return { ok: true, channels: result.channels, changed: result.changed };
  }
  return unfollowChannel(rawName);
}
