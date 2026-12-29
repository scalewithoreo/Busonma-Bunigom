import { RsvpSubmission, GiftPledge, WishlistItem, GiftReminder } from '../types';
import { AdminRoleConfig } from '../types/wedding';
import { supabase } from './supabase';
import { isTursoConfigured, getTursoClient } from './turso';
import { INITIAL_WISHLIST_ITEMS } from '../data/wishlistData';
import { COUPLE_CONFIGS, DEFAULT_COUPLE_ID, resolveCoupleId } from '../config/couples';

const USER_RSVP_KEY = 'mm_user_active_rsvp';
const REMINDERS_STORAGE_KEY = 'mm_wedding_gift_reminders';

// Isolated Local Database keys (auto-scoped per couple in getLocalDb/setLocalDb)
const MM_DB_RSVPS = 'mm_db_rsvps';
const MM_DB_CODES = 'mm_db_codes';
const MM_DB_PLEDGES = 'mm_db_pledges';
const MM_DB_RESERVATIONS = 'mm_db_reservations';
const MM_DB_WISHLIST = 'mm_db_wishlist';

/**
 * Resolves the active couple ID ('busonma-bunigom' | 'miracle-malvin') using
 * the EXACT same single-source-of-truth logic as WeddingContext.tsx so the UI
 * and Turso/localStorage queries can NEVER disagree on any custom domain.
 */
export function getActiveCoupleId(): string {
  if (typeof window !== 'undefined') {
    // 1. Explicit ?couple= query param
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('couple');
      if (q) return resolveCoupleId(q);
    } catch {}

    // 2. Hostname domain / keyword detection
    try {
      const host = (window.location.hostname || '').toLowerCase();
      if (host) {
        const resolvedFromHost = resolveCoupleId(host);
        if (resolvedFromHost !== DEFAULT_COUPLE_ID) {
          return resolvedFromHost;
        }
      }
    } catch {}

    // 3. Stored couple preference (only if valid)
    try {
      const stored = localStorage.getItem('active_wedding_couple');
      if (stored && COUPLE_CONFIGS[stored]) {
        return stored;
      }
    } catch {}
  }

  return DEFAULT_COUPLE_ID;
}

function scopeLocalKey(key: string): string {
  if (
    key === MM_DB_RSVPS ||
    key === MM_DB_CODES ||
    key === MM_DB_PLEDGES ||
    key === MM_DB_RESERVATIONS ||
    key === MM_DB_WISHLIST ||
    key === USER_RSVP_KEY ||
    key === REMINDERS_STORAGE_KEY
  ) {
    return `${key}_${getActiveCoupleId()}`;
  }
  return key;
}

// Clean up any lingering legacy cache from the browser immediately
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    const keysToRemove = [
      'legacy_user_active_rsvp',
      'legacy_wedding_gift_reminders',
      'legacy_admin_lockout_until',
      'legacy_admin_attempts'
    ];
    keysToRemove.forEach(k => localStorage.removeItem(k));
  }
} catch {
  // Ignore SSR / restricted environments
}

// Function to reset the active couple's database to a clean, fresh state
export async function clearMiracleMalvinDatabase(): Promise<void> {
  const coupleId = getActiveCoupleId();
  try {
    localStorage.removeItem(scopeLocalKey(MM_DB_RSVPS));
    localStorage.removeItem(scopeLocalKey(MM_DB_CODES));
    localStorage.removeItem(scopeLocalKey(MM_DB_PLEDGES));
    localStorage.removeItem(scopeLocalKey(MM_DB_RESERVATIONS));
    localStorage.removeItem(scopeLocalKey(MM_DB_WISHLIST));
    localStorage.removeItem(scopeLocalKey(USER_RSVP_KEY));
    localStorage.removeItem(scopeLocalKey(REMINDERS_STORAGE_KEY));
  } catch (e) {
    console.error('Failed to clear local database:', e);
  }

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.batch([
          { sql: 'DELETE FROM rsvps WHERE couple_id = ?', args: [coupleId] },
          { sql: 'DELETE FROM reservations WHERE couple_id = ?', args: [coupleId] },
          { sql: 'DELETE FROM gift_pledges WHERE couple_id = ?', args: [coupleId] },
          { sql: 'DELETE FROM wishlist WHERE couple_id = ?', args: [coupleId] },
          { sql: 'DELETE FROM invite_codes WHERE couple_id = ?', args: [coupleId] }
        ]);
      }
    } catch (err) {
      console.warn('[turso] Failed to clear cloud tables:', err);
    }
  }
}

// Helper to determine if a dedicated, non-legacy Supabase is configured
function isDedicatedSupabaseConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL || '';
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  if (!url || !key || url.includes('rmgrhxvbxwdpctvegppb')) {
    return false;
  }
  return true;
}

// Safe Local Storage Database Helpers (auto-scoped per active couple)
function getLocalDb<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(scopeLocalKey(key));
    if (!raw) return defaultValue;
    return JSON.parse(raw);
  } catch {
    return defaultValue;
  }
}

function setLocalDb<T>(key: string, value: T): void {
  try {
    localStorage.setItem(scopeLocalKey(key), JSON.stringify(value));
  } catch (e) {
    console.error(`Failed to save to local DB (${key}):`, e);
  }
}

// --- CSV Security ---
function sanitizeCsvCell(val: string): string {
  if (/^[=+\-@]/.test(val)) return `'${val}`;
  return val;
}

// --- Helper for Backend Admin Proxy ---
async function adminDb(action: string, payload: any = {}) {
  if (!isDedicatedSupabaseConfigured()) {
    throw new Error('Using isolated local database');
  }

  const pinHash = localStorage.getItem('admin_pin_hash');
  if (!pinHash) throw new Error('Not authenticated');

  const res = await fetch('/api/admin-db', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pinHash, action, payload })
  });

  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Admin request failed');
  return json.data;
}

// ============================================================
// --- RSVPS ---
// ============================================================

export async function getStoredRsvps(): Promise<RsvpSubmission[]> {
  // 1. Try Turso SQLite if configured
  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const res = await client.execute({
          sql: 'SELECT * FROM rsvps WHERE couple_id = ? ORDER BY created_at DESC',
          args: [getActiveCoupleId()]
        });
        const rsvps: RsvpSubmission[] = res.rows.map((row: any) => ({
          id: String(row.id),
          firstName: String(row.first_name || ''),
          lastName: String(row.last_name || ''),
          email: row.email ? String(row.email) : undefined,
          attendance: row.attendance === 'no' ? 'no' : 'yes',
          selectedDate: row.selected_date ? String(row.selected_date) : undefined,
          attendingDates: row.attending_dates ? (String(row.attending_dates).startsWith('[') ? JSON.parse(String(row.attending_dates)) : [String(row.attending_dates)]) : undefined,
          relation: row.relation ? String(row.relation) : undefined,
          message: row.message ? String(row.message) : undefined,
          submittedAt: String(row.created_at || new Date().toISOString()),
          isCheckedIn: Boolean(row.is_checked_in),
          checkedInAt: row.checked_in_at ? String(row.checked_in_at) : undefined
        }));
        setLocalDb(MM_DB_RSVPS, rsvps);
        return rsvps;
      }
    } catch (err) {
      console.warn('[turso] Error fetching RSVPs, falling back to local DB:', err);
    }
  }

  // 2. Try Supabase if configured
  if (isDedicatedSupabaseConfigured()) {
    try {
      const data = await adminDb('getStoredRsvps');
      return (data || []).map((row: any) => ({
        id: row.id,
        firstName: row.first_name || (row.full_name ? row.full_name.split(' ')[0] : ''),
        lastName: row.last_name || (row.full_name ? row.full_name.substring(row.full_name.indexOf(' ') + 1) : ''),
        email: row.email,
        attendance: row.attendance as 'yes' | 'no',
        relation: row.relation,
        message: row.message,
        submittedAt: row.created_at
      }));
    } catch {
      try {
        const { data, error: sbError } = await supabase.from('rsvps').select('*').order('created_at', { ascending: false });
        if (sbError) throw sbError;
        return (data || []).map((row: any) => ({
          id: row.id,
          firstName: row.first_name || (row.full_name ? row.full_name.split(' ')[0] : ''),
          lastName: row.last_name || (row.full_name ? row.full_name.substring(row.full_name.indexOf(' ') + 1) : ''),
          email: row.email,
          attendance: row.attendance as 'yes' | 'no',
          relation: row.relation,
          message: row.message,
          submittedAt: row.created_at
        }));
      } catch {}
    }
  }

  // 3. Fallback to Local Storage DB
  return getLocalDb<RsvpSubmission[]>(MM_DB_RSVPS, []);
}

export async function saveRsvp(submission: Omit<RsvpSubmission, 'id' | 'submittedAt'>): Promise<RsvpSubmission> {
  const newRsvp: RsvpSubmission = {
    id: 'rsvp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    firstName: submission.firstName,
    lastName: submission.lastName,
    email: submission.email,
    attendance: submission.attendance,
    selectedDate: submission.selectedDate,
    attendingDates: submission.attendingDates,
    relation: submission.relation,
    message: submission.message,
    submittedAt: new Date().toISOString()
  };

  // Always save locally first for instant UI response
  const currentRsvps = getLocalDb<RsvpSubmission[]>(MM_DB_RSVPS, []);
  setLocalDb(MM_DB_RSVPS, [newRsvp, ...currentRsvps]);

  try {
    localStorage.setItem(USER_RSVP_KEY, JSON.stringify(newRsvp));
  } catch {}

  // Save to Turso if configured
  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: `INSERT INTO rsvps (id, first_name, last_name, email, attendance, selected_date, attending_dates, relation, message, created_at, couple_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            newRsvp.id,
            newRsvp.firstName,
            newRsvp.lastName,
            newRsvp.email || null,
            newRsvp.attendance,
            newRsvp.selectedDate || null,
            newRsvp.attendingDates ? JSON.stringify(newRsvp.attendingDates) : (newRsvp.selectedDate || null),
            newRsvp.relation || null,
            newRsvp.message || null,
            newRsvp.submittedAt,
            getActiveCoupleId()
          ]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to sync RSVP to Turso, preserved in local DB:', err);
    }
  }

  // Sync to Supabase if configured
  if (isDedicatedSupabaseConfigured()) {
    try {
      const payload: any = {
        first_name: submission.firstName,
        last_name: submission.lastName,
        full_name: `${submission.firstName} ${submission.lastName}`.trim(),
        email: submission.email,
        attendance: submission.attendance,
        relation: submission.relation,
        message: submission.message
      };
      await supabase.from('rsvps').insert([payload]);
    } catch (err) {
      console.warn('Supabase sync skipped:', err);
    }
  }

  return newRsvp;
}

export async function deleteRsvp(id: string): Promise<void> {
  const currentRsvps = getLocalDb<RsvpSubmission[]>(MM_DB_RSVPS, []);
  setLocalDb(MM_DB_RSVPS, currentRsvps.filter(r => r.id !== id));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: 'DELETE FROM rsvps WHERE id = ?',
          args: [id]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to delete RSVP from cloud:', err);
    }
  }

  if (isDedicatedSupabaseConfigured()) {
    try {
      await adminDb('deleteRsvp', { id });
    } catch {}
  }
}

export function getUserActiveRsvp(): RsvpSubmission | null {
  try {
    const raw = localStorage.getItem(USER_RSVP_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearUserActiveRsvp(): void {
  try {
    localStorage.removeItem(USER_RSVP_KEY);
  } catch {}
}

export async function exportRsvpsCsv(prefix: string = 'Wedding'): Promise<void> {
  const rsvps = await getStoredRsvps();
  if (rsvps.length === 0) {
    alert('No RSVPs to export.');
    return;
  }

  const headers = ['First Name', 'Last Name', 'Email', 'Attendance', 'Selected Date(s)', 'Relationship', 'Message', 'Submitted At'];
  const rows = rsvps.map(r => [
    `"${sanitizeCsvCell(r.firstName).replace(/"/g, '""')}"`,
    `"${sanitizeCsvCell(r.lastName).replace(/"/g, '""')}"`,
    `"${sanitizeCsvCell(r.email || '').replace(/"/g, '""')}"`,
    `"${r.attendance}"`,
    `"${sanitizeCsvCell(r.selectedDate || (r.attendingDates ? r.attendingDates.join(' & ') : (r.attendance === 'yes' ? 'Both Dates' : 'N/A'))).replace(/"/g, '""')}"`,
    `"${sanitizeCsvCell(r.relation || '').replace(/"/g, '""')}"`,
    `"${sanitizeCsvCell(r.message || '').replace(/"/g, '""')}"`,
    `"${new Date(r.submittedAt).toLocaleString()}"`,
  ]);

  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `${prefix}_RSVPs_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ============================================================
// --- GIFT PLEDGES ---
// ============================================================

export async function getStoredGiftPledges(): Promise<GiftPledge[]> {
  const adminPledges = await getStoredGiftPledgesAdmin();
  return adminPledges.map(p => ({
    ...p,
    giverEmail: '',
    giverNote: ''
  }));
}

export async function getStoredGiftPledgesAdmin(): Promise<GiftPledge[]> {
  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const res = await client.execute({
          sql: 'SELECT * FROM gift_pledges WHERE couple_id = ? ORDER BY created_at DESC',
          args: [getActiveCoupleId()]
        });
        const pledges: GiftPledge[] = res.rows.map((row: any) => ({
          id: String(row.id),
          itemId: String(row.item_id),
          itemName: String(row.item_name),
          amount: Number(row.amount || 0),
          giverName: String(row.giver_name),
          giverEmail: row.giver_email ? String(row.giver_email) : undefined,
          giverNote: row.giver_note ? String(row.giver_note) : '',
          giverRelation: row.giver_relation ? String(row.giver_relation) : undefined,
          pledgedAt: String(row.created_at || new Date().toISOString())
        }));
        setLocalDb(MM_DB_PLEDGES, pledges);
        return pledges;
      }
    } catch (err) {
      console.warn('[turso] Failed to fetch gift pledges, using local DB:', err);
    }
  }

  if (isDedicatedSupabaseConfigured()) {
    try {
      const data = await adminDb('getStoredGiftPledgesAdmin');
      return (data || []).map((row: any) => ({
        id: row.id,
        itemId: row.item_id,
        itemName: row.item_name,
        amount: row.amount,
        giverName: row.giver_name,
        giverEmail: row.giver_email,
        giverNote: row.giver_note || '',
        giverRelation: row.relation,
        pledgedAt: row.created_at
      }));
    } catch {}
  }

  return getLocalDb<GiftPledge[]>(MM_DB_PLEDGES, []);
}

export async function saveGiftPledge(pledge: Omit<GiftPledge, 'id' | 'pledgedAt'>): Promise<GiftPledge> {
  const newPledge: GiftPledge = {
    id: 'pledge_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    itemId: pledge.itemId,
    itemName: pledge.itemName,
    amount: pledge.amount,
    giverName: pledge.giverName,
    giverEmail: pledge.giverEmail,
    giverNote: pledge.giverNote,
    giverRelation: pledge.giverRelation,
    pledgedAt: new Date().toISOString()
  };

  const currentPledges = getLocalDb<GiftPledge[]>(MM_DB_PLEDGES, []);
  setLocalDb(MM_DB_PLEDGES, [newPledge, ...currentPledges]);

  // When a pledge / payment is saved for a reserved item, mark reservation as fulfilled so it never expires!
  if (pledge.itemId && pledge.itemId !== 'cash_gift') {
    const reservations = getLocalDb<GiftReminder[]>(MM_DB_RESERVATIONS, []);
    const updated = reservations.map(r => {
      if (r.itemId === pledge.itemId) {
        return {
          ...r,
          isFulfilled: true,
          fulfilledAt: new Date().toISOString()
        };
      }
      return r;
    });
    setLocalDb(MM_DB_RESERVATIONS, updated);
  }

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: `INSERT INTO gift_pledges (id, item_id, item_name, amount, giver_name, giver_email, giver_note, giver_relation, created_at, couple_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            newPledge.id,
            newPledge.itemId,
            newPledge.itemName,
            newPledge.amount,
            newPledge.giverName,
            newPledge.giverEmail || null,
            newPledge.giverNote || null,
            newPledge.giverRelation || null,
            newPledge.pledgedAt,
            getActiveCoupleId()
          ]
        });
        if (pledge.itemId && pledge.itemId !== 'cash_gift') {
          await client.execute({
            sql: 'UPDATE reservations SET is_fulfilled = 1, fulfilled_at = ? WHERE item_id = ?',
            args: [new Date().toISOString(), pledge.itemId]
          });
          await client.execute({
            sql: 'UPDATE wishlist SET is_funded = 1, funded_by = ?, is_reserved = 0, reserved_until = NULL WHERE id = ?',
            args: [pledge.giverName, pledge.itemId]
          });
        }
      }
    } catch (err) {
      console.warn('[turso] Failed to sync gift pledge to cloud:', err);
    }
  }

  if (isDedicatedSupabaseConfigured()) {
    try {
      await supabase.from('gift_pledges').insert([{
        item_id: pledge.itemId,
        item_name: pledge.itemName,
        amount: pledge.amount,
        giver_name: pledge.giverName,
        giver_email: pledge.giverEmail,
        giver_note: pledge.giverNote,
        relation: pledge.giverRelation
      }]);
    } catch {}
  }

  return newPledge;
}

export async function deleteGiftPledge(id: string): Promise<void> {
  const currentPledges = getLocalDb<GiftPledge[]>(MM_DB_PLEDGES, []);
  setLocalDb(MM_DB_PLEDGES, currentPledges.filter(p => p.id !== id));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: 'DELETE FROM gift_pledges WHERE id = ?',
          args: [id]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to delete pledge from cloud:', err);
    }
  }

  if (isDedicatedSupabaseConfigured()) {
    try {
      await adminDb('deleteGiftPledge', { id });
    } catch {}
  }
}

export async function exportGiftPledgesCsv(prefix: string = 'Wedding'): Promise<void> {
  const pledges = await getStoredGiftPledgesAdmin();
  if (pledges.length === 0) {
    alert('No item gift payments recorded yet.');
    return;
  }

  const headers = ['Pledge ID', 'Item ID', 'Item Name', 'Amount (NGN)', 'Giver Name', 'Giver Email', 'Relationship', 'Message', 'Date'];
  const rows = pledges.map(p => [
    `"${p.id}"`,
    `"${sanitizeCsvCell(p.itemId).replace(/"/g, '""')}"`,
    `"${sanitizeCsvCell(p.itemName).replace(/"/g, '""')}"`,
    `"${p.amount}"`,
    `"${sanitizeCsvCell(p.giverName).replace(/"/g, '""')}"`,
    `"${sanitizeCsvCell(p.giverEmail || '').replace(/"/g, '""')}"`,
    `"${sanitizeCsvCell(p.giverRelation || '').replace(/"/g, '""')}"`,
    `"${sanitizeCsvCell(p.giverNote || '').replace(/"/g, '""')}"`,
    `"${new Date(p.pledgedAt).toLocaleString()}"`,
  ]);

  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `${prefix}_GiftPledges_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ============================================================
// --- RESERVATIONS / HOLDS ---
// ============================================================

export async function getStoredReminders(): Promise<GiftReminder[]> {
  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const res = await client.execute({
          sql: 'SELECT * FROM reservations WHERE couple_id = ? ORDER BY created_at DESC',
          args: [getActiveCoupleId()]
        });
        const reservations: GiftReminder[] = res.rows.map((row: any) => ({
          id: String(row.id),
          itemId: String(row.item_id),
          itemName: String(row.item_name),
          itemPrice: String(row.item_price || ''),
          email: String(row.email),
          reservedByName: row.reserved_by_name ? String(row.reserved_by_name) : undefined,
          relation: row.relation ? String(row.relation) : undefined,
          isAnonymous: Boolean(row.is_anonymous),
          remindDate: String(row.remind_date || ''),
          expiresAt: row.expires_at ? String(row.expires_at) : undefined,
          createdAt: String(row.created_at || new Date().toISOString()),
          isFulfilled: Boolean(row.is_fulfilled),
          fulfilledAt: row.fulfilled_at ? String(row.fulfilled_at) : undefined
        }));
        setLocalDb(MM_DB_RESERVATIONS, reservations);
        return reservations;
      }
    } catch (err) {
      console.warn('[turso] Failed to fetch reservations from cloud:', err);
    }
  }

  return getLocalDb<GiftReminder[]>(MM_DB_RESERVATIONS, []);
}

export async function getActiveReservations(): Promise<GiftReminder[]> {
  const reservations = await getStoredReminders();
  const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  return reservations.filter(r => !r.isFulfilled && (new Date(r.createdAt).getTime() + ONE_WEEK_MS) > now);
}

export async function markReservationFulfilled(id: string): Promise<void> {
  const reservations = getLocalDb<GiftReminder[]>(MM_DB_RESERVATIONS, []);
  const updated = reservations.map(r => {
    if (r.id === id) {
      return {
        ...r,
        isFulfilled: true,
        fulfilledAt: new Date().toISOString()
      };
    }
    return r;
  });
  setLocalDb(MM_DB_RESERVATIONS, updated);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: 'UPDATE reservations SET is_fulfilled = 1, fulfilled_at = ? WHERE id = ?',
          args: [new Date().toISOString(), id]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to mark reservation fulfilled in cloud:', err);
    }
  }
}

export async function saveReminder(reminder: {
  itemId: string;
  itemName: string;
  itemPrice: string;
  email: string;
  reservedByName?: string;
  guestName?: string;
  relation?: string;
  isAnonymous?: boolean;
}): Promise<GiftReminder> {
  const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
  const now = Date.now();

  const newReminder: GiftReminder = {
    id: 'res_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    itemId: reminder.itemId,
    itemName: reminder.itemName,
    itemPrice: reminder.itemPrice,
    email: reminder.email,
    reservedByName: reminder.reservedByName || reminder.guestName,
    relation: reminder.relation,
    isAnonymous: reminder.isAnonymous,
    remindDate: new Date(now + FIVE_DAYS_MS).toISOString(),
    expiresAt: new Date(now + ONE_WEEK_MS).toISOString(),
    createdAt: new Date().toISOString()
  };

  const current = getLocalDb<GiftReminder[]>(MM_DB_RESERVATIONS, []);
  setLocalDb(MM_DB_RESERVATIONS, [newReminder, ...current]);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: `INSERT INTO reservations (id, item_id, item_name, item_price, email, reserved_by_name, relation, is_anonymous, remind_date, expires_at, is_fulfilled, created_at, couple_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          args: [
            newReminder.id,
            newReminder.itemId,
            newReminder.itemName,
            newReminder.itemPrice || null,
            newReminder.email,
            newReminder.reservedByName || null,
            newReminder.relation || null,
            newReminder.isAnonymous ? 1 : 0,
            newReminder.remindDate,
            newReminder.expiresAt || null,
            newReminder.createdAt,
            getActiveCoupleId()
          ]
        });

        // Mirror reservation status on the wishlist item
        await client.execute({
          sql: `UPDATE wishlist SET is_reserved = 1, reserved_until = ?, reserved_by_name = ?, reserved_by_email = ?, is_anonymous_reservation = ? WHERE id = ?`,
          args: [
            newReminder.expiresAt || null,
            newReminder.reservedByName || null,
            newReminder.email,
            newReminder.isAnonymous ? 1 : 0,
            newReminder.itemId
          ]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to sync reservation to cloud:', err);
    }
  }

  return newReminder;
}

export function getLocalReminders(): string[] {
  try {
    const raw = localStorage.getItem(REMINDERS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function deleteReservation(id: string, itemId?: string): Promise<void> {
  const current = getLocalDb<GiftReminder[]>(MM_DB_RESERVATIONS, []);
  const filtered = current.filter(r => r.id !== id && (itemId ? r.itemId !== itemId : true));
  setLocalDb(MM_DB_RESERVATIONS, filtered);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: 'DELETE FROM reservations WHERE id = ? OR (item_id = ? AND ? != "")',
          args: [id, itemId || '', itemId || '']
        });
        if (itemId) {
          await client.execute({
            sql: 'UPDATE wishlist SET is_reserved = 0, reserved_until = NULL, reserved_by_name = NULL, reserved_by_email = NULL WHERE id = ?',
            args: [itemId]
          });
        }
      }
    } catch (err) {
      console.warn('[turso] Failed to delete reservation from cloud:', err);
    }
  }
}

// ============================================================
// --- WISHLIST ITEMS ---
// ============================================================

export function sortWishlistItems(items: WishlistItem[]): WishlistItem[] {
  return [...items].sort((a, b) => {
    const aIsCash = a.id === 'wishlist-cash-gift' || a.name.toLowerCase().includes('cash gift') || a.price === 0;
    const bIsCash = b.id === 'wishlist-cash-gift' || b.name.toLowerCase().includes('cash gift') || b.price === 0;
    if (aIsCash && !bIsCash) return -1;
    if (!aIsCash && bIsCash) return 1;
    if (aIsCash && bIsCash) return 0;

    const getTime = (item: WishlistItem) => {
      if (item.createdAt) {
        const t = new Date(item.createdAt).getTime();
        if (!isNaN(t)) return t;
      }
      if (item.id && item.id.startsWith('item_')) {
        const num = parseInt(item.id.replace('item_', ''), 10);
        if (!isNaN(num)) return num;
      }
      return 0;
    };

    const timeA = getTime(a);
    const timeB = getTime(b);
    if (timeA !== timeB) return timeB - timeA;
    return 0;
  });
}

export async function getStoredWishlistItems(): Promise<WishlistItem[]> {
  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const res = await client.execute({
          sql: "SELECT * FROM wishlist WHERE couple_id = ? AND id NOT LIKE '__POSTERS_%' AND id != '00000000-0000-0000-0000-000000000001' AND name != '__APP_INVITATION_POSTERS__' ORDER BY created_at DESC",
          args: [getActiveCoupleId()]
        });
        if (res.rows) {
          const items: WishlistItem[] = res.rows.map((row: any) => ({
            id: String(row.id),
            name: String(row.name),
            quantity: Number(row.quantity || 1),
            price: Number(row.price || 0),
            formattedPrice: String(row.formatted_price || `₦${Number(row.price || 0).toLocaleString()}`),
            category: row.category as any,
            image: String(row.image || ''),
            description: String(row.description || ''),
            createdAt: row.created_at ? String(row.created_at) : undefined,
            isFunded: Boolean(row.is_funded),
            fundedBy: row.funded_by ? String(row.funded_by) : undefined,
            isReserved: Boolean(row.is_reserved),
            reservedUntil: row.reserved_until ? String(row.reserved_until) : undefined,
            reservedByEmail: row.reserved_by_email ? String(row.reserved_by_email) : undefined,
            reservedByName: row.reserved_by_name ? String(row.reserved_by_name) : undefined,
            isAnonymousReservation: Boolean(row.is_anonymous_reservation)
          }));
          const sorted = sortWishlistItems(items);
          setLocalDb(MM_DB_WISHLIST, sorted);
          return sorted;
        }
      }
    } catch (err) {
      console.warn('[turso] Failed to fetch wishlist from cloud:', err);
    }
  }

  const customItems = getLocalDb<WishlistItem[] | null>(MM_DB_WISHLIST, null);
  if (customItems !== null && customItems.length > 0) {
    return sortWishlistItems(customItems.filter(i => i.id !== '00000000-0000-0000-0000-000000000001' && i.name !== '__APP_INVITATION_POSTERS__'));
  }
  if (getActiveCoupleId() === 'miracle-malvin') {
    return sortWishlistItems(INITIAL_WISHLIST_ITEMS);
  }
  return sortWishlistItems([INITIAL_WISHLIST_ITEMS[0]]);
}

export async function saveWishlistItem(item: Omit<WishlistItem, 'id' | 'isFunded' | 'fundedBy' | 'isReserved' | 'reservedUntil' | 'reservedByEmail' | 'reservedByName'>): Promise<WishlistItem> {
  const current = await getStoredWishlistItems();
  const now = new Date().toISOString();
  const newItem: WishlistItem = {
    ...item,
    id: 'item_' + Date.now(),
    createdAt: now,
    isFunded: false,
    isReserved: false
  };
  const updatedList = sortWishlistItems([...current, newItem]);
  setLocalDb(MM_DB_WISHLIST, updatedList);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: `INSERT INTO wishlist (id, name, quantity, price, formatted_price, category, image, description, created_at, couple_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            newItem.id,
            newItem.name,
            newItem.quantity,
            newItem.price,
            newItem.formattedPrice,
            newItem.category,
            newItem.image,
            newItem.description,
            now,
            getActiveCoupleId()
          ]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to save wishlist item to cloud:', err);
    }
  }

  return newItem;
}

export async function deleteWishlistItem(id: string): Promise<void> {
  const current = await getStoredWishlistItems();
  setLocalDb(MM_DB_WISHLIST, current.filter(item => item.id !== id));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: 'DELETE FROM wishlist WHERE id = ?',
          args: [id]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to delete wishlist item from cloud:', err);
    }
  }
}

export async function updateWishlistItem(item: Omit<WishlistItem, 'isFunded' | 'fundedBy' | 'isReserved' | 'reservedUntil' | 'reservedByEmail' | 'reservedByName'>): Promise<WishlistItem> {
  const current = await getStoredWishlistItems();
  const updated = current.map(i => i.id === item.id ? { ...i, ...item } : i);
  setLocalDb(MM_DB_WISHLIST, updated);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: `UPDATE wishlist SET name = ?, price = ?, formatted_price = ?, category = ?, image = ?, description = ?, quantity = ?
                WHERE id = ?`,
          args: [
            item.name,
            item.price,
            item.formattedPrice,
            item.category,
            item.image,
            item.description,
            item.quantity,
            item.id
          ]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to update wishlist item in cloud:', err);
    }
  }

  return { ...item, isFunded: false, isReserved: false };
}

// ============================================================
// --- INVITE CODES ---
// ============================================================

export interface InviteCode {
  id: string;
  code: string;
  is_used: boolean;
  is_shared?: boolean;
  assigned_to?: string;
  used_by?: string;
  created_by?: string;
  created_at: string;
}

export async function generateInviteCode(createdBy: string = 'malvin'): Promise<string> {
  const currentCodes = await getInviteCodes();
  const existingSet = new Set(currentCodes.map(c => c.code));

  let code = '';
  while (true) {
    code = Math.floor(10000 + Math.random() * 90000).toString();
    if (!existingSet.has(code)) break;
  }

  const newCode: InviteCode = {
    id: 'code_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
    code,
    is_used: false,
    is_shared: false,
    created_by: createdBy,
    created_at: new Date().toISOString()
  };

  setLocalDb(MM_DB_CODES, [newCode, ...currentCodes]);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: `INSERT INTO invite_codes (id, code, guest_name, category, max_guests, is_used, created_at, is_shared, assigned_to, couple_id)
                VALUES (?, ?, '', ?, 1, 0, ?, 0, NULL, ?)`,
          args: [newCode.id, newCode.code, newCode.created_by || 'admin', newCode.created_at, getActiveCoupleId()]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to save invite code to cloud:', err);
    }
  }

  return code;
}

export async function bulkGenerateInviteCodes(count: number, createdBy: string = 'malvin'): Promise<string[]> {
  const currentCodes = await getInviteCodes();
  const existingSet = new Set(currentCodes.map(c => c.code));

  const newCodes: InviteCode[] = [];
  const generatedStrings: string[] = [];

  for (let i = 0; i < count; i++) {
    let code = '';
    while (true) {
      code = Math.floor(10000 + Math.random() * 90000).toString();
      if (!existingSet.has(code)) {
        existingSet.add(code);
        break;
      }
    }
    generatedStrings.push(code);
    newCodes.push({
      id: 'code_' + Date.now() + '_' + i + '_' + Math.random().toString(36).substring(2, 6),
      code,
      is_used: false,
      is_shared: false,
      created_by: createdBy,
      created_at: new Date().toISOString()
    });
  }

  setLocalDb(MM_DB_CODES, [...newCodes, ...currentCodes]);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const coupleId = getActiveCoupleId();
        const statements = newCodes.map(c => ({
          sql: `INSERT INTO invite_codes (id, code, guest_name, category, max_guests, is_used, created_at, is_shared, assigned_to, couple_id)
                VALUES (?, ?, '', ?, 1, 0, ?, 0, NULL, ?)`,
          args: [c.id, c.code, c.created_by || 'admin', c.created_at, coupleId]
        }));
        await client.batch(statements);
      }
    } catch (err) {
      console.warn('[turso] Failed to bulk save invite codes to cloud:', err);
    }
  }

  return generatedStrings;
}

export async function deleteInviteCodes(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const currentCodes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);
  const idSet = new Set(ids);
  setLocalDb(MM_DB_CODES, currentCodes.filter(c => !idSet.has(c.id)));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const placeholders = ids.map(() => '?').join(',');
        await client.execute({
          sql: `DELETE FROM invite_codes WHERE id IN (${placeholders})`,
          args: ids
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to delete invite codes from cloud:', err);
    }
  }
}

export async function markInviteCodeAsShared(id: string, assignedTo?: string, codeValue?: string): Promise<void> {
  const currentCodes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);
  const matchedLocal = currentCodes.find(c => c.id === id || (codeValue && c.code === codeValue));
  const resolvedCode = codeValue || matchedLocal?.code || '';

  setLocalDb(MM_DB_CODES, currentCodes.map(c => (c.id === id || (resolvedCode && c.code === resolvedCode)) ? { 
    ...c, 
    is_shared: true,
    assigned_to: assignedTo !== undefined ? (assignedTo.trim() || undefined) : c.assigned_to 
  } : c));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        if (assignedTo !== undefined) {
          await client.execute({
            sql: resolvedCode
              ? 'UPDATE invite_codes SET is_shared = 1, assigned_to = ? WHERE id = ? OR code = ?'
              : 'UPDATE invite_codes SET is_shared = 1, assigned_to = ? WHERE id = ?',
            args: resolvedCode ? [assignedTo.trim() || null, id, resolvedCode] : [assignedTo.trim() || null, id]
          });
        } else {
          await client.execute({
            sql: resolvedCode
              ? 'UPDATE invite_codes SET is_shared = 1 WHERE id = ? OR code = ?'
              : 'UPDATE invite_codes SET is_shared = 1 WHERE id = ?',
            args: resolvedCode ? [id, resolvedCode] : [id]
          });
        }
      }
    } catch (err) {
      console.warn('[turso] Failed to mark code as shared in cloud:', err);
    }
  }
}

export async function assignInviteCode(id: string, assignedTo: string, codeValue?: string): Promise<void> {
  const cleanAssigned = assignedTo.trim();
  const currentCodes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);
  const matchedLocal = currentCodes.find(c => c.id === id || (codeValue && c.code === codeValue));
  const resolvedCode = codeValue || matchedLocal?.code || '';

  setLocalDb(MM_DB_CODES, currentCodes.map(c => (c.id === id || (resolvedCode && c.code === resolvedCode)) ? { ...c, assigned_to: cleanAssigned || undefined } : c));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: resolvedCode
            ? 'UPDATE invite_codes SET assigned_to = ? WHERE id = ? OR code = ?'
            : 'UPDATE invite_codes SET assigned_to = ? WHERE id = ?',
          args: resolvedCode ? [cleanAssigned || null, id, resolvedCode] : [cleanAssigned || null, id]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to assign invite code in cloud:', err);
    }
  }
}

export async function unmarkInviteCodeAsShared(id: string, codeValue?: string): Promise<void> {
  const currentCodes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);
  const matchedLocal = currentCodes.find(c => c.id === id || (codeValue && c.code === codeValue));
  const resolvedCode = codeValue || matchedLocal?.code || '';

  setLocalDb(MM_DB_CODES, currentCodes.map(c => (c.id === id || (resolvedCode && c.code === resolvedCode)) ? { ...c, is_shared: false } : c));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: resolvedCode
            ? 'UPDATE invite_codes SET is_shared = 0 WHERE id = ? OR code = ?'
            : 'UPDATE invite_codes SET is_shared = 0 WHERE id = ?',
          args: resolvedCode ? [id, resolvedCode] : [id]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to unmark code as shared in cloud:', err);
    }
  }
}

export async function resetInviteCode(id: string): Promise<void> {
  const currentCodes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);
  setLocalDb(MM_DB_CODES, currentCodes.map(c => c.id === id ? { ...c, is_used: false, is_shared: false, used_by: undefined, assigned_to: undefined } : c));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: "UPDATE invite_codes SET is_used = 0, is_shared = 0, guest_name = '', assigned_to = NULL WHERE id = ?",
          args: [id]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to reset invite code in cloud:', err);
    }
  }
}

export async function reallocateInviteCode(id: string, createdBy: string = 'malvin'): Promise<InviteCode> {
  // 1. Delete old code
  await deleteInviteCodes([id]);

  // 2. Generate new unique 5-digit code
  const currentCodes = await getInviteCodes();
  const existingSet = new Set(currentCodes.map(c => c.code));

  let code = '';
  while (true) {
    code = Math.floor(10000 + Math.random() * 90000).toString();
    if (!existingSet.has(code)) break;
  }

  const newCode: InviteCode = {
    id: 'code_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
    code,
    is_used: false,
    is_shared: false,
    created_by: createdBy,
    created_at: new Date().toISOString()
  };

  const updatedCodes = [newCode, ...currentCodes.filter(c => c.id !== id)];
  setLocalDb(MM_DB_CODES, updatedCodes);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: `INSERT INTO invite_codes (id, code, guest_name, category, max_guests, is_used, created_at, is_shared, assigned_to, couple_id)
                VALUES (?, ?, '', ?, 1, 0, ?, 0, NULL, ?)`,
          args: [newCode.id, newCode.code, newCode.created_by || 'admin', newCode.created_at, getActiveCoupleId()]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to insert reallocated code in cloud:', err);
    }
  }

  return newCode;
}

export async function bulkMakeCodesAvailable(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const currentCodes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);
  const idSet = new Set(ids);
  setLocalDb(MM_DB_CODES, currentCodes.map(c => idSet.has(c.id) ? { ...c, is_shared: false } : c));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const placeholders = ids.map(() => '?').join(',');
        await client.execute({
          sql: `UPDATE invite_codes SET is_shared = 0 WHERE id IN (${placeholders})`,
          args: ids
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to bulk unmark codes as shared in cloud:', err);
    }
  }
}

export async function getInviteCodes(filterByRole?: string): Promise<InviteCode[]> {
  const localCodes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const coupleId = getActiveCoupleId();
        const res = await client.execute({
          sql: 'SELECT * FROM invite_codes WHERE couple_id = ? ORDER BY created_at DESC',
          args: [coupleId]
        });
        const cloudCodes: InviteCode[] = res.rows.map((row: any) => ({
          id: String(row.id),
          code: String(row.code),
          is_used: Boolean(row.is_used),
          is_shared: Boolean(row.is_shared),
          assigned_to: row.assigned_to ? String(row.assigned_to) : undefined,
          created_by: row.category ? String(row.category) : 'admin',
          used_by: row.guest_name ? String(row.guest_name) : undefined,
          created_at: String(row.created_at || new Date().toISOString())
        }));

        // Two-way sync: If local storage has codes that are missing in Turso cloud, automatically push them!
        const cloudSet = new Set(cloudCodes.map(c => c.code.trim().toUpperCase()));
        const missingInCloud = localCodes.filter(c => !cloudSet.has(c.code.trim().toUpperCase()));

        if (missingInCloud.length > 0) {
          try {
            const statements = missingInCloud.map(c => ({
              sql: `INSERT INTO invite_codes (id, code, guest_name, category, max_guests, is_used, created_at, is_shared, assigned_to, couple_id)
                    VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
              args: [
                c.id || ('code_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6)),
                c.code.trim(),
                c.used_by || '',
                c.created_by || 'admin',
                c.is_used ? 1 : 0,
                c.created_at || new Date().toISOString(),
                c.is_shared ? 1 : 0,
                c.assigned_to || null,
                coupleId
              ]
            }));
            await client.batch(statements);
            cloudCodes.unshift(...missingInCloud);
            console.log(`[turso] Successfully synced ${missingInCloud.length} local codes to cloud database.`);
          } catch (syncErr) {
            console.error('[turso] Auto-sync to cloud failed:', syncErr);
          }
        }

        setLocalDb(MM_DB_CODES, cloudCodes);
        if (filterByRole && !['all', 'master', 'miracle', 'malvin', 'busonma', 'bunigom', 'uche', 'ifeanyi'].includes(filterByRole)) {
          return cloudCodes.filter(c => c.created_by === filterByRole);
        }
        return cloudCodes;
      }
    } catch (err) {
      console.warn('[turso] Failed to fetch invite codes from cloud:', err);
    }
  }

  if (filterByRole && !['all', 'master', 'miracle', 'malvin', 'busonma', 'bunigom', 'uche', 'ifeanyi'].includes(filterByRole)) {
    return localCodes.filter(c => c.created_by === filterByRole);
  }
  return localCodes;
}

export async function syncLocalCodesToTurso(): Promise<{ synced: number; total: number }> {
  const localCodes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);
  if (!isTursoConfigured()) {
    return { synced: 0, total: localCodes.length };
  }
  const client = getTursoClient();
  if (!client) {
    return { synced: 0, total: localCodes.length };
  }

  const coupleId = getActiveCoupleId();
  const res = await client.execute({
    sql: 'SELECT * FROM invite_codes WHERE couple_id = ? ORDER BY created_at DESC',
    args: [coupleId]
  });
  const cloudCodes: InviteCode[] = res.rows.map((row: any) => ({
    id: String(row.id),
    code: String(row.code),
    is_used: Boolean(row.is_used),
    is_shared: Boolean(row.is_shared),
    assigned_to: row.assigned_to ? String(row.assigned_to) : undefined,
    created_by: row.category ? String(row.category) : 'admin',
    used_by: row.guest_name ? String(row.guest_name) : undefined,
    created_at: String(row.created_at || new Date().toISOString())
  }));

  const cloudSet = new Set(cloudCodes.map(c => c.code.trim().toUpperCase()));
  const missing = localCodes.filter(c => !cloudSet.has(c.code.trim().toUpperCase()));

  if (missing.length > 0) {
    const statements = missing.map(c => ({
      sql: `INSERT INTO invite_codes (id, code, guest_name, category, max_guests, is_used, created_at, is_shared, assigned_to, couple_id)
            VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      args: [
        c.id || ('code_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6)),
        c.code.trim(),
        c.used_by || '',
        c.created_by || 'admin',
        c.is_used ? 1 : 0,
        c.created_at || new Date().toISOString(),
        c.is_shared ? 1 : 0,
        c.assigned_to || null,
        coupleId
      ]
    }));
    await client.batch(statements);
    cloudCodes.unshift(...missing);
  }

  setLocalDb(MM_DB_CODES, cloudCodes);
  return { synced: missing.length, total: cloudCodes.length };
}

export interface InviteCodeValidationResult {
  isValid: boolean;
  status: 'valid' | 'already_used' | 'not_found' | 'invalid_format' | 'empty';
  codeObj: InviteCode | null;
  message: string;
  detail?: string;
  usedBy?: string;
  assignedTo?: string;
}

export async function verifyInviteCode(code: string): Promise<InviteCode | null> {
  const currentCodes = await getInviteCodes();
  const clean = code.trim().toUpperCase();
  const digitsOnly = clean.replace(/[^0-9]/g, '');
  const found = currentCodes.find(c => {
    const cClean = c.code.trim().toUpperCase();
    return cClean === clean || (digitsOnly.length === 5 && cClean === digitsOnly);
  });
  return found || null;
}

export async function checkInviteCodeStatus(
  code: string,
  coupleTitle: string = 'Miracle & Malvin'
): Promise<InviteCodeValidationResult> {
  const clean = code.trim().toUpperCase();
  if (!clean) {
    return {
      isValid: false,
      status: 'empty',
      codeObj: null,
      message: 'Please enter your 5-digit invitation passcode.',
      detail: 'Each invitation includes an exclusive 5-digit passcode (e.g. 74921).'
    };
  }

  const digitsOnly = clean.replace(/[^0-9]/g, '');
  if (clean.length < 5 && digitsOnly.length < 5) {
    return {
      isValid: false,
      status: 'invalid_format',
      codeObj: null,
      message: 'Incomplete invitation passcode.',
      detail: 'Passcodes must be exactly 5 digits long (e.g. 74921). Please check your invitation message.'
    };
  }

  const codeObj = await verifyInviteCode(clean);
  if (!codeObj) {
    return {
      isValid: false,
      status: 'not_found',
      codeObj: null,
      message: `We couldn’t find invitation code “${clean}” on our guest list.`,
      detail: `Please double-check the 5-digit passcode in your invitation message or card. If you believe this is an error, please reach out to ${coupleTitle}.`
    };
  }

  if (codeObj.is_used) {
    const usedBy = codeObj.used_by?.trim();
    return {
      isValid: false,
      status: 'already_used',
      codeObj,
      usedBy,
      message: usedBy
        ? `This invitation code (${codeObj.code}) has already been used to RSVP by ${usedBy}.`
        : `This invitation code (${codeObj.code}) has already been redeemed.`,
      detail: `Each invitation passcode is strictly single-use. If you need to make changes to your RSVP or request another code, please contact ${coupleTitle} directly.`
    };
  }

  return {
    isValid: true,
    status: 'valid',
    codeObj,
    assignedTo: codeObj.assigned_to?.trim(),
    message: codeObj.assigned_to?.trim()
      ? `Invitation code verified for ${codeObj.assigned_to.trim()}!`
      : 'Invitation code verified!',
    detail: 'Your invitation has been recognized. Please proceed with your response below.'
  };
}

export async function markCodeAsUsed(code: string, usedBy: string): Promise<void> {
  const clean = code.trim().toUpperCase();
  const digitsOnly = clean.replace(/[^0-9]/g, '');
  const currentCodes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);

  const matched = currentCodes.find(c => {
    const cClean = c.code.trim().toUpperCase();
    return cClean === clean || (digitsOnly.length === 5 && cClean === digitsOnly);
  });
  const actualCode = matched ? matched.code : clean;

  setLocalDb(MM_DB_CODES, currentCodes.map(c => 
    c.code.trim().toUpperCase() === actualCode.trim().toUpperCase() ? { ...c, is_used: true, used_by: usedBy } : c
  ));

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: 'UPDATE invite_codes SET is_used = 1, guest_name = ? WHERE code = ?',
          args: [usedBy, actualCode.trim()]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to mark code as used in cloud:', err);
    }
  }
}

export async function exportInviteCodesCsv(filterByRole?: string, prefix: string = 'Wedding'): Promise<void> {
  const codes = await getInviteCodes(filterByRole);
  if (codes.length === 0) {
    alert('No invite codes to export.');
    return;
  }

  const headers = ['Code', 'Status', 'Sent To (Assigned)', 'Used By (RSVP)', 'Created By', 'Created At'];
  const rows = codes.map(c => [
    c.code,
    c.is_used ? 'Used' : (c.is_shared ? 'Shared' : 'Available'),
    sanitizeCsvCell(c.assigned_to || ''),
    sanitizeCsvCell(c.used_by || ''),
    c.created_by || '',
    new Date(c.created_at).toLocaleString()
  ]);

  const csvContent = [
    headers.join(','),
    ...rows.map(e => e.map(cell => `"${cell}"`).join(','))
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${prefix}_Invite_Codes_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// --- Invitation Posters & Messages Management ---

export const DEFAULT_INVITATION_MESSAGES_MIRACLE = {
  general: `*WEDDING RECEPTION INVITATION 💍✨*
We are overjoyed to invite you to celebrate with us at the Grand Wedding Reception for *Miracle & Malvin*!

✨ *Event:* Wedding Reception
🗓 *Date:* Saturday, January 9, 2027 at 11:00 AM WAT
📍 *Venue:* Apata School, Plot 36/42 Godwin Omonua Street, Ire-Akari Estate, Isolo, Lagos, Nigeria

📌 *YOUR EXCLUSIVE RSVP CODE* 📌
Please use your unique code 👉 *{code}* 👈 to RSVP online on or before *December 28th, 2026* here:
🔗 {link}
*(Kindly note that this code can only be used once)*

We look forward to celebrating our special day with you!`,

  familyVip: `*HONOURED WEDDING & CELEBRATION INVITATION 💍✨*
We are overjoyed to invite you as our valued family & VIP guest to celebrate our complete wedding festivities for *Miracle & Malvin*!

✨ *Events Include:*
1️⃣ *Solemnization & White Wedding:* Thursday, January 7, 2027 at 11:00 AM WAT
📍 Anglican Church of the Pentecost Okota, 7/9 Femi Orebote Street, Ago Palace Way, Okota, Lagos

2️⃣ *Grand Wedding Reception:* Saturday, January 9, 2027 at 11:00 AM WAT
📍 Apata School, Plot 36/42 Godwin Omonua Street, Ire-Akari Estate, Isolo, Lagos

📌 *YOUR EXCLUSIVE RSVP CODE* 📌
Please use your unique code 👉 *{code}* 👈 to RSVP online on or before *December 28th, 2026* here:
🔗 {link}
*(Kindly note that this code can only be used once)*

We can’t wait to celebrate this blessed milestone with you!`
};

export const DEFAULT_INVITATION_MESSAGES_BUSONMA = {
  general: `*WEDDING INVITATION 💍*
We are absolutely overjoyed to invite you to celebrate with us as we tie the knot on *Saturday, March 27, 2027*!

📌 *YOUR EXCLUSIVE RSVP CODE* 📌
To help us finalize our guest list, please use your unique code 👉 *{code}* 👈 to RSVP online on or before *February 27th, 2027* here: 
🔗 {link}
*(Kindly note that this code can only be used once)*

We look forward to celebrating our special day with you!`,

  familyVip: `*HONOURED WEDDING & CELEBRATION INVITATION 💍✨*
We are overjoyed to invite you as our valued family & VIP guest to celebrate our special day with us!

✨ *Events Include:* Traditional Marriage & Nuptial Ceremony, Grand Reception & Banquet.

📌 *YOUR EXCLUSIVE RSVP CODE* 📌
To help us finalize our guest list, please use your unique code 👉 *{code}* 👈 to RSVP online on or before *February 27th, 2027* here: 
🔗 {link}
*(Kindly note that this code can only be used once)*

We can’t wait to celebrate this blessed milestone with you!`
};

export const DEFAULT_INVITATION_MESSAGES_UCHE = {
  general: `*WEDDING RECEPTION INVITATION 💍✨*
We are overjoyed to invite you to celebrate with us at the Wedding Reception for *Uche & Ifeanyi*!

✨ *Event:* Wedding Reception
🗓 *Date:* Saturday, March 20, 2027 at 2:00 PM WAT
📍 *Venue:* Villa Dome, Okunola Martins Cl, off Okotie Eboh Street, off Awolowo Road, Ikoyi, Lagos

📌 *YOUR EXCLUSIVE RSVP CODE* 📌
Please use your unique code 👉 *{code}* 👈 to RSVP online on or before *February 20th, 2027* here:
🔗 {link}
*(Kindly note that this code can only be used once)*
✨ *A Gentle Reminder:* This is an adults-only celebration. Thank you for understanding!

We look forward to celebrating with you! #U&Iforever`,

  familyVip: `*HONOURED WEDDING & CELEBRATION INVITATION 💍✨*
We are overjoyed to invite you as our valued family & VIP guest to celebrate our wedding festivities for *Uche & Ifeanyi*!

✨ *Events Include:*
1️⃣ *Exchange of Vows:* Saturday, March 20, 2027 at 12:00 PM WAT
📍 Baywater Park, 8a Wole Olateju Cres, Lekki Phase I, Lagos

2️⃣ *Wedding Reception:* Saturday, March 20, 2027 at 2:00 PM WAT
📍 Villa Dome, Okunola Martins Cl, off Okotie Eboh Street, off Awolowo Road, Ikoyi, Lagos

📌 *YOUR EXCLUSIVE RSVP CODE* 📌
Please use your unique code 👉 *{code}* 👈 to RSVP online on or before *February 20th, 2027* here:
🔗 {link}
*(Kindly note that this code can only be used once)*
✨ *A Gentle Reminder:* This is an adults-only celebration. Thank you for understanding!

We can’t wait to celebrate this blessed milestone with you! #U&Iforever`
};

export const DEFAULT_INVITATION_MESSAGES = DEFAULT_INVITATION_MESSAGES_MIRACLE;

export function getDefaultInvitationMessage(tier: 'general' | 'familyVip', coupleTitle: string = 'Miracle & Malvin'): string {
  const lower = coupleTitle.toLowerCase();
  if (lower.includes('uche') || lower.includes('ifeanyi')) return DEFAULT_INVITATION_MESSAGES_UCHE[tier];
  if (lower.includes('miracle')) return DEFAULT_INVITATION_MESSAGES_MIRACLE[tier];
  return DEFAULT_INVITATION_MESSAGES_BUSONMA[tier];
}

export interface InvitationPostersConfig {
  generalUrl: string;
  familyVipUrl: string;
  generalUpdatedAt?: string;
  familyVipUpdatedAt?: string;
  generalMessage?: string;
  familyVipMessage?: string;
  generalMessageUpdatedAt?: string;
  familyVipMessageUpdatedAt?: string;
  includeGeneralPoster?: boolean;
  includeFamilyVipPoster?: boolean;
}

export function formatInviteMessage(
  template: string | undefined,
  code: string,
  websiteUrl: string,
  _creatorRole?: string,
  tier: 'general' | 'familyVip' = 'general',
  coupleTitle: string = 'Miracle & Malvin',
  displayDate: string = 'Thursday, January 7 & Saturday, January 9, 2027'
): string {
  const lowerTitle = coupleTitle.toLowerCase();
  const isMiracle = lowerTitle.includes('miracle');
  const isUche = lowerTitle.includes('uche') || lowerTitle.includes('ifeanyi');
  
  // Clean base URL and construct the appropriate tier target URL
  const base = websiteUrl.replace(/\/main.*$|\/reception.*$|\/ceremony.*$|\/white-wedding.*$/i, '').replace(/\/$/, '');
  const targetLink = (isMiracle || isUche) && tier === 'familyVip'
    ? `${base}/main?code=${code}`
    : `${base}/?code=${code}`;

  if (template && template.trim()) {
    let msg = template;
    if (msg.includes('{code}')) {
      msg = msg.replace(/\{code\}/g, code);
    } else if (msg.includes('[CODE]')) {
      msg = msg.replace(/\[CODE\]/g, code);
    } else {
      msg = `${msg.trim()}\n\n📌 *YOUR EXCLUSIVE RSVP CODE: 👉 ${code} 👈*\n🔗 RSVP here: ${targetLink}\n*(Kindly note that this code can only be used once)*`;
    }

    msg = msg.replace(/\{link\}|\{website\}|\{url\}/gi, targetLink);
    return msg;
  }

  if (isMiracle) {
    if (tier === 'general') {
      return `*WEDDING RECEPTION INVITATION 💍✨*\nWe are overjoyed to invite you to celebrate with us at the Grand Wedding Reception for *${coupleTitle}*!\n\n✨ *Event:* Wedding Reception\n🗓 *Date:* Saturday, January 9, 2027 at 11:00 AM WAT\n📍 *Venue:* Apata School, Plot 36/42 Godwin Omonua Street, Ire-Akari Estate, Isolo, Lagos, Nigeria\n\n📌 *YOUR EXCLUSIVE RSVP CODE* 📌\nPlease use your unique code 👉 *${code}* 👈 to RSVP online on or before *December 28th, 2026* here:\n🔗 ${targetLink}\n*(Kindly note that this code can only be used once)*\n\nWe look forward to celebrating our special day with you!`;
    }

    return `*HONOURED WEDDING & CELEBRATION INVITATION 💍✨*\nWe are overjoyed to invite you as our valued family & VIP guest to celebrate our complete wedding festivities for *${coupleTitle}*!\n\n✨ *Events Include:*\n1️⃣ *Solemnization & White Wedding:* Thursday, January 7, 2027 at 11:00 AM WAT\n📍 Anglican Church of the Pentecost Okota, 7/9 Femi Orebote Street, Ago Palace Way, Okota, Lagos\n\n2️⃣ *Grand Wedding Reception:* Saturday, January 9, 2027 at 11:00 AM WAT\n📍 Apata School, Plot 36/42 Godwin Omonua Street, Ire-Akari Estate, Isolo, Lagos\n\n📌 *YOUR EXCLUSIVE RSVP CODE* 📌\nPlease use your unique code 👉 *${code}* 👈 to RSVP online on or before *December 28th, 2026* here:\n🔗 ${targetLink}\n*(Kindly note that this code can only be used once)*\n\nWe cannot wait to celebrate our love and joy with you!`;
  }

  const codeSection = `📌 *YOUR EXCLUSIVE RSVP CODE* 📌
To help us finalize our guest list, please use your unique code 👉 *${code}* 👈 to RSVP online on or before *February 27th, 2027* here: 
🔗 ${targetLink}
*(Kindly note that this code can only be used once)*
✨ *A Gentle Reminder:* As much as we love little ones, this will be an adult-only celebration. Thank you so much for understanding!`;

  if (tier === 'familyVip') {
    return `*HONOURED WEDDING & CELEBRATION INVITATION 💍✨*\nWe are overjoyed to invite you as our valued family & VIP guest to celebrate our special day with us for the wedding of *${coupleTitle}*!\n\n✨ *Events Include:* Traditional Marriage Ceremony, Grand Reception & Banquet.\n\n${codeSection}`;
  }

  return `*WEDDING INVITATION 💍*\nWe are absolutely overjoyed to invite you to celebrate with us as we tie the knot on *${displayDate}* for *${coupleTitle}*!\n${codeSection}`;
}

const INVITATION_POSTERS_KEY = 'mm_invitation_posters';

function getScopedPosterLocalKey(): string {
  return `${INVITATION_POSTERS_KEY}_${getActiveCoupleId()}`;
}

function getScopedPosterRowId(): string {
  return `__POSTERS_${getActiveCoupleId()}__`;
}

export function getDefaultPostersForActiveCouple(): InvitationPostersConfig {
  const activeId = getActiveCoupleId();
  const msgs =
    activeId === 'uche-ifeanyi'
      ? DEFAULT_INVITATION_MESSAGES_UCHE
      : activeId === 'busonma-bunigom'
        ? DEFAULT_INVITATION_MESSAGES_BUSONMA
        : DEFAULT_INVITATION_MESSAGES_MIRACLE;
  return {
    generalUrl: '',
    familyVipUrl: '',
    generalUpdatedAt: undefined,
    familyVipUpdatedAt: undefined,
    generalMessage: msgs.general,
    familyVipMessage: msgs.familyVip,
    generalMessageUpdatedAt: 'Default Template',
    familyVipMessageUpdatedAt: 'Default Template',
    includeGeneralPoster: true,
    includeFamilyVipPoster: true
  };
}

export const DEFAULT_POSTERS: InvitationPostersConfig = {
  generalUrl: '',
  familyVipUrl: '',
  generalUpdatedAt: undefined,
  familyVipUpdatedAt: undefined,
  generalMessage: DEFAULT_INVITATION_MESSAGES.general,
  familyVipMessage: DEFAULT_INVITATION_MESSAGES.familyVip,
  generalMessageUpdatedAt: 'Default Template',
  familyVipMessageUpdatedAt: 'Default Template',
  includeGeneralPoster: true,
  includeFamilyVipPoster: true
};

export function getLocalInvitationPosters(): InvitationPostersConfig {
  const defaults = getDefaultPostersForActiveCouple();
  try {
    const posterKey = getScopedPosterLocalKey();
    const raw = localStorage.getItem(posterKey);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const isLegacy = parsed.generalUrl?.includes('invitation.png') || parsed.familyVipUrl?.includes('Main IV.png');
    if (isLegacy) {
      localStorage.removeItem(posterKey);
      return defaults;
    }
    return {
      generalUrl: parsed.generalUrl || '',
      familyVipUrl: parsed.familyVipUrl || '',
      generalUpdatedAt: parsed.generalUpdatedAt,
      familyVipUpdatedAt: parsed.familyVipUpdatedAt,
      generalMessage: parsed.generalMessage || defaults.generalMessage,
      familyVipMessage: parsed.familyVipMessage || defaults.familyVipMessage,
      generalMessageUpdatedAt: parsed.generalMessageUpdatedAt || defaults.generalMessageUpdatedAt,
      familyVipMessageUpdatedAt: parsed.familyVipMessageUpdatedAt || defaults.familyVipMessageUpdatedAt,
      includeGeneralPoster: parsed.includeGeneralPoster !== false,
      includeFamilyVipPoster: parsed.includeFamilyVipPoster !== false
    };
  } catch {
    return defaults;
  }
}

export async function getStoredInvitationPosters(): Promise<InvitationPostersConfig> {
  const defaults = getDefaultPostersForActiveCouple();
  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const posterRowId = getScopedPosterRowId();
        const posterKey = getScopedPosterLocalKey();
        const res = await client.execute({
          sql: 'SELECT description FROM wishlist WHERE id = ? LIMIT 1',
          args: [posterRowId]
        });
        if (res.rows.length > 0 && res.rows[0].description) {
          const parsed = JSON.parse(String(res.rows[0].description));
          const isLegacy = parsed.generalUrl?.includes('invitation.png') || parsed.familyVipUrl?.includes('Main IV.png');
          if (isLegacy) {
            localStorage.removeItem(posterKey);
            return defaults;
          }
          const config: InvitationPostersConfig = {
            generalUrl: parsed.generalUrl || '',
            familyVipUrl: parsed.familyVipUrl || '',
            generalUpdatedAt: parsed.generalUpdatedAt,
            familyVipUpdatedAt: parsed.familyVipUpdatedAt,
            generalMessage: parsed.generalMessage || defaults.generalMessage,
            familyVipMessage: parsed.familyVipMessage || defaults.familyVipMessage,
            generalMessageUpdatedAt: parsed.generalMessageUpdatedAt || defaults.generalMessageUpdatedAt,
            familyVipMessageUpdatedAt: parsed.familyVipMessageUpdatedAt || defaults.familyVipMessageUpdatedAt,
            includeGeneralPoster: parsed.includeGeneralPoster !== false,
            includeFamilyVipPoster: parsed.includeFamilyVipPoster !== false
          };
          try {
            localStorage.setItem(posterKey, JSON.stringify(config));
          } catch {}
          return config;
        }
      }
    } catch (err) {
      console.warn('[turso] Could not fetch cloud invitation posters, using local fallback:', err);
    }
  }

  return getLocalInvitationPosters();
}

export async function saveStoredInvitationPosters(config: InvitationPostersConfig): Promise<void> {
  const coupleId = getActiveCoupleId();
  const posterRowId = getScopedPosterRowId();
  const posterKey = getScopedPosterLocalKey();
  try {
    localStorage.setItem(posterKey, JSON.stringify(config));
  } catch (e) {
    console.warn('Could not save invitation posters to localStorage', e);
  }

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const payloadStr = JSON.stringify(config);
        const imageUrl = config.generalUrl.startsWith('data:') ? '' : config.generalUrl;
        await client.execute({
          sql: `INSERT INTO wishlist (id, name, quantity, price, formatted_price, category, image, description, is_funded, is_reserved, couple_id)
                VALUES (?, '__APP_INVITATION_POSTERS__', 1, 1, '₦1', 'Milestone Gift', ?, ?, 0, 0, ?)
                ON CONFLICT(id) DO UPDATE SET description = excluded.description, image = excluded.image, couple_id = excluded.couple_id`,
          args: [posterRowId, imageUrl, payloadStr, coupleId]
        });
      }
    } catch (err) {
      console.warn('[turso] Could not persist invitation posters to cloud:', err);
    }
  }
}

export async function uploadInvitationPoster(
  file: File,
  _tier: 'general' | 'familyVip'
): Promise<string> {
  // Client-side optimized image compression via HTML5 Canvas (JPEG 0.88, max width 1600px)
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1600;
        let width = img.width;
        let height = img.height;
        if (width > MAX_WIDTH) {
          height = Math.round((height * MAX_WIDTH) / width);
          width = MAX_WIDTH;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.88);
        resolve(compressedDataUrl);
      };
      img.onerror = () => resolve(e.target?.result as string);
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ============================================================
// CUSTOM ADMIN ROLES & ACCESS POINT MANAGEMENT
// ============================================================
const MM_DB_ADMIN_ROLES = 'mm_db_custom_admin_roles';
const STALE_HARDCODED_ROLES = ['busonma_s_mum', 'mummy_bride', 'mama_groom', 'dulcet', 'groomsfamily', 'bridesfamily'];

export async function getStoredCustomAdminRoles(coupleId: string = 'miracle-malvin'): Promise<AdminRoleConfig[]> {
  const dbKey = `${MM_DB_ADMIN_ROLES}_${coupleId}`;
  let local = getLocalDb<AdminRoleConfig[]>(dbKey, []);
  
  // Clean up any stale roles from local storage
  if (local.some(r => STALE_HARDCODED_ROLES.includes(r.role))) {
    local = local.filter(r => !STALE_HARDCODED_ROLES.includes(r.role));
    setLocalDb(dbKey, local);
  }

  // Also clean old un-prefixed storage key
  const oldUnscoped = getLocalDb<AdminRoleConfig[]>(MM_DB_ADMIN_ROLES, []);
  if (oldUnscoped.length > 0) {
    localStorage.removeItem(MM_DB_ADMIN_ROLES);
  }

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        // Run SELECT directly (no redundant CREATE/ALTER DDL round-trips on every read)
        const [res] = await Promise.all([
          client.execute({
            sql: 'SELECT * FROM custom_admin_roles WHERE couple_id = ? OR couple_id IS NULL ORDER BY created_at ASC',
            args: [coupleId]
          }),
          syncAdminPinsFromCloud(coupleId)
        ]);

        // Cloud is authoritative when reachable (prevents deleted admins from lingering in localStorage)
        const cloudRoles: AdminRoleConfig[] = (res.rows || [])
          .filter(row => !STALE_HARDCODED_ROLES.includes(String(row.role)))
          .map(row => ({
            role: String(row.role),
            label: String(row.label),
            defaultPin: String(row.pin),
            isMaster: Boolean(row.is_master),
            accessPoint: (String(row.access_point || 'family')) as 'super' | 'family' | 'coordinator',
            codeLimit: row.code_limit ? Number(row.code_limit) : undefined,
            relationFilter: row.relation_filter ? String(row.relation_filter) : undefined,
            createdAt: String(row.created_at || '')
          }));

        setLocalDb(dbKey, cloudRoles);
        return cloudRoles;
      }
    } catch (err) {
      console.warn('Failed to fetch custom admin roles from Turso:', err);
    }
  }
  await syncAdminPinsFromCloud(coupleId);
  return local;
}

export async function saveCustomAdminRole(roleConfig: AdminRoleConfig, coupleId: string = 'miracle-malvin'): Promise<void> {
  const dbKey = `${MM_DB_ADMIN_ROLES}_${coupleId}`;
  const current = getLocalDb<AdminRoleConfig[]>(dbKey, []);
  const updated = current.filter(r => r.role !== roleConfig.role && !STALE_HARDCODED_ROLES.includes(r.role));
  updated.push(roleConfig);
  setLocalDb(dbKey, updated);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute(`
          CREATE TABLE IF NOT EXISTS custom_admin_roles (
            role TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            pin TEXT NOT NULL,
            access_point TEXT NOT NULL,
            is_master INTEGER NOT NULL DEFAULT 0,
            relation_filter TEXT,
            couple_id TEXT DEFAULT 'miracle-malvin',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          )
        `);
        try {
          await client.execute('ALTER TABLE custom_admin_roles ADD COLUMN code_limit INTEGER');
        } catch {}
        try {
          await client.execute("ALTER TABLE custom_admin_roles ADD COLUMN couple_id TEXT DEFAULT 'miracle-malvin'");
        } catch {}

        await client.execute({
          sql: `INSERT OR REPLACE INTO custom_admin_roles (role, label, pin, access_point, is_master, relation_filter, code_limit, created_at, couple_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            roleConfig.role,
            roleConfig.label,
            roleConfig.defaultPin,
            roleConfig.accessPoint || (roleConfig.isMaster ? 'super' : 'family'),
            roleConfig.isMaster ? 1 : 0,
            roleConfig.relationFilter || roleConfig.role,
            roleConfig.codeLimit || null,
            roleConfig.createdAt || new Date().toISOString(),
            coupleId
          ]
        });
      }
    } catch (err) {
      console.warn('Failed to save custom admin role to Turso:', err);
    }
  }
}

export async function deleteCustomAdminRole(roleId: string, coupleId: string = 'miracle-malvin'): Promise<void> {
  const dbKey = `${MM_DB_ADMIN_ROLES}_${coupleId}`;
  const lowerId = roleId.toLowerCase();
  const current = getLocalDb<AdminRoleConfig[]>(dbKey, []);
  const updated = current.filter(r => r.role.toLowerCase() !== lowerId);
  setLocalDb(dbKey, updated);

  try {
    localStorage.removeItem(`custom_pin_${roleId}`);
    localStorage.removeItem(`custom_pin_${lowerId}`);
  } catch {}

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute({
          sql: 'DELETE FROM custom_admin_roles WHERE LOWER(role) = ?',
          args: [lowerId]
        });
        try {
          await client.execute({
            sql: 'DELETE FROM admin_pin_overrides WHERE LOWER(role) = ?',
            args: [lowerId]
          });
        } catch {}
      }
    } catch (err) {
      console.warn('Failed to delete custom admin role from Turso:', err);
    }
  }
}

export async function updateAdminCodeLimit(roleId: string, newLimit: number, coupleId: string = 'miracle-malvin'): Promise<void> {
  const dbKey = `${MM_DB_ADMIN_ROLES}_${coupleId}`;
  const current = getLocalDb<AdminRoleConfig[]>(dbKey, []);
  const updated = current.map(r => r.role === roleId ? { ...r, codeLimit: newLimit } : r);
  setLocalDb(dbKey, updated);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        try {
          await client.execute('ALTER TABLE custom_admin_roles ADD COLUMN code_limit INTEGER');
        } catch {}

        await client.execute({
          sql: 'UPDATE custom_admin_roles SET code_limit = ? WHERE role = ?',
          args: [newLimit, roleId]
        });
      }
    } catch (err) {
      console.warn('Failed to update admin code limit on Turso:', err);
    }
  }
}

export async function toggleRsvpCheckIn(rsvpId: string, isCheckedIn: boolean): Promise<void> {
  const currentRsvps = getLocalDb<RsvpSubmission[]>(MM_DB_RSVPS, []);
  const now = new Date().toISOString();
  const updated = currentRsvps.map(r => r.id === rsvpId ? { ...r, isCheckedIn, checkedInAt: isCheckedIn ? now : undefined } : r);
  setLocalDb(MM_DB_RSVPS, updated);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        try {
          await client.execute('ALTER TABLE rsvps ADD COLUMN is_checked_in INTEGER DEFAULT 0');
          await client.execute('ALTER TABLE rsvps ADD COLUMN checked_in_at TEXT');
        } catch {}
        await client.execute({
          sql: 'UPDATE rsvps SET is_checked_in = ?, checked_in_at = ? WHERE id = ?',
          args: [isCheckedIn ? 1 : 0, isCheckedIn ? now : null, rsvpId]
        });
      }
    } catch (err) {
      console.warn('Failed to update RSVP check-in on Turso:', err);
    }
  }
}

export async function saveAdminPin(role: string, newPin: string, coupleId: string = 'miracle-malvin'): Promise<boolean> {
  if (!/^\d{4}$/.test(newPin.trim())) return false;
  const pin = newPin.trim();
  const rawRole = String(role || '').trim();
  const lowerRole = rawRole.toLowerCase();

  localStorage.setItem(`custom_pin_${rawRole}`, pin);
  localStorage.setItem(`custom_pin_${lowerRole}`, pin);

  // Update in local custom roles if it exists
  const dbKey = `${MM_DB_ADMIN_ROLES}_${coupleId}`;
  const localRoles = getLocalDb<AdminRoleConfig[]>(dbKey, []);
  if (localRoles.some(r => r.role.toLowerCase() === lowerRole)) {
    const updatedRoles = localRoles.map(r => r.role.toLowerCase() === lowerRole ? { ...r, defaultPin: pin } : r);
    setLocalDb(dbKey, updatedRoles);
  }

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute(`
          CREATE TABLE IF NOT EXISTS admin_pin_overrides (
            role TEXT PRIMARY KEY,
            pin TEXT NOT NULL,
            couple_id TEXT DEFAULT 'miracle-malvin',
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          )
        `);

        await client.execute({
          sql: `INSERT OR REPLACE INTO admin_pin_overrides (role, pin, couple_id, updated_at) VALUES (?, ?, ?, datetime('now'))`,
          args: [lowerRole, pin, coupleId]
        });

        try {
          await client.execute({
            sql: `UPDATE custom_admin_roles SET pin = ? WHERE LOWER(role) = ?`,
            args: [pin, lowerRole]
          });
        } catch {}
      }
    } catch (err) {
      console.warn('Failed to save admin PIN override to Turso:', err);
    }
  }

  return true;
}

export async function syncAdminPinsFromCloud(coupleId: string = 'miracle-malvin'): Promise<void> {
  if (!isTursoConfigured()) return;
  try {
    const client = getTursoClient();
    if (client) {
      const res = await client.execute({
        sql: 'SELECT role, pin FROM admin_pin_overrides WHERE couple_id = ? OR couple_id IS NULL',
        args: [coupleId]
      });

      if (res.rows && res.rows.length > 0) {
        res.rows.forEach(row => {
          const r = String(row.role).trim();
          const p = String(row.pin).trim();
          if (/^\d{4}$/.test(p)) {
            localStorage.setItem(`custom_pin_${r}`, p);
            localStorage.setItem(`custom_pin_${r.toLowerCase()}`, p);
          }
        });
      }
    }
  } catch (err) {
    // Table may not exist yet on a brand-new DB; silently ignore on read
  }
}

// ============================================================
// --- COUPLE NOTIFICATION EMAILS (Gift Purchase & Reserve) ---
// ============================================================

const COUPLE_EMAILS_PREFIX = 'mm_couple_notification_emails_';

export async function getCoupleNotificationEmails(coupleId: string = 'miracle-malvin'): Promise<string[]> {
  const localKey = `${COUPLE_EMAILS_PREFIX}${coupleId}`;

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        const res = await client.execute({
          sql: 'SELECT notification_emails FROM couple_settings WHERE couple_id = ? LIMIT 1',
          args: [coupleId]
        });

        if (res.rows && res.rows.length > 0 && res.rows[0].notification_emails) {
          const parsed = JSON.parse(String(res.rows[0].notification_emails));
          if (Array.isArray(parsed)) {
            const clean = parsed.map(e => String(e).trim()).filter(Boolean);
            setLocalDb(localKey, clean);
            return clean;
          }
        }
        return [];
      }
    } catch {
      // Table may not exist yet before couple saves their first email
    }
  }

  return getLocalDb<string[]>(localKey, []);
}

export function getLocalAdminDashboardCache(coupleId: string = 'miracle-malvin') {
  const rsvps = getLocalDb<RsvpSubmission[]>(MM_DB_RSVPS, []);
  const pledges = getLocalDb<GiftPledge[]>(MM_DB_PLEDGES, []);
  const codes = getLocalDb<InviteCode[]>(MM_DB_CODES, []);
  const wishlist = getLocalDb<WishlistItem[]>(MM_DB_WISHLIST, []);
  const reservations = getLocalDb<GiftReminder[]>(MM_DB_RESERVATIONS, []);
  const emails = getLocalDb<string[]>(`${COUPLE_EMAILS_PREFIX}${coupleId}`, []);
  const hasAnyCache = rsvps.length > 0 || codes.length > 0 || wishlist.length > 0 || pledges.length > 0;
  return { rsvps, pledges, codes, wishlist, reservations, emails, hasAnyCache };
}

export async function saveCoupleNotificationEmails(emails: string[], coupleId: string = 'miracle-malvin'): Promise<string[]> {
  const localKey = `${COUPLE_EMAILS_PREFIX}${coupleId}`;
  const clean = Array.from(new Set(
    emails
      .map(e => String(e || '').trim().toLowerCase())
      .filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
  ));

  setLocalDb(localKey, clean);

  if (isTursoConfigured()) {
    try {
      const client = getTursoClient();
      if (client) {
        await client.execute(`
          CREATE TABLE IF NOT EXISTS couple_settings (
            couple_id TEXT PRIMARY KEY,
            notification_emails TEXT NOT NULL DEFAULT '[]',
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          )
        `);

        await client.execute({
          sql: `INSERT OR REPLACE INTO couple_settings (couple_id, notification_emails, updated_at)
                VALUES (?, ?, datetime('now'))`,
          args: [coupleId, JSON.stringify(clean)]
        });
      }
    } catch (err) {
      console.warn('[turso] Failed to save couple notification emails:', err);
    }
  }

  return clean;
}
