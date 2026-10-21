/** Client-side summary report export (PDF or DOCX). */
export type ReportDoc = { source: string; summary: string | null; tags: string[] | null; category: string | null };

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const baseName = (s: string) => s.replace(/[^\w.-]+/g, "_").slice(0, 60);

export async function exportPdf(doc: ReportDoc) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const width = pdf.internal.pageSize.getWidth() - 96;
  let y = 64;
  const write = (text: string, size: number, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    for (const line of pdf.splitTextToSize(text, width) as string[]) {
      if (y > 780) { pdf.addPage(); y = 64; }
      pdf.text(line, 48, y);
      y += size * 1.4;
    }
    y += 8;
  };
  write("Document report", 20, true);
  write(doc.source, 12, true);
  if (doc.category) write(`Category: ${doc.category}`, 11);
  if (doc.tags?.length) write(`Keywords: ${doc.tags.join(", ")}`, 11);
  write("Summary", 14, true);
  write(doc.summary || "No summary available.", 11);
  write("Built to support UN SDG 4: Quality Education.", 9);
  download(pdf.output("blob"), `${baseName(doc.source)}-report.pdf`);
}

export async function exportDocx(doc: ReportDoc) {
  const { Document, Packer, Paragraph, HeadingLevel, TextRun } = await import("docx");
  const file = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: "Document report", heading: HeadingLevel.TITLE }),
          new Paragraph({ text: doc.source, heading: HeadingLevel.HEADING_2 }),
          ...(doc.category ? [new Paragraph({ children: [new TextRun({ text: "Category: ", bold: true }), new TextRun(doc.category)] })] : []),
          ...(doc.tags?.length ? [new Paragraph({ children: [new TextRun({ text: "Keywords: ", bold: true }), new TextRun(doc.tags.join(", "))] })] : []),
          new Paragraph({ text: "Summary", heading: HeadingLevel.HEADING_2 }),
          new Paragraph(doc.summary || "No summary available."),
          new Paragraph({ children: [new TextRun({ text: "Built to support UN SDG 4: Quality Education.", italics: true, size: 18 })] }),
        ],
      },
    ],
  });
  download(await Packer.toBlob(file), `${baseName(doc.source)}-report.docx`);
}
