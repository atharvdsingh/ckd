import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  formatSignedNumber,
  hhmmToDisplay,
  type ReportSummary,
} from "./clinical";
import { isNativePlatform } from "./native";
import type { PatientProfile } from "./types";

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: {
    finalY: number;
  };
};

function sanitizeFileSlug(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "patient"
  );
}

export async function exportAndShareDoctorPdf(
  profile: PatientProfile,
  report: ReportSummary
): Promise<{ mode: "native_share" | "web_download"; fileName: string }> {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  }) as JsPdfWithAutoTable;

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  let cursorY = 14;

  // Header Banner
  doc.setFillColor(15, 118, 110); // Teal-700
  doc.rect(0, 0, pageWidth, 28, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("CKD STAGE 5 & PERITONEAL DIALYSIS CLINICAL REPORT", margin, 12);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(
    `Report Period: ${report.startDateStr} to ${report.endDateStr} (${report.daysCount} days)   |   Generated: ${new Date().toLocaleDateString("en-US")}`,
    margin,
    20
  );

  cursorY = 34;

  // Patient Profile Summary Box
  doc.setFillColor(241, 245, 249); // Slate-100
  doc.setDrawColor(203, 213, 225); // Slate-300
  doc.roundedRect(margin, cursorY, pageWidth - margin * 2, 22, 2, 2, "FD");

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  const ageText = profile.age ? `, Age ${profile.age}` : "";
  doc.text(`Patient: ${profile.fullName}${ageText}`, margin + 4, cursorY + 7);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `PD Modality: ${profile.pdMode}   |   Target Dry Weight: ${profile.targetDryWeightKg.toFixed(1)} kg   |   BP Target: <${profile.bpTargetSys}/${profile.bpTargetDia} mmHg   |   Oral Fluid Limit: ${profile.dailyFluidLimitMl} ml/day`,
    margin + 4,
    cursorY + 15
  );

  cursorY += 28;

  // Executive KPIs Table
  const { kpis } = report;
  const bpAvgText =
    kpis.avgSys !== null && kpis.avgDia !== null
      ? `${kpis.avgSys}/${kpis.avgDia} mmHg (Range: ${kpis.minSys}-${kpis.maxSys} / ${kpis.minDia}-${kpis.maxDia})`
      : "No BP logged";

  const wtAvgText =
    kpis.avgDryWeightKg !== null
      ? `${kpis.avgDryWeightKg.toFixed(1)} kg (Avg vs Target: ${kpis.avgWeightDeltaKg !== null ? formatSignedNumber(kpis.avgWeightDeltaKg, " kg") : "-"})`
      : "No Dry Weight logged";

  const ufAvgText =
    kpis.avgDailyUfMl !== null
      ? `${formatSignedNumber(kpis.avgDailyUfMl, " ml/day")} (Total: ${formatSignedNumber(kpis.totalUfMl, " ml")} over ${kpis.daysWithPd}d)`
      : "No PD exchanges logged";

  const fluidAvgText = `In: ${kpis.avgIntakeMl} ml/d | Urine: ${kpis.avgUrineMl} ml/d | Net Bal: ${formatSignedNumber(kpis.avgNetFluidMl, " ml/d")}`;

  const medAdhText =
    kpis.overallMedAdherencePct !== null
      ? `${kpis.overallMedAdherencePct}% (${kpis.totalTakenDoses}/${kpis.totalScheduledDoses} taken, ${kpis.totalSkippedDoses} skipped)`
      : "No scheduled doses";

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: "grid",
    head: [["Executive Clinical Summary", "Observed Period Metrics"]],
    body: [
      ["Average Blood Pressure", bpAvgText],
      ["Dry Weight (Empty Abdomen)", wtAvgText],
      ["Peritoneal Dialysis UF", ufAvgText],
      ["24h Fluid Balance Avg", fluidAvgText],
      ["Medication Adherence", medAdhText],
    ],
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontSize: 9.5,
      fontStyle: "bold",
    },
    bodyStyles: {
      fontSize: 8.8,
      textColor: [15, 23, 42],
      cellPadding: 2.5,
    },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 58, fillColor: [248, 250, 252] },
    },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 45) + 6;

  // Clinical Red Flags Box
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Clinical Red Flags & Auto-Alerts", margin, cursorY);
  cursorY += 3;

  if (report.alerts.length === 0) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      theme: "plain",
      body: [["No critical effluent, exit-site, BP, or negative UF alerts flagged in this period."]],
      bodyStyles: {
        fillColor: [240, 253, 250],
        textColor: [15, 118, 110],
        fontSize: 8.8,
        cellPadding: 3,
      },
    });
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      theme: "grid",
      head: [["Severity", "Flagged Clinical Event", "Details"]],
      body: report.alerts.map((a) => [
        a.severity === "critical" ? "CRITICAL" : "WARNING",
        a.title,
        a.detail,
      ]),
      headStyles: {
        fillColor: [185, 28, 28],
        textColor: [255, 255, 255],
        fontSize: 8.5,
      },
      bodyStyles: {
        fontSize: 8.3,
        textColor: [15, 23, 42],
        cellPadding: 2.2,
      },
      columnStyles: {
        0: { cellWidth: 22, fontStyle: "bold" },
        1: { cellWidth: 55, fontStyle: "bold" },
      },
    });
  }

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 20) + 7;

  // Section 1: Medication Adherence & Skipped Reasons
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Medication Adherence & Skipped Dose Log", margin, cursorY);
  cursorY += 3;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: "striped",
    head: [["Medication", "Category", "Taken / Sched", "Adherence", "Skipped Dates & Reasons"]],
    body:
      report.medicationBreakdown.length > 0
        ? report.medicationBreakdown.map((m) => {
            const skipText =
              m.skippedDetails.length === 0
                ? "None"
                : m.skippedDetails
                    .map(
                      (s) =>
                        `${s.dateStr} ${hhmmToDisplay(s.scheduledFor)}: ${s.skipReason}${
                          s.notes ? ` (${s.notes})` : ""
                        }`
                    )
                    .join("; ");
            return [
              `${m.name} ${m.dosage}`,
              m.category.replace("_", " "),
              `${m.takenCount}/${m.scheduledCount}`,
              `${m.adherencePct}%`,
              skipText,
            ];
          })
        : [["No medications configured", "-", "-", "-", "-"]],
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontSize: 8.5,
    },
    bodyStyles: {
      fontSize: 8.2,
      textColor: [15, 23, 42],
      cellPadding: 2.2,
    },
    columnStyles: {
      0: { cellWidth: 38, fontStyle: "bold" },
      1: { cellWidth: 26 },
      2: { cellWidth: 22, halign: "center" },
      3: { cellWidth: 18, halign: "center" },
    },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 25) + 7;

  // Section 2: Daily Clinical Ledger
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Daily Clinical Ledger", margin, cursorY);
  cursorY += 3;

  const ledgerRows = [...report.dailyRows]
    .reverse()
    .map((row) => [
      row.dateStr,
      row.bpAmLabel,
      row.bpPmLabel,
      row.dryWeightKg !== null
        ? `${row.dryWeightKg.toFixed(1)}${row.weightDeltaKg !== null ? ` (${formatSignedNumber(row.weightDeltaKg)})` : ""}`
        : "-",
      row.bowelMovement,
      row.pdSummary,
      `${row.intakeMl}/${row.urineMl}`,
      formatSignedNumber(row.netFluidMl, " ml"),
      `${row.medTaken}/${row.medTotal}`,
      [...row.flagLabels, row.notes].filter(Boolean).join(" | ") || "-",
    ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: "grid",
    head: [
      [
        "Date",
        "BP AM",
        "BP PM",
        "Dry Wt",
        "BM",
        "PD & UF",
        "In/Urine",
        "Net Bal",
        "Meds",
        "Flags / Notes",
      ],
    ],
    body: ledgerRows,
    headStyles: {
      fillColor: [24, 24, 27],
      textColor: [255, 255, 255],
      fontSize: 7.5,
      cellPadding: 2,
    },
    bodyStyles: {
      fontSize: 7.3,
      textColor: [15, 23, 42],
      cellPadding: 1.8,
    },
    columnStyles: {
      0: { cellWidth: 19 },
      1: { cellWidth: 15 },
      2: { cellWidth: 15 },
      3: { cellWidth: 19 },
      4: { cellWidth: 15 },
      5: { cellWidth: 21 },
      6: { cellWidth: 17 },
      7: { cellWidth: 16 },
      8: { cellWidth: 12, halign: "center" },
    },
  });

  // Footer disclaimer + page numbers on all pages
  const totalPages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "Personal Care Journal for Nephrology Review - Not a diagnostic medical device. Always follow your PD clinic instructions.",
      margin,
      pageHeight - 8
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin - 18, pageHeight - 8);
  }

  const fileName = `pd-clinical-report-${sanitizeFileSlug(profile.fullName)}-${report.endDateStr}.pdf`;

  if (isNativePlatform()) {
    const dataUri = doc.output("datauristring");
    const base64Data = dataUri.split(",")[1] ?? "";
    const writeResult = await Filesystem.writeFile({
      path: fileName,
      data: base64Data,
      directory: Directory.Cache,
    });

    await Share.share({
      title: `${profile.fullName} — PD & BP Report`,
      text: `CKD5 & Peritoneal Dialysis report (${report.startDateStr} to ${report.endDateStr})`,
      url: writeResult.uri,
      dialogTitle: "Share Clinical Report with Doctor",
    });

    return { mode: "native_share", fileName };
  }

  doc.save(fileName);
  return { mode: "web_download", fileName };
}
