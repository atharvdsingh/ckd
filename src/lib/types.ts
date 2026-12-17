export type PdMode = "CAPD" | "APD" | "HYBRID";

export type RoomRole = "OWNER" | "CAREGIVER" | "VIEWER";

export type SyncStatus = "synced" | "pending";

export type ScheduleSlotType =
  | "CAPD_EXCHANGE"
  | "APD_SESSION"
  | "BP_CHECK"
  | "WEIGHT_CHECK";

export type SolutionType = "1.5%" | "2.5%" | "4.25%" | "Icodextrin";

export type EffluentClarity = "Clear" | "Cloudy" | "Fibrin" | "Blood-tinged";

export type ExitSiteStatus = "Normal" | "Redness" | "Discharge" | "Pain";

export type AbdomenState = "EMPTY_DRY" | "FULL_WET" | "PARTIAL";

export type BowelMovementStatus = "Normal" | "Constipated" | "Loose" | "None";

export type VitalContextTag =
  | "Morning"
  | "Evening"
  | "Pre-PD"
  | "Post-PD"
  | "Symptomatic";

export type FluidDirection = "INTAKE" | "URINE_OUTPUT";

export type FluidCategory = "Water" | "Tea/Coffee" | "Soup/Dal" | "Other";

export type MedicationCategory =
  | "BP"
  | "PHOSPHATE_BINDER"
  | "DIURETIC"
  | "SUPPLEMENT"
  | "OTHER";

export type MedicationLogStatus = "TAKEN" | "SKIPPED" | "DELAYED";

export type SkipReason =
  | "BP too low"
  | "Nausea / Vomiting"
  | "Forgot"
  | "Out of stock"
  | "Doctor advised hold"
  | "Other";

export interface SyncableFields {
  patientId?: string;
  updatedAt?: string;
  deletedAt?: string | null;
  syncStatus?: SyncStatus;
}

export interface AuditFields {
  loggedByUserId?: string;
  loggedByName?: string;
}

export interface PatientProfile {
  id: string;
  fullName: string;
  age?: number;
  targetDryWeightKg: number;
  pdMode: PdMode;
  bpTargetSys: number;
  bpTargetDia: number;
  dailyFluidLimitMl: number;
  disclaimerAcceptedAt?: string;
  createdBy?: string;
  updatedAt?: string;
  deletedAt?: string | null;
  syncStatus?: SyncStatus;
}

export interface RoomMembership {
  patientId: string;
  patientName: string;
  pdMode: PdMode;
  role: RoomRole;
  displayName: string;
  joinedAt: string;
}

export interface RoomMemberInfo {
  id: string;
  patientId: string;
  userId: string;
  role: RoomRole;
  displayName: string;
  joinedAt: string;
}

export interface RoomInviteInfo {
  id: string;
  patientId: string;
  code: string;
  role: "CAREGIVER" | "VIEWER";
  maxUses: number | null;
  usesCount: number;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface DoctorShareLinkInfo {
  id: string;
  patientId: string;
  token: string;
  label: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastAccessedAt: string | null;
  createdAt: string;
}

export interface ScheduleSlot extends SyncableFields {
  id: string;
  slotType: ScheduleSlotType;
  label: string;
  scheduledTime: string; // "HH:mm"
  reminderEnabled: boolean;
  defaultDextrose?: SolutionType;
  defaultFillMl?: number;
  sortOrder: number;
  isActive: boolean;
}

export interface PdLog extends SyncableFields, AuditFields {
  id: string;
  dateStr: string; // "YYYY-MM-DD"
  slotId?: string;
  modality: "CAPD" | "APD";
  solutionType: SolutionType;
  fillVolumeMl: number;
  drainVolumeMl: number;
  ultrafiltrationMl: number; // drainVolumeMl - fillVolumeMl
  fillStartedAt: string; // ISO string
  drainStartedAt: string; // ISO string
  drainEndedAt: string; // ISO string
  apdCyclesCount?: number;
  apdLastFillMl?: number;
  effluentClarity: EffluentClarity;
  exitSiteStatus: ExitSiteStatus;
  notes?: string;
}

export interface VitalLog extends SyncableFields, AuditFields {
  id: string;
  dateStr: string; // "YYYY-MM-DD"
  recordedAt: string; // ISO string
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  weightKg?: number;
  abdomenState?: AbdomenState;
  bowelMovement?: BowelMovementStatus;
  tempCelsius?: number;
  contextTag: VitalContextTag;
  notes?: string;
}

export interface FluidLog extends SyncableFields, AuditFields {
  id: string;
  dateStr: string; // "YYYY-MM-DD"
  recordedAt: string; // ISO string
  direction: FluidDirection;
  volumeMl: number;
  category: FluidCategory | "Urine";
}

export interface Medication extends SyncableFields {
  id: string;
  name: string;
  dosage: string;
  category: MedicationCategory;
  instructions?: string;
  isActive: boolean;
}

export interface MedicationDoseTime extends SyncableFields {
  id: string;
  medicationId: string;
  scheduledTime: string; // "HH:mm"
  reminderEnabled: boolean;
}

export interface MedicationLog extends SyncableFields, AuditFields {
  id: string;
  dateStr: string; // "YYYY-MM-DD"
  medicationId: string;
  doseTimeId: string;
  scheduledFor: string; // "HH:mm"
  status: MedicationLogStatus;
  actionAt: string; // ISO string
  skipReason?: SkipReason;
  notes?: string;
}

export interface AppMetaEntry {
  key: string;
  value: string;
}

export interface AllDatabaseRecords {
  patientProfile: PatientProfile[];
  scheduleSlots: ScheduleSlot[];
  pdLogs: PdLog[];
  vitalLogs: VitalLog[];
  fluidLogs: FluidLog[];
  medications: Medication[];
  medicationDoseTimes: MedicationDoseTime[];
  medicationLogs: MedicationLog[];
}

export interface ActiveActorContext {
  patientId: string;
  role: RoomRole;
  userId?: string;
  displayName: string;
  isCloudMode: boolean;
}

export const SOLUTION_TYPES: SolutionType[] = [
  "1.5%",
  "2.5%",
  "4.25%",
  "Icodextrin",
];

export const EFFLUENT_CLARITIES: EffluentClarity[] = [
  "Clear",
  "Cloudy",
  "Fibrin",
  "Blood-tinged",
];

export const EXIT_SITE_STATUSES: ExitSiteStatus[] = [
  "Normal",
  "Redness",
  "Discharge",
  "Pain",
];

export const VITAL_CONTEXT_TAGS: VitalContextTag[] = [
  "Morning",
  "Evening",
  "Pre-PD",
  "Post-PD",
  "Symptomatic",
];

export const BOWEL_MOVEMENT_STATUSES: BowelMovementStatus[] = [
  "Normal",
  "Constipated",
  "Loose",
  "None",
];

export const FLUID_CATEGORIES: FluidCategory[] = [
  "Water",
  "Tea/Coffee",
  "Soup/Dal",
  "Other",
];

export const MEDICATION_CATEGORIES: {
  value: MedicationCategory;
  label: string;
}[] = [
  { value: "BP", label: "Blood Pressure" },
  { value: "PHOSPHATE_BINDER", label: "Phosphate Binder" },
  { value: "DIURETIC", label: "Diuretic" },
  { value: "SUPPLEMENT", label: "Supplement / Vitamin" },
  { value: "OTHER", label: "Other" },
];

export const SKIP_REASONS: SkipReason[] = [
  "BP too low",
  "Nausea / Vomiting",
  "Forgot",
  "Out of stock",
  "Doctor advised hold",
  "Other",
];
