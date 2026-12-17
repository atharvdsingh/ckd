import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import type { ReportSummary } from "./clinical";
import { isNativePlatform } from "./native";
import type { PatientProfile } from "./types";

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function exportDoctorCsv(
  profile: PatientProfile,
  report: ReportSummary
): Promise<{ mode: "native_share" | "web_download"; fileName: string }> {
  const headers = [
    "Patient",
    "PD Mode",
    "Date",
    "BP AM",
    "BP PM",
    "Dry Weight (kg)",
    "Weight Delta vs Target (kg)",
    "Bowel Movement (BM)",
    "PD Exchanges",
    "Total PD UF (ml)",
    "Oral Fluid In (ml)",
    "Urine Output (ml)",
    "Net Fluid Balance (ml)",
    "Meds Taken",
    "Meds Scheduled",
    "Flags",
    "Notes",
  ];

  const rows = [...report.dailyRows]
    .reverse()
    .map((r) => [
      profile.fullName,
      profile.pdMode,
      r.dateStr,
      r.bpAmLabel,
      r.bpPmLabel,
      r.dryWeightKg ?? "",
      r.weightDeltaKg ?? "",
      r.bowelMovement,
      r.pdCount,
      r.pdUfMl,
      r.intakeMl,
      r.urineMl,
      r.netFluidMl,
      r.medTaken,
      r.medTotal,
      r.flagLabels.join(" | "),
      r.notes,
    ]);

  const csvContent = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ].join("\r\n");

  const slug =
    profile.fullName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "patient";
  const fileName = `pd-ledger-${slug}-${report.endDateStr}.csv`;

  if (isNativePlatform()) {
    const writeRes = await Filesystem.writeFile({
      path: fileName,
      data: csvContent,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: `${profile.fullName} — PD Ledger CSV`,
      url: writeRes.uri,
      dialogTitle: "Share CSV Ledger",
    });
    return { mode: "native_share", fileName };
  }

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return { mode: "web_download", fileName };
}
