// Admin Security & PIN Management for Wedding Core Engine
import { AdminRoleConfig } from '../types/wedding';

export type { AdminRoleConfig };
export type AdminRole = string;

export const PIN_SALT = 'Wedding_Core_Salt_2026_';

// Master recovery PIN that always grants Master Admin access
export const MASTER_EMERGENCY_PIN = '0000';

export const INITIAL_ADMIN_ROLES: AdminRoleConfig[] = [
  { role: 'miracle', label: 'Miracle (Super Admin)', defaultPin: '1111', isMaster: true, accessPoint: 'super', relationFilter: 'miracle' },
  { role: 'malvin', label: 'Malvin (Super Admin)', defaultPin: '2222', isMaster: true, accessPoint: 'super', relationFilter: 'malvin' },
  { role: 'busonma', label: 'Chimbusonma (Super Admin)', defaultPin: '2703', isMaster: true, accessPoint: 'super', relationFilter: 'busonma' },
  { role: 'bunigom', label: 'Chukwuebunigom (Super Admin)', defaultPin: '2703', isMaster: true, accessPoint: 'super', relationFilter: 'bunigom' },
];

export async function hashPin(pin: string, salt: string = PIN_SALT): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(salt + pin.trim());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Get the current active PIN for a role (custom stored PIN or default)
export function getStoredPin(role: AdminRole, defaultPin?: string): string {
  const roleKey = String(role || '').trim();
  const lowerKey = roleKey.toLowerCase();
  const stored = localStorage.getItem(`custom_pin_${roleKey}`)
    || localStorage.getItem(`custom_pin_${lowerKey}`);
  if (stored && stored.length === 4) return stored;
  if (defaultPin) return defaultPin;
  const found = INITIAL_ADMIN_ROLES.find(r => r.role.toLowerCase() === lowerKey);
  return found ? found.defaultPin : '1111';
}

// Change PIN for a role
export function saveCustomPin(role: AdminRole, newPin: string): boolean {
  if (!/^\d{4}$/.test(newPin)) return false;
  const roleKey = String(role || '').trim();
  const lowerKey = roleKey.toLowerCase();
  localStorage.setItem(`custom_pin_${roleKey}`, newPin);
  localStorage.setItem(`custom_pin_${lowerKey}`, newPin);
  return true;
}

// Reset PIN for a role back to default
export function resetRolePinToDefault(role: AdminRole): void {
  const roleKey = String(role || '').trim();
  const lowerKey = roleKey.toLowerCase();
  localStorage.removeItem(`custom_pin_${roleKey}`);
  localStorage.removeItem(`custom_pin_${lowerKey}`);
}

// Verify entered 4-digit PIN against active roles
export function verifyEnteredPin(
  enteredPin: string,
  roles: AdminRoleConfig[] = INITIAL_ADMIN_ROLES,
  emergencyPin: string = MASTER_EMERGENCY_PIN,
  targetRole?: string
): { success: boolean; role?: AdminRole; label?: string } {
  const pin = enteredPin.trim();
  
  // Emergency master override
  if (pin === emergencyPin) {
    const firstMaster = roles.find(r => r.isMaster) || roles[0];
    return { success: true, role: firstMaster.role, label: `${firstMaster.label} (Emergency Override)` };
  }

  // If a specific target role is selected to log into:
  if (targetRole && targetRole !== 'auto') {
    const targetConfig = roles.find(r => r.role === targetRole);
    if (targetConfig) {
      const activePin = getStoredPin(targetConfig.role, targetConfig.defaultPin);
      if (pin === activePin) {
        return { success: true, role: targetConfig.role, label: targetConfig.label };
      }
      return { success: false };
    }
  }

  for (const roleConfig of roles) {
    const activePin = getStoredPin(roleConfig.role, roleConfig.defaultPin);
    if (pin === activePin) {
      return { success: true, role: roleConfig.role, label: roleConfig.label };
    }
  }

  return { success: false };
}
