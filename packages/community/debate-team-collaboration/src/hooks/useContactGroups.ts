/**
 * @fileoverview The signed-in user's contact groups and the actions over
 * them. Unlike `useContacts` there is no poll: groups only change when this
 * user edits them, so every mounted copy refetches on a shared
 * `CONTACT_GROUPS_CHANGED_EVENT` instead (the share dialog's chips follow an
 * edit made in the manage-contacts modal).
 *
 * Only the newest load may write state, and none may once `enabled` turns
 * off: a refetch fired by the change event can overtake the mount load, and a
 * load still in flight when the user signs out must not put their groups back
 * on screen.
 *
 * @module hooks/useContactGroups
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createContactGroup,
  deleteContactGroup,
  fetchContactGroups,
  updateContactGroup,
  type ContactGroup,
} from "../state/contactGroups";

/** Fired on `window` after any group write so every `useContactGroups` copy refetches. */
export const CONTACT_GROUPS_CHANGED_EVENT = "debate:contact-groups-changed";

export interface UseContactGroupsResult {
  groups: ContactGroup[];
  loading: boolean;
  loaded: boolean;
  /** No load has succeeded yet and the last one failed: an empty list means "unknown", not "none". */
  failed: boolean;
  refresh: () => Promise<void>;
  create: (input: { name: string; memberIds?: string[] }) => Promise<ContactGroup | null>;
  update: (input: { id: number; name?: string; memberIds?: string[] }) => Promise<ContactGroup | null>;
  remove: (id: number) => Promise<void>;
}

export function useContactGroups(enabled: boolean): UseContactGroupsResult {
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [hasGroups, setHasGroups] = useState(false);

  // Bumped by every load and by sign-out; a load writes only while it is still the latest.
  const requestRef = useRef(0);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const refresh = useCallback(async () => {
    if (!enabledRef.current) return;
    const request = ++requestRef.current;
    setLoading(true);
    // Never throws: a failure resolves `null` and keeps the groups already shown.
    const next = await fetchContactGroups();
    if (request !== requestRef.current || !enabledRef.current) return;
    setLoading(false);
    setLoaded(true);
    if (!next) return;
    setGroups(next);
    setHasGroups(true);
  }, []);

  useEffect(() => {
    if (!enabled) {
      requestRef.current += 1;
      setGroups([]);
      setLoading(false);
      setLoaded(false);
      setHasGroups(false);
      return;
    }
    void refresh();
    const onChanged = () => void refresh();
    window.addEventListener(CONTACT_GROUPS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(CONTACT_GROUPS_CHANGED_EVENT, onChanged);
  }, [enabled, refresh]);

  const after = useCallback(async <T,>(work: Promise<T>): Promise<T> => {
    const result = await work;
    window.dispatchEvent(new Event(CONTACT_GROUPS_CHANGED_EVENT));
    return result;
  }, []);

  return {
    groups,
    loading,
    loaded,
    failed: loaded && !hasGroups,
    refresh,
    create: useCallback((input) => after(createContactGroup(input)), [after]),
    update: useCallback((input) => after(updateContactGroup(input)), [after]),
    remove: useCallback((id) => after(deleteContactGroup(id)), [after]),
  };
}
