-- =============================================================================
-- PD & Kidney Care Log — Supabase PostgreSQL Schema, RLS Policies & RPCs
-- Run this entire script inside the Supabase SQL Editor.
-- =============================================================================

create extension if not exists pgcrypto;

-- 1. Core Tables
-- Note: Zero user email/Gmail columns are stored in shared room tables.

create table if not exists public.patients (
  id text primary key,
  full_name text not null,
  age integer,
  target_dry_weight_kg numeric(5, 1) not null,
  pd_mode text not null check (pd_mode in ('CAPD', 'APD', 'HYBRID')),
  bp_target_sys integer not null default 130,
  bp_target_dia integer not null default 80,
  daily_fluid_limit_ml integer not null default 1000,
  disclaimer_accepted_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.patient_members (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null references public.patients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('OWNER', 'CAREGIVER', 'VIEWER')),
  display_name text not null,
  joined_at timestamptz not null default now(),
  unique (patient_id, user_id)
);

create table if not exists public.patient_invites (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null references public.patients(id) on delete cascade,
  code text not null unique,
  role text not null check (role in ('CAREGIVER', 'VIEWER')),
  max_uses integer,
  uses_count integer not null default 0,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.doctor_share_links (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null references public.patients(id) on delete cascade,
  token text not null unique,
  label text not null,
  expires_at timestamptz,
  revoked_at timestamptz,
  last_accessed_at timestamptz,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.schedule_slots (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  slot_type text not null check (slot_type in ('CAPD_EXCHANGE', 'APD_SESSION', 'BP_CHECK', 'WEIGHT_CHECK')),
  label text not null,
  scheduled_time text not null,
  reminder_enabled boolean not null default true,
  default_dextrose text,
  default_fill_ml integer,
  sort_order integer not null default 1,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.medications (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  name text not null,
  dosage text not null,
  category text not null check (category in ('BP', 'PHOSPHATE_BINDER', 'DIURETIC', 'SUPPLEMENT', 'OTHER')),
  instructions text,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.medication_dose_times (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  medication_id text not null references public.medications(id) on delete cascade,
  scheduled_time text not null,
  reminder_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.pd_logs (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  date_str text not null,
  slot_id text,
  modality text not null check (modality in ('CAPD', 'APD')),
  solution_type text not null check (solution_type in ('1.5%', '2.5%', '4.25%', 'Icodextrin')),
  fill_volume_ml integer not null,
  drain_volume_ml integer not null,
  ultrafiltration_ml integer not null,
  fill_started_at timestamptz not null,
  drain_started_at timestamptz not null,
  drain_ended_at timestamptz not null,
  apd_cycles_count integer,
  apd_last_fill_ml integer,
  effluent_clarity text not null check (effluent_clarity in ('Clear', 'Cloudy', 'Fibrin', 'Blood-tinged')),
  exit_site_status text not null check (exit_site_status in ('Normal', 'Redness', 'Discharge', 'Pain')),
  notes text,
  logged_by_user_id uuid references auth.users(id) on delete set null,
  logged_by_name text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Prevent two caregivers from accidentally creating duplicate logs for the same scheduled slot on the same day
create unique index if not exists pd_logs_unique_slot_day
  on public.pd_logs (patient_id, date_str, slot_id)
  where slot_id is not null and deleted_at is null;

create table if not exists public.vital_logs (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  date_str text not null,
  recorded_at timestamptz not null,
  systolic integer,
  diastolic integer,
  pulse integer,
  weight_kg numeric(5, 1),
  abdomen_state text check (abdomen_state in ('EMPTY_DRY', 'FULL_WET', 'PARTIAL')),
  bowel_movement text check (bowel_movement in ('Normal', 'Constipated', 'Loose', 'None')),
  temp_celsius numeric(4, 1),
  context_tag text not null,
  notes text,
  logged_by_user_id uuid references auth.users(id) on delete set null,
  logged_by_name text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.fluid_logs (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  date_str text not null,
  recorded_at timestamptz not null,
  direction text not null check (direction in ('INTAKE', 'URINE_OUTPUT')),
  volume_ml integer not null,
  category text not null,
  logged_by_user_id uuid references auth.users(id) on delete set null,
  logged_by_name text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.medication_logs (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  date_str text not null,
  medication_id text not null,
  dose_time_id text not null,
  scheduled_for text not null,
  status text not null check (status in ('TAKEN', 'SKIPPED', 'DELAYED')),
  action_at timestamptz not null,
  skip_reason text,
  notes text,
  logged_by_user_id uuid references auth.users(id) on delete set null,
  logged_by_name text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Prevent two caregivers from accidentally double-logging the same scheduled dose on the same day
create unique index if not exists medication_logs_unique_dose_day
  on public.medication_logs (patient_id, date_str, dose_time_id)
  where deleted_at is null;

-- 2. Role Helper Functions (SECURITY DEFINER avoids recursive RLS lookups)

create or replace function public.is_patient_member(p_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.patient_members m
    join public.patients p on p.id = m.patient_id
    where m.patient_id = p_id
      and m.user_id = auth.uid()
      and p.deleted_at is null
  );
$$;

create or replace function public.is_patient_editor(p_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.patient_members m
    join public.patients p on p.id = m.patient_id
    where m.patient_id = p_id
      and m.user_id = auth.uid()
      and m.role in ('OWNER', 'CAREGIVER')
      and p.deleted_at is null
  );
$$;

create or replace function public.is_patient_owner(p_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.patient_members m
    where m.patient_id = p_id
      and m.user_id = auth.uid()
      and m.role = 'OWNER'
  );
$$;

-- 3. Enable Row Level Security (RLS)

alter table public.patients enable row level security;
alter table public.patient_members enable row level security;
alter table public.patient_invites enable row level security;
alter table public.doctor_share_links enable row level security;
alter table public.schedule_slots enable row level security;
alter table public.medications enable row level security;
alter table public.medication_dose_times enable row level security;
alter table public.pd_logs enable row level security;
alter table public.vital_logs enable row level security;
alter table public.fluid_logs enable row level security;
alter table public.medication_logs enable row level security;

-- Patients
drop policy if exists "patients_select" on public.patients;
create policy "patients_select" on public.patients
  for select to authenticated
  using (public.is_patient_member(id));

drop policy if exists "patients_update" on public.patients;
create policy "patients_update" on public.patients
  for update to authenticated
  using (public.is_patient_owner(id))
  with check (public.is_patient_owner(id));

drop policy if exists "patients_delete" on public.patients;
create policy "patients_delete" on public.patients
  for delete to authenticated
  using (public.is_patient_owner(id));

-- Patient Members
drop policy if exists "members_select" on public.patient_members;
create policy "members_select" on public.patient_members
  for select to authenticated
  using (public.is_patient_member(patient_id) or user_id = auth.uid());

drop policy if exists "members_delete" on public.patient_members;
create policy "members_delete" on public.patient_members
  for delete to authenticated
  using (
    (public.is_patient_owner(patient_id) and user_id <> auth.uid())
    or (user_id = auth.uid() and role <> 'OWNER')
  );

-- Invites & Doctor Links (Owner only)
drop policy if exists "invites_owner_all" on public.patient_invites;
create policy "invites_owner_all" on public.patient_invites
  for all to authenticated
  using (public.is_patient_owner(patient_id))
  with check (public.is_patient_owner(patient_id));

drop policy if exists "doctor_links_owner_all" on public.doctor_share_links;
create policy "doctor_links_owner_all" on public.doctor_share_links
  for all to authenticated
  using (public.is_patient_owner(patient_id))
  with check (public.is_patient_owner(patient_id));

-- Routine / Meds / Alarms (All members can read; ONLY OWNER can insert/update/delete)
drop policy if exists "slots_select" on public.schedule_slots;
create policy "slots_select" on public.schedule_slots
  for select to authenticated using (public.is_patient_member(patient_id));
drop policy if exists "slots_owner_write" on public.schedule_slots;
create policy "slots_owner_write" on public.schedule_slots
  for all to authenticated
  using (public.is_patient_owner(patient_id))
  with check (public.is_patient_owner(patient_id));

drop policy if exists "meds_select" on public.medications;
create policy "meds_select" on public.medications
  for select to authenticated using (public.is_patient_member(patient_id));
drop policy if exists "meds_owner_write" on public.medications;
create policy "meds_owner_write" on public.medications
  for all to authenticated
  using (public.is_patient_owner(patient_id))
  with check (public.is_patient_owner(patient_id));

drop policy if exists "dose_times_select" on public.medication_dose_times;
create policy "dose_times_select" on public.medication_dose_times
  for select to authenticated using (public.is_patient_member(patient_id));
drop policy if exists "dose_times_owner_write" on public.medication_dose_times;
create policy "dose_times_owner_write" on public.medication_dose_times
  for all to authenticated
  using (public.is_patient_owner(patient_id))
  with check (public.is_patient_owner(patient_id));

-- Clinical Logs (All members can read; OWNER & CAREGIVER can insert/update; VIEWER read-only)
drop policy if exists "pd_logs_select" on public.pd_logs;
create policy "pd_logs_select" on public.pd_logs
  for select to authenticated using (public.is_patient_member(patient_id));
drop policy if exists "pd_logs_editor_write" on public.pd_logs;
create policy "pd_logs_editor_write" on public.pd_logs
  for all to authenticated
  using (public.is_patient_editor(patient_id))
  with check (public.is_patient_editor(patient_id));

drop policy if exists "vital_logs_select" on public.vital_logs;
create policy "vital_logs_select" on public.vital_logs
  for select to authenticated using (public.is_patient_member(patient_id));
drop policy if exists "vital_logs_editor_write" on public.vital_logs;
create policy "vital_logs_editor_write" on public.vital_logs
  for all to authenticated
  using (public.is_patient_editor(patient_id))
  with check (public.is_patient_editor(patient_id));

drop policy if exists "fluid_logs_select" on public.fluid_logs;
create policy "fluid_logs_select" on public.fluid_logs
  for select to authenticated using (public.is_patient_member(patient_id));
drop policy if exists "fluid_logs_editor_write" on public.fluid_logs;
create policy "fluid_logs_editor_write" on public.fluid_logs
  for all to authenticated
  using (public.is_patient_editor(patient_id))
  with check (public.is_patient_editor(patient_id));

drop policy if exists "med_logs_select" on public.medication_logs;
create policy "med_logs_select" on public.medication_logs
  for select to authenticated using (public.is_patient_member(patient_id));
drop policy if exists "med_logs_editor_write" on public.medication_logs;
create policy "med_logs_editor_write" on public.medication_logs
  for all to authenticated
  using (public.is_patient_editor(patient_id))
  with check (public.is_patient_editor(patient_id));

-- 4. RPC Functions

-- Create a new Patient Room and automatically assign caller as OWNER
create or replace function public.create_patient_room(
  p_patient_id text,
  p_full_name text,
  p_age integer,
  p_target_dry_weight_kg numeric,
  p_pd_mode text,
  p_bp_target_sys integer,
  p_bp_target_dia integer,
  p_daily_fluid_limit_ml integer,
  p_owner_display_name text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.patients (
    id, full_name, age, target_dry_weight_kg, pd_mode,
    bp_target_sys, bp_target_dia, daily_fluid_limit_ml,
    disclaimer_accepted_at, created_by
  ) values (
    p_patient_id, trim(p_full_name), p_age, p_target_dry_weight_kg, p_pd_mode,
    coalesce(p_bp_target_sys, 130), coalesce(p_bp_target_dia, 80),
    coalesce(p_daily_fluid_limit_ml, 1000), now(), v_uid
  );

  insert into public.patient_members (
    patient_id, user_id, role, display_name
  ) values (
    p_patient_id, v_uid, 'OWNER', coalesce(nullif(trim(p_owner_display_name), ''), 'Primary Owner')
  );

  return p_patient_id;
end;
$$;

-- Owner creates a short unambiguous invite code (e.g. PD-7K9M2A) without exposing their Gmail
create or replace function public.create_caregiver_invite(
  p_patient_id text,
  p_role text default 'CAREGIVER',
  p_hours_valid integer default 24,
  p_max_uses integer default 5
)
returns table (id uuid, code text, role text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text := 'PD-';
  v_i integer;
  v_new_id uuid;
  v_exp timestamptz := now() + make_interval(hours => greatest(1, coalesce(p_hours_valid, 24)));
begin
  if v_uid is null or not public.is_patient_owner(p_patient_id) then
    raise exception 'Only the room owner can generate invite codes';
  end if;

  if p_role not in ('CAREGIVER', 'VIEWER') then
    raise exception 'Invalid invite role';
  end if;

  for v_i in 1..6 loop
    v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
  end loop;

  insert into public.patient_invites (
    patient_id, code, role, max_uses, expires_at, created_by
  ) values (
    p_patient_id, v_code, p_role, p_max_uses, v_exp, v_uid
  )
  returning patient_invites.id into v_new_id;

  return query select v_new_id, v_code, p_role, v_exp;
end;
$$;

-- Any signed-in user redeems an invite code to join the room with the code's role
create or replace function public.redeem_caregiver_invite(
  p_code text,
  p_display_name text
)
returns table (patient_id text, patient_name text, role text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.patient_invites%rowtype;
  v_patient_name text;
  v_existing_role text;
begin
  if v_uid is null then
    raise exception 'Please sign in before joining a care room';
  end if;

  select * into v_inv
  from public.patient_invites
  where upper(trim(code)) = upper(trim(p_code))
    and revoked_at is null
    and expires_at > now()
    and (max_uses is null or uses_count < max_uses)
  limit 1;

  if v_inv.id is null then
    raise exception 'Invite code is invalid, expired, or revoked';
  end if;

  select p.full_name into v_patient_name
  from public.patients p
  where p.id = v_inv.patient_id and p.deleted_at is null;

  if v_patient_name is null then
    raise exception 'Patient room no longer exists';
  end if;

  select m.role into v_existing_role
  from public.patient_members m
  where m.patient_id = v_inv.patient_id and m.user_id = v_uid;

  if v_existing_role is null then
    insert into public.patient_members (patient_id, user_id, role, display_name)
    values (
      v_inv.patient_id,
      v_uid,
      v_inv.role,
      coalesce(nullif(trim(p_display_name), ''), 'Family Member')
    );
    update public.patient_invites
    set uses_count = uses_count + 1
    where id = v_inv.id;
    v_existing_role := v_inv.role;
  end if;

  return query select v_inv.patient_id, v_patient_name, v_existing_role;
end;
$$;

-- Owner creates a revocable, no-login read-only doctor share link
create or replace function public.create_doctor_share_link(
  p_patient_id text,
  p_label text default 'Nephrologist Review',
  p_days_valid integer default 30
)
returns table (id uuid, token text, label text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_token text := encode(gen_random_bytes(24), 'hex');
  v_exp timestamptz;
  v_new_id uuid;
begin
  if v_uid is null or not public.is_patient_owner(p_patient_id) then
    raise exception 'Only the room owner can generate doctor share links';
  end if;

  if p_days_valid is not null and p_days_valid > 0 then
    v_exp := now() + make_interval(days => p_days_valid);
  else
    v_exp := null;
  end if;

  insert into public.doctor_share_links (
    patient_id, token, label, expires_at, created_by
  ) values (
    p_patient_id, v_token, coalesce(nullif(trim(p_label), ''), 'Doctor Review'), v_exp, v_uid
  )
  returning doctor_share_links.id into v_new_id;

  return query select v_new_id, v_token, coalesce(nullif(trim(p_label), ''), 'Doctor Review'), v_exp;
end;
$$;

-- Public (no-login) read-only doctor report RPC validated strictly by unguessable token
create or replace function public.get_shared_doctor_report(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.doctor_share_links%rowtype;
  v_patient public.patients%rowtype;
begin
  select * into v_link
  from public.doctor_share_links
  where token = trim(p_token)
    and revoked_at is null
    and (expires_at is null or expires_at > now())
  limit 1;

  if v_link.id is null then
    raise exception 'This doctor report link is invalid, expired, or revoked';
  end if;

  select * into v_patient
  from public.patients
  where id = v_link.patient_id and deleted_at is null;

  if v_patient.id is null then
    raise exception 'Patient record is no longer available';
  end if;

  update public.doctor_share_links
  set last_accessed_at = now()
  where id = v_link.id;

  return jsonb_build_object(
    'shareLabel', v_link.label,
    'expiresAt', v_link.expires_at,
    'patient', jsonb_build_object(
      'id', v_patient.id,
      'fullName', v_patient.full_name,
      'age', v_patient.age,
      'targetDryWeightKg', v_patient.target_dry_weight_kg,
      'pdMode', v_patient.pd_mode,
      'bpTargetSys', v_patient.bp_target_sys,
      'bpTargetDia', v_patient.bp_target_dia,
      'dailyFluidLimitMl', v_patient.daily_fluid_limit_ml
    ),
    'medications', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'patientId', m.patient_id,
        'name', m.name,
        'dosage', m.dosage,
        'category', m.category,
        'instructions', m.instructions,
        'isActive', m.is_active
      ))
      from public.medications m
      where m.patient_id = v_patient.id and m.deleted_at is null
    ), '[]'::jsonb),
    'medicationDoseTimes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', dt.id,
        'patientId', dt.patient_id,
        'medicationId', dt.medication_id,
        'scheduledTime', dt.scheduled_time,
        'reminderEnabled', dt.reminder_enabled
      ))
      from public.medication_dose_times dt
      where dt.patient_id = v_patient.id and dt.deleted_at is null
    ), '[]'::jsonb),
    'pdLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pl.id,
        'patientId', pl.patient_id,
        'dateStr', pl.date_str,
        'slotId', pl.slot_id,
        'modality', pl.modality,
        'solutionType', pl.solution_type,
        'fillVolumeMl', pl.fill_volume_ml,
        'drainVolumeMl', pl.drain_volume_ml,
        'ultrafiltrationMl', pl.ultrafiltration_ml,
        'fillStartedAt', pl.fill_started_at,
        'drainStartedAt', pl.drain_started_at,
        'drainEndedAt', pl.drain_ended_at,
        'apdCyclesCount', pl.apd_cycles_count,
        'apdLastFillMl', pl.apd_last_fill_ml,
        'effluentClarity', pl.effluent_clarity,
        'exitSiteStatus', pl.exit_site_status,
        'notes', pl.notes
      ))
      from public.pd_logs pl
      where pl.patient_id = v_patient.id and pl.deleted_at is null
    ), '[]'::jsonb),
    'vitalLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', vl.id,
        'patientId', vl.patient_id,
        'dateStr', vl.date_str,
        'recordedAt', vl.recorded_at,
        'systolic', vl.systolic,
        'diastolic', vl.diastolic,
        'pulse', vl.pulse,
        'weightKg', vl.weight_kg,
        'abdomenState', vl.abdomen_state,
        'bowelMovement', vl.bowel_movement,
        'tempCelsius', vl.temp_celsius,
        'contextTag', vl.context_tag,
        'notes', vl.notes
      ))
      from public.vital_logs vl
      where vl.patient_id = v_patient.id and vl.deleted_at is null
    ), '[]'::jsonb),
    'fluidLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', fl.id,
        'patientId', fl.patient_id,
        'dateStr', fl.date_str,
        'recordedAt', fl.recorded_at,
        'direction', fl.direction,
        'volumeMl', fl.volume_ml,
        'category', fl.category
      ))
      from public.fluid_logs fl
      where fl.patient_id = v_patient.id and fl.deleted_at is null
    ), '[]'::jsonb),
    'medicationLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ml.id,
        'patientId', ml.patient_id,
        'dateStr', ml.date_str,
        'medicationId', ml.medication_id,
        'doseTimeId', ml.dose_time_id,
        'scheduledFor', ml.scheduled_for,
        'status', ml.status,
        'actionAt', ml.action_at,
        'skipReason', ml.skip_reason,
        'notes', ml.notes
      ))
      from public.medication_logs ml
      where ml.patient_id = v_patient.id and ml.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

-- Google Play Mandatory Account Deletion RPC
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Delete patients where this user is the sole OWNER
  delete from public.patients p
  where exists (
    select 1 from public.patient_members m
    where m.patient_id = p.id and m.user_id = v_uid and m.role = 'OWNER'
  )
  and not exists (
    select 1 from public.patient_members m2
    where m2.patient_id = p.id and m2.user_id <> v_uid and m2.role = 'OWNER'
  );

  -- Remove all remaining memberships and delete the auth user
  delete from public.patient_members where user_id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

grant execute on function public.create_patient_room(text, text, integer, numeric, text, integer, integer, integer, text) to authenticated;
grant execute on function public.create_caregiver_invite(text, text, integer, integer) to authenticated;
grant execute on function public.redeem_caregiver_invite(text, text) to authenticated;
grant execute on function public.create_doctor_share_link(text, text, integer) to authenticated;
grant execute on function public.get_shared_doctor_report(text) to anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- 5. Enable Realtime Sync across family phones
do $$
begin
  alter publication supabase_realtime add table public.patients;
  alter publication supabase_realtime add table public.patient_members;
  alter publication supabase_realtime add table public.schedule_slots;
  alter publication supabase_realtime add table public.medications;
  alter publication supabase_realtime add table public.medication_dose_times;
  alter publication supabase_realtime add table public.pd_logs;
  alter publication supabase_realtime add table public.vital_logs;
  alter publication supabase_realtime add table public.fluid_logs;
  alter publication supabase_realtime add table public.medication_logs;
exception
  when duplicate_object then null;
end $$;
