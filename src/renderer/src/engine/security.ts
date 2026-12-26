import { create } from 'zustand'
import { findSecurityTarget, SECURITY_TARGETS } from './securityTargets'
import {
  accountExpired, appendHistory, defaultPasswordPolicy, passwordExpired, passwordFingerprint, passwordPolicyError,
  passwordPolicyMessage, passwordViolations, type PasswordPolicy
} from './passwordPolicy'

// ---------------------------------------------------------------------------
// DeltaV Security: Locks & Keys, Users, FlexLock.
// Mirrors "DeltaV Security": parameters/actions carry a lock,
// users hold a set of keys, and a write is only permitted when the logged-on
// user's keys include the lock required for that action.
// ---------------------------------------------------------------------------

export type LockType =
  | 'CONTROL'
  | 'RESTRICTED_CONTROL'
  | 'TUNING'
  | 'SYSTEM_RECORDS'
  | 'DIAGNOSTIC'
  | 'ALARMS'
  | 'BATCH_OPERATE'
  | 'BUILD_RECIPES'
  | 'CAN_CALIBRATE'
  | 'CAN_CONFIGURE'
  | 'CAN_DOWNLOAD'
  | 'SYSTEM_ADMIN'
  | 'ACTION_VERIFY'
  | UserLockType

export type UserLockNumber = '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10'
export type UserLockType = `USER_LOCK_${UserLockNumber}`

export const USER_LOCKS: UserLockType[] = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'].map(
  (n) => `USER_LOCK_${n}` as UserLockType
)

export const ALL_LOCKS: LockType[] = [
  'CONTROL',
  'RESTRICTED_CONTROL',
  'TUNING',
  'SYSTEM_RECORDS',
  'DIAGNOSTIC',
  'ALARMS',
  'BATCH_OPERATE',
  'BUILD_RECIPES',
  'CAN_CALIBRATE',
  'CAN_CONFIGURE',
  'CAN_DOWNLOAD',
  'SYSTEM_ADMIN',
  'ACTION_VERIFY',
  ...USER_LOCKS
]

const USER_LOCK_LABELS = Object.fromEntries(USER_LOCKS.map((l) => [l, `User Lock ${l.slice(-2)}`])) as Record<UserLockType, string>
const USER_LOCK_HINTS = Object.fromEntries(
  USER_LOCKS.map((l) => [l, 'Customized security scheme: assign it to a parameter, field or function in Security Properties'])
) as Record<UserLockType, string>

export const LOCK_LABEL: Record<LockType, string> = {
  CONTROL: 'Control',
  RESTRICTED_CONTROL: 'Restricted Control',
  TUNING: 'Tuning',
  SYSTEM_RECORDS: 'System Records',
  DIAGNOSTIC: 'Diagnostic',
  ALARMS: 'Alarms',
  BATCH_OPERATE: 'Batch Operate',
  BUILD_RECIPES: 'Build Recipes',
  CAN_CALIBRATE: 'Can Calibrate',
  CAN_CONFIGURE: 'Can Configure',
  CAN_DOWNLOAD: 'Can Download',
  SYSTEM_ADMIN: 'System Admin',
  ACTION_VERIFY: 'Action Verify',
  ...USER_LOCK_LABELS
}

export const LOCK_HINT: Record<LockType, string> = {
  CONTROL: 'MODE, SP, OUT — day-to-day operator writes',
  RESTRICTED_CONTROL: 'BKCAL_IN, FF_ENABLE, interlock/permissive overrides',
  TUNING: 'GAIN, RESET, HI_LIM — controller tuning',
  SYSTEM_RECORDS: 'ENAB and other system record fields',
  DIAGNOSTIC: 'Diagnostic information maintained by the system',
  ALARMS: 'HORN, MACK, NALM — acknowledge / alarm handling',
  BATCH_OPERATE: 'Operate the DeltaV Batch subsystem',
  BUILD_RECIPES: 'Use Recipe Studio',
  CAN_CALIBRATE: 'AMS device configuration and calibration',
  CAN_CONFIGURE: 'Change the configuration database (new/delete modules)',
  CAN_DOWNLOAD: 'Download configurations to nodes',
  SYSTEM_ADMIN: 'Database administration: create, copy, rename',
  ACTION_VERIFY: 'Verify (second signature) an electronic-signature change',
  ...USER_LOCK_HINTS
}

export interface DvUser {
  name: string
  fullName: string
  password: string
  locks: LockType[]
  /** DV09-044 area write keys: areas this user is authorized for. Undefined
   * means authorized for every area (the existing unrestricted default), not
   * an empty/no-access set — restriction is opt-in per user. */
  areas?: string[]
  /** DV09-076 Advanced tab: account status. Undefined/false = enabled. */
  disabled?: boolean
  /** DV09-076 Advanced tab: password status. The user must pick a new password at next logon. */
  mustChangePassword?: boolean
  /** DV09-076: epoch ms the password was last set; undefined = unknown (never treated as aged). */
  passwordChangedAt?: number
  /** SHA-256 fingerprints of previous passwords (never the passwords themselves), oldest first. */
  passwordHistory?: string[]
  /** DV09-076: the password is exempt from the maximum-age rule. */
  passwordNeverExpires?: boolean
  /** DV09-076: epoch ms from which the account can no longer log on; undefined = never expires. */
  accountExpires?: number
  /** Keys tab: keys granted for named Plant Areas only (p8-22). A key that is absent here is granted Sitewide. */
  keyScopes?: Partial<Record<LockType, string[]>>
  /** Groups tab: the Plant Areas a group membership is limited to (p8-20). A group that is absent here is Sitewide. */
  groupScopes?: Record<string, string[]>
  /** General tab: Windows Desktop Access (FlexLock; the Windows desktop itself is not simulated). */
  windowsDesktopAccess?: boolean
}

/** DV09-077: a named group. Members inherit the group's keys (and, when the
 * member has restricted areas, the group's areas) in addition to their own. */
export interface DvGroup {
  name: string
  description: string
  locks: LockType[]
  members: string[]
  /** Undefined = the group grants no area keys; the user's own area keys apply. */
  areas?: string[]
}

/** The Plant Area dialog (p8-20) says these keys only take effect when they are assigned Sitewide. */
export const SITEWIDE_ONLY_LOCKS: LockType[] = ['CAN_CONFIGURE', 'CAN_DOWNLOAD', 'CAN_CALIBRATE', 'DIAGNOSTIC', 'SYSTEM_ADMIN']

/**
 * Where a user holds a key: 'sitewide', the list of Plant Areas, or null when the user does not hold it. The key can come from the
 * user's own keys or from any group the user belongs to; each source has its own Plant Area scope (keyScopes / groupScopes).
 */
export function lockScope(user: DvUser | undefined, groups: DvGroup[], lock: LockType): 'sitewide' | string[] | null {
  if (!user) return null
  const areas = new Set<string>()
  let held = false
  if (user.locks.includes(lock)) {
    held = true
    const scope = user.keyScopes?.[lock]
    if (!scope) return 'sitewide'
    scope.forEach((a) => areas.add(a))
  }
  for (const g of groups) {
    if (!g.members.includes(user.name) || !g.locks.includes(lock)) continue
    held = true
    const scope = user.groupScopes?.[g.name]
    if (!scope) return 'sitewide'
    scope.forEach((a) => areas.add(a))
  }
  return held ? Array.from(areas) : null
}

export function effectiveLocks(user: DvUser | undefined, groups: DvGroup[]): LockType[] {
  if (!user) return []
  return ALL_LOCKS.filter((l) => {
    const scope = lockScope(user, groups, l)
    return scope !== null && (scope === 'sitewide' || !SITEWIDE_ONLY_LOCKS.includes(l))
  })
}

/** undefined = unrestricted (the user has no area restriction of their own). */
export function effectiveAreas(user: DvUser | undefined, groups: DvGroup[]): string[] | undefined {
  if (!user || !user.areas) return undefined
  const out = new Set<string>(user.areas)
  for (const g of groups) {
    if (g.members.includes(user.name)) (g.areas ?? []).forEach((a) => out.add(a))
  }
  return Array.from(out)
}

export function groupsOf(user: string, groups: DvGroup[]): string[] {
  return groups.filter((g) => g.members.includes(user)).map((g) => g.name)
}

/** DV09-079: the security data this workstation was last downloaded with. Until the first download the live configuration is used. */
export interface WorkstationConfig {
  users: DvUser[]
  groups: DvGroup[]
  lockAssignments: Record<string, LockType>
  downloadedAt: number
}

export const WORKSTATION_STORAGE_KEY = 'batchlive.workstation.security'

/** Logon state of an account at a moment in time: disabled, expired, or a password that must be replaced. */
export function accountState(user: DvUser, policy: PasswordPolicy, now: number): 'ok' | 'disabled' | 'expired' | 'must-change' {
  if (user.disabled) return 'disabled'
  if (accountExpired(user.accountExpires, now)) return 'expired'
  if (user.mustChangePassword || passwordExpired(policy, user.passwordChangedAt, user.passwordNeverExpires, now)) return 'must-change'
  return 'ok'
}

function applyPassword(user: DvUser, password: string, forceChange: boolean): DvUser {
  return { ...user, password, mustChangePassword: forceChange, passwordChangedAt: Date.now(),
    passwordHistory: appendHistory(user.passwordHistory, passwordFingerprint(user.name, user.password)) }
}

interface SecurityState {
  users: DvUser[]
  groups: DvGroup[]
  workstation: WorkstationConfig | null
  /** DV09-075: Security Properties lock reassignments keyed by SecurityTarget id; absent = the default lock. */
  lockAssignments: Record<string, LockType>
  /** name of the currently logged-on user. */
  currentUser: string
  /** FlexLock engaged — blocks the UI until a valid log on. */
  locked: boolean
  /** most recent "Access Denied" reason, consumed by a toast. */
  lastDenied: string | null
  login: (name: string, password: string) => boolean
  /** Why a logon would succeed or fail, without side effects. */
  loginStatus: (name: string, password: string) => 'ok' | 'bad' | 'disabled' | 'expired' | 'must-change' | 'not-downloaded'
  /** DV09-080: check a user name and password without logging on; returns that user's effective keys. */
  authenticate: (name: string, password: string) => { ok: true; user: string; locks: LockType[] } | { ok: false; reason: string }
  /** DV09-079: copy the configured users, groups and lock assignments to this workstation. */
  downloadWorkstation: () => string | null
  /** True while the configured security data differs from what this workstation holds. */
  workstationPending: () => boolean
  lockWorkstation: () => void
  addUser: (u: DvUser) => boolean
  deleteUser: (name: string) => void
  setUserLocks: (name: string, locks: LockType[]) => void
  /** DV09-044: set this user's area write keys; undefined restores unrestricted (all areas). */
  setUserAreas: (name: string, areas: string[] | undefined) => void
  /** DV09-076 Advanced tab. Each returns an error message, or null on success. */
  setUserStatus: (name: string, patch: { disabled?: boolean; mustChangePassword?: boolean; passwordNeverExpires?: boolean }) => string | null
  /** DV09-076: the account stops accepting logons from this epoch ms; null removes the expiry. */
  setAccountExpiry: (name: string, expires: number | null) => string | null
  /** DV09-076: workstation-wide password rules, applied when passwords are set or changed and at logon. */
  passwordPolicy: PasswordPolicy
  setPasswordPolicy: (patch: Partial<PasswordPolicy>) => string | null
  /** Administrator reset: sets a policy-compliant password and forces a change at next logon. */
  resetPassword: (name: string, newPassword: string) => string | null
  setUserFullName: (name: string, fullName: string) => string | null
  changePassword: (name: string, oldPassword: string, newPassword: string) => string | null
  /** DV09-075: reassign (or, with undefined, restore) the lock a parameter/field/function carries. */
  setTargetLock: (targetId: string, lock: LockType | undefined) => string | null
  /** The lock currently required for an operation: its reassignment, else its default. */
  lockFor: (lock: LockType, action: string) => LockType
  /** DV09-077 groups. Each returns an error message, or null on success. */
  createGroup: (name: string, description: string) => string | null
  updateGroup: (name: string, patch: { newName?: string; description?: string }) => string | null
  deleteGroup: (name: string) => string | null
  addGroupMember: (group: string, user: string, area?: string | null) => string | null
  removeGroupMember: (group: string, user: string) => string | null
  /** Keys tab: grant a key Sitewide (area null) or for one Plant Area (adds to the areas already granted). */
  grantUserKey: (user: string, lock: LockType, area: string | null) => string | null
  /** Plant Area of a group membership: null = Sitewide, otherwise the areas the membership is limited to. */
  setMemberAreas: (group: string, user: string, areas: string[] | null) => string | null
  setGroupLocks: (group: string, locks: LockType[]) => string | null
  setGroupAreas: (group: string, areas: string[] | undefined) => string | null
  hasLock: (lock: LockType) => boolean
  /** DV09-044: true if the current user's area write keys authorize this area
   * (undefined area, e.g. an alarm whose module no longer exists, is never authorized). */
  hasAreaKey: (area: string | undefined) => boolean
  /** Checks the current user's keys; records an Access Denied reason if missing. */
  requireLock: (lock: LockType, action: string) => boolean
  clearDenied: () => void
}

// Seeded from the DV-09 "Defining Users" workshop (OperatorA / Supervisor1)
// plus full-access accounts so nothing is locked out of the box.
const DEFAULT_USERS: DvUser[] = [
  { name: 'admin', fullName: 'Administrator', password: 'admin123', locks: [...ALL_LOCKS] },
  { name: 'ENGINEER', fullName: 'System Engineer', password: 'engineer', locks: [...ALL_LOCKS] },
  {
    name: 'Supervisor1',
    fullName: 'Sarge Supervisor',
    password: 'supervisor1',
    locks: ['CONTROL', 'RESTRICTED_CONTROL', 'TUNING', 'ALARMS', 'BATCH_OPERATE', 'CAN_DOWNLOAD', 'ACTION_VERIFY']
  },
  {
    name: 'OperatorA',
    fullName: 'Alpha Operator',
    password: 'operatora',
    locks: ['CONTROL', 'ALARMS', 'BATCH_OPERATE']
  }
]

const DEFAULT_GROUPS: DvGroup[] = [
  {
    name: 'Operate',
    description: 'Plant operators: day-to-day control and alarm handling',
    locks: ['CONTROL', 'ALARMS'],
    members: ['OperatorA', 'Supervisor1']
  }
]

function activeConfig(s: Pick<SecurityState, 'users' | 'groups' | 'lockAssignments' | 'workstation'>): {
  users: DvUser[]
  groups: DvGroup[]
  lockAssignments: Record<string, LockType>
} {
  return s.workstation ?? s
}

function persistWorkstation(config: WorkstationConfig): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(WORKSTATION_STORAGE_KEY, JSON.stringify(config))
  } catch {
    // storage unavailable: the download still applies for this session
  }
}

function readWorkstation(): WorkstationConfig | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(WORKSTATION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<WorkstationConfig>
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.groups) || typeof parsed.lockAssignments !== 'object' || !parsed.lockAssignments) return null
    return parsed as WorkstationConfig
  } catch {
    return null
  }
}

/** The store registers a resolver that finds the plant area of the module named in an action label. */
/** The system-preferences store registers whether the database server is running. */
let serverState: (() => 'RUNNING' | 'STOPPED') | undefined
export function registerServerGate(provider: (() => 'RUNNING' | 'STOPPED') | undefined): void {
  serverState = provider
}

/** Licensing registers why a configuration download is refused (missing System ID Key, DST shortfall), or null. */
let downloadGate: ((action: string) => string | null) | undefined
export function registerDownloadGate(provider: ((action: string) => string | null) | undefined): void {
  downloadGate = provider
}

let areaResolver: ((action: string) => string | undefined) | undefined
export function registerAreaResolver(resolver: ((action: string) => string | undefined) | undefined): void {
  areaResolver = resolver
}

export const useSecurity = create<SecurityState>((set, get) => ({
  users: DEFAULT_USERS,
  groups: DEFAULT_GROUPS,
  workstation: null,
  passwordPolicy: defaultPasswordPolicy(),
  lockAssignments: {},
  currentUser: 'admin',
  locked: false,
  lastDenied: null,

  login: (name, password) => {
    const u = activeConfig(get()).users.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
    if (!u || u.password !== password) {
      if (get().workstation && get().users.some((x) => x.name.toLowerCase() === name.trim().toLowerCase() && x.password === password)) {
        set({ lastDenied: `Access Denied — ${name.trim()} is not downloaded to this workstation yet` })
      }
      return false
    }
    const state = accountState(u, get().passwordPolicy, Date.now())
    if (state === 'disabled') {
      set({ lastDenied: `Access Denied — account ${u.name} is disabled` })
      return false
    }
    if (state === 'expired') {
      set({ lastDenied: `Access Denied — account ${u.name} expired` })
      return false
    }
    if (state === 'must-change') {
      set({ lastDenied: `Access Denied — ${u.name} must change the password before logging on` })
      return false
    }
    set({ currentUser: u.name, locked: false })
    return true
  },

  loginStatus: (name, password) => {
    const u = activeConfig(get()).users.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
    if (!u || u.password !== password) {
      const live = get().users.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
      return get().workstation && live && live.password === password ? 'not-downloaded' : 'bad'
    }
    return accountState(u, get().passwordPolicy, Date.now())
  },

  lockWorkstation: () => set({ locked: true }),

  addUser: (u) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Create user ${u.name}`)) return false
    if (!u.name.trim() || get().users.some((x) => x.name.toLowerCase() === u.name.toLowerCase())) return false
    const rejected = passwordPolicyMessage(passwordViolations(get().passwordPolicy, u.name, u.password))
    if (rejected) {
      set({ lastDenied: `Access Denied — ${rejected}` })
      return false
    }
    set((s) => ({ users: [...s.users, { ...u, passwordChangedAt: u.passwordChangedAt ?? Date.now() }] }))
    return true
  },

  deleteUser: (name) =>
    get().requireLock('SYSTEM_ADMIN', `Delete user ${name}`) &&
    set((s) =>
      name === s.currentUser
        ? s
        : {
            users: s.users.filter((u) => u.name !== name),
            groups: s.groups.map((g) => ({ ...g, members: g.members.filter((m) => m !== name) }))
          }
    ),

  setUserLocks: (name, locks) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Set keys of user ${name}`)) return
    set((s) => ({ users: s.users.map((u) => {
      if (u.name !== name) return u
      const scopes = u.keyScopes ? Object.fromEntries(Object.entries(u.keyScopes).filter(([lock]) => locks.includes(lock as LockType))) : undefined
      return { ...u, locks, keyScopes: scopes && Object.keys(scopes).length ? scopes : undefined }
    }) }))
  },

  grantUserKey: (name, lock, area) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Set keys of user ${name}`)) return 'Requires the System Admin key'
    const u = get().users.find((x) => x.name === name)
    if (!u) return `User ${name} does not exist`
    if (!ALL_LOCKS.includes(lock)) return `Unknown lock ${String(lock)}`
    if (area !== null && SITEWIDE_ONLY_LOCKS.includes(lock)) return `${LOCK_LABEL[lock]} only takes effect when it is assigned Sitewide`
    const had = u.locks.includes(lock)
    const scopes = { ...(u.keyScopes ?? {}) }
    if (area === null) delete scopes[lock]
    else if (!had) scopes[lock] = [area]
    else if (scopes[lock]) scopes[lock] = Array.from(new Set([...(scopes[lock] as string[]), area]))
    set((s) => ({ users: s.users.map((x) => (x.name === name
      ? { ...x, locks: had ? x.locks : ALL_LOCKS.filter((l) => l === lock || x.locks.includes(l)), keyScopes: Object.keys(scopes).length ? scopes : undefined }
      : x)) }))
    return null
  },

  setUserAreas: (name, areas) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Set area keys of user ${name}`)) return
    set((s) => ({ users: s.users.map((u) => (u.name === name ? { ...u, areas } : u)) }))
  },

  setUserStatus: (name, patch) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Change account status ${name}`)) return 'Requires the System Admin key'
    const u = get().users.find((x) => x.name === name)
    if (!u) return `User ${name} does not exist`
    if (patch.disabled && name === get().currentUser) return 'The logged-on user cannot disable their own account'
    set((s) => ({ users: s.users.map((x) => (x.name === name ? { ...x, ...patch } : x)) }))
    return null
  },

  setUserFullName: (name, fullName) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Edit user ${name}`)) return 'Requires the System Admin key'
    if (!get().users.some((x) => x.name === name)) return `User ${name} does not exist`
    set((s) => ({ users: s.users.map((x) => (x.name === name ? { ...x, fullName } : x)) }))
    return null
  },

  changePassword: (name, oldPassword, newPassword) => {
    const u = get().users.find((x) => x.name === name)
    if (!u) return `User ${name} does not exist`
    if (u.password !== oldPassword) return 'The current password is incorrect'
    if (!newPassword) return 'The new password cannot be blank'
    if (newPassword === oldPassword) return 'The new password must differ from the current password'
    const violation = passwordPolicyMessage(passwordViolations(get().passwordPolicy, name, newPassword, u.passwordHistory))
    if (violation) return violation
    set((s) => ({
      users: s.users.map((x) => (x.name === name ? applyPassword(x, newPassword, false) : x))
    }))
    return null
  },

  resetPassword: (name, newPassword) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Reset password of ${name}`)) return 'Requires the System Admin key'
    const u = get().users.find((x) => x.name === name)
    if (!u) return `User ${name} does not exist`
    const violation = passwordPolicyMessage(passwordViolations(get().passwordPolicy, name, newPassword, u.passwordHistory))
    if (violation) return violation
    set((s) => ({ users: s.users.map((x) => (x.name === name ? applyPassword(x, newPassword, true) : x)) }))
    return null
  },

  setAccountExpiry: (name, expires) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Set account expiry of ${name}`)) return 'Requires the System Admin key'
    if (!get().users.some((x) => x.name === name)) return `User ${name} does not exist`
    if (expires !== null && (!Number.isFinite(expires) || expires <= 0)) return 'The expiry must be a valid date'
    if (expires !== null && name === get().currentUser && expires <= Date.now()) return 'The logged-on user cannot expire their own account'
    set((s) => ({ users: s.users.map((x) => (x.name === name ? { ...x, accountExpires: expires ?? undefined } : x)) }))
    return null
  },

  setPasswordPolicy: (patch) => {
    if (!get().requireLock('SYSTEM_ADMIN', 'Set password policy')) return 'Requires the System Admin key'
    const next = { ...get().passwordPolicy, ...patch }
    const error = passwordPolicyError(next)
    if (error) return error
    set({ passwordPolicy: next })
    return null
  },

  createGroup: (name, description) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Create group ${name}`)) return 'Requires the System Admin key'
    const n = name.trim()
    if (!n) return 'Group name cannot be blank'
    if (get().groups.some((g) => g.name.toLowerCase() === n.toLowerCase())) return `Group ${n} already exists`
    set((s) => ({ groups: [...s.groups, { name: n, description, locks: [], members: [] }] }))
    return null
  },

  updateGroup: (name, patch) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Modify group ${name}`)) return 'Requires the System Admin key'
    if (!get().groups.some((g) => g.name === name)) return `Group ${name} does not exist`
    const newName = patch.newName?.trim()
    if (patch.newName !== undefined) {
      if (!newName) return 'Group name cannot be blank'
      if (newName !== name && get().groups.some((g) => g.name.toLowerCase() === newName.toLowerCase())) {
        return `Group ${newName} already exists`
      }
    }
    set((s) => ({
      groups: s.groups.map((g) =>
        g.name === name
          ? { ...g, name: newName ?? g.name, description: patch.description ?? g.description }
          : g
      ),
      users: newName && newName !== name
        ? s.users.map((u) => {
            if (!u.groupScopes?.[name]) return u
            const { [name]: moved, ...rest } = u.groupScopes
            return { ...u, groupScopes: { ...rest, [newName]: moved } }
          })
        : s.users
    }))
    return null
  },

  deleteGroup: (name) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Delete group ${name}`)) return 'Requires the System Admin key'
    if (!get().groups.some((g) => g.name === name)) return `Group ${name} does not exist`
    set((s) => ({ groups: s.groups.filter((g) => g.name !== name) }))
    return null
  },

  addGroupMember: (group, user, area) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Add ${user} to group ${group}`)) return 'Requires the System Admin key'
    const g = get().groups.find((x) => x.name === group)
    if (!g) return `Group ${group} does not exist`
    if (!get().users.some((u) => u.name === user)) return `User ${user} does not exist`
    if (g.members.includes(user)) return `${user} is already a member of ${group}`
    set((s) => ({
      groups: s.groups.map((x) => (x.name === group ? { ...x, members: [...x.members, user] } : x)),
      users: area ? s.users.map((u) => (u.name === user ? { ...u, groupScopes: { ...(u.groupScopes ?? {}), [group]: [area] } } : u)) : s.users
    }))
    return null
  },

  setMemberAreas: (group, user, areas) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Add ${user} to group ${group}`)) return 'Requires the System Admin key'
    const g = get().groups.find((x) => x.name === group)
    if (!g) return `Group ${group} does not exist`
    if (!g.members.includes(user)) return `${user} is not a member of ${group}`
    set((s) => ({ users: s.users.map((u) => {
      if (u.name !== user) return u
      const rest = { ...(u.groupScopes ?? {}) }
      if (areas === null || !areas.length) delete rest[group]
      else rest[group] = Array.from(new Set(areas))
      return { ...u, groupScopes: Object.keys(rest).length ? rest : undefined }
    }) }))
    return null
  },

  removeGroupMember: (group, user) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Remove ${user} from group ${group}`)) return 'Requires the System Admin key'
    const g = get().groups.find((x) => x.name === group)
    if (!g) return `Group ${group} does not exist`
    if (!g.members.includes(user)) return `${user} is not a member of ${group}`
    set((s) => ({
      groups: s.groups.map((x) => (x.name === group ? { ...x, members: x.members.filter((m) => m !== user) } : x)),
      users: s.users.map((u) => {
        if (u.name !== user || !u.groupScopes?.[group]) return u
        const rest = { ...u.groupScopes }
        delete rest[group]
        return { ...u, groupScopes: Object.keys(rest).length ? rest : undefined }
      })
    }))
    return null
  },

  setGroupLocks: (group, locks) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Set keys of group ${group}`)) return 'Requires the System Admin key'
    if (!get().groups.some((g) => g.name === group)) return `Group ${group} does not exist`
    set((s) => ({ groups: s.groups.map((g) => (g.name === group ? { ...g, locks } : g)) }))
    return null
  },

  setGroupAreas: (group, areas) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Set area keys of group ${group}`)) return 'Requires the System Admin key'
    if (!get().groups.some((g) => g.name === group)) return `Group ${group} does not exist`
    set((s) => ({ groups: s.groups.map((g) => (g.name === group ? { ...g, areas } : g)) }))
    return null
  },

  authenticate: (name, password) => {
    const active = activeConfig(get())
    const u = active.users.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
    if (!u || u.password !== password) return { ok: false, reason: 'Name or password is incorrect' }
    const state = accountState(u, get().passwordPolicy, Date.now())
    if (state === 'disabled') return { ok: false, reason: 'The account is disabled' }
    if (state === 'expired') return { ok: false, reason: 'The account has expired' }
    if (state === 'must-change') return { ok: false, reason: 'The password must be changed first' }
    return { ok: true, user: u.name, locks: effectiveLocks(u, active.groups) }
  },

  downloadWorkstation: () => {
    if (!get().requireLock('CAN_DOWNLOAD', 'Download workstation security')) return 'Requires the Can Download key'
    const s = get()
    const config: WorkstationConfig = {
      users: JSON.parse(JSON.stringify(s.users)) as DvUser[],
      groups: JSON.parse(JSON.stringify(s.groups)) as DvGroup[],
      lockAssignments: { ...s.lockAssignments },
      downloadedAt: Date.now()
    }
    set({ workstation: config })
    persistWorkstation(config)
    return null
  },

  workstationPending: () => {
    const s = get()
    if (!s.workstation) return true
    const ws = s.workstation
    return (
      JSON.stringify([s.users, s.groups, s.lockAssignments]) !==
      JSON.stringify([ws.users, ws.groups, ws.lockAssignments])
    )
  },

  hasLock: (lock) => {
    const s = get()
    const active = activeConfig(s)
    const u = active.users.find((x) => x.name === s.currentUser)
    return effectiveLocks(u, active.groups).includes(lock)
  },

  hasAreaKey: (area) => {
    const s = get()
    const active = activeConfig(s)
    const u = active.users.find((x) => x.name === s.currentUser)
    if (!u) return true
    const areas = effectiveAreas(u, active.groups)
    if (!areas) return true
    return area !== undefined && areas.includes(area)
  },

  setTargetLock: (targetId, lock) => {
    if (!get().requireLock('SYSTEM_ADMIN', `Change Security Properties ${targetId}`)) return 'Requires the System Admin key'
    if (!SECURITY_TARGETS.some((x) => x.id === targetId)) return `Unknown secured item ${targetId}`
    if (lock !== undefined && !ALL_LOCKS.includes(lock)) return `Unknown lock ${String(lock)}`
    set((s) => {
      const next = { ...s.lockAssignments }
      const target = SECURITY_TARGETS.find((x) => x.id === targetId)
      if (lock === undefined || lock === target?.defaultLock) delete next[targetId]
      else next[targetId] = lock
      return { lockAssignments: next }
    })
    return null
  },

  lockFor: (lock, action) => {
    const target = findSecurityTarget(lock, action)
    return (target && activeConfig(get()).lockAssignments[target.id]) || lock
  },

  requireLock: (lock, action) => {
    const effective = get().lockFor(lock, action)
    if (!get().hasLock(effective)) {
      const moved = effective !== lock ? ` (reassigned from ${LOCK_LABEL[lock]})` : ''
      set({ lastDenied: `Access Denied — ${action} requires the ${LOCK_LABEL[effective]} key${moved}` })
      return false
    }
    const kind = findSecurityTarget(lock, action)?.kind
    // DV09-109: configuration and download need the database server; operator writes keep running without it.
    if (kind === 'function' && (lock === 'CAN_CONFIGURE' || lock === 'CAN_DOWNLOAD') && serverState?.() === 'STOPPED') {
      set({ lastDenied: `Access Denied — ${action} needs the database server, which is stopped; connect to the server first` })
      return false
    }
    if (kind === 'function' && lock === 'CAN_DOWNLOAD') {
      const refusal = downloadGate?.(action)
      if (refusal) {
        set({ lastDenied: `Access Denied — ${action}: ${refusal}` })
        return false
      }
    }
    // DV09-079: writes to a module's parameters and fields also need the area key of the module's area.
    if (kind === 'parameter' || kind === 'field') {
      const area = areaResolver?.(action)
      if (area !== undefined && !get().hasAreaKey(area)) {
        set({ lastDenied: `Access Denied — ${action} requires the area key for ${area}` })
        return false
      }
      // a key granted for named Plant Areas only works in those areas.
      if (area !== undefined) {
        const s = get()
        const active = activeConfig(s)
        const scope = lockScope(active.users.find((x) => x.name === s.currentUser), active.groups, effective)
        if (Array.isArray(scope) && !scope.includes(area)) {
          set({ lastDenied: `Access Denied — ${action} requires the ${LOCK_LABEL[effective]} key for ${area}` })
          return false
        }
      }
    }
    return true
  },

  clearDenied: () => set({ lastDenied: null })
}))

export function requireUnlockedKey(lock: LockType, action: string): boolean {
  if (useSecurity.getState().locked) {
    useSecurity.setState({ lastDenied: `Access Denied — ${action} requires an unlocked workstation` })
    return false
  }
  return useSecurity.getState().requireLock(lock, action)
}

// A downloaded workstation survives an application restart, like a real DeltaV workstation.
const savedWorkstation = readWorkstation()
if (savedWorkstation) {
  useSecurity.setState({
    users: savedWorkstation.users,
    groups: savedWorkstation.groups,
    lockAssignments: savedWorkstation.lockAssignments,
    workstation: savedWorkstation
  })
}
