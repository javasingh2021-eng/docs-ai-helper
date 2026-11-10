/** Client-side summary report export (PDF or DOCX). */
export type ReportDoc = {
  source: string;
  summary: string | null;
  rich_summary?: string | null;
  section_summaries?: Array<{ title: string; summary: string }> | null;
  key_takeaways?: string[] | null;
  key_terms?: Array<{ term: string; definition: string }> | null;
  tags: string[] | null;
  category: string | null;
};

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const baseName = (s: string) => s.replace(/[^\w.-]+/g, "_").slice(0, 60);

export async function exportPdf(doc: ReportDoc) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 54;
  const contentWidth = pageWidth - margin * 2;
  const bottom = pageHeight - 58;
  let y = 60;

  const addPageIfNeeded = (height: number) => {
    if (y + height <= bottom) return;
    pdf.addPage();
    y = 58;
  };
  const writeParagraph = (text: string, size = 11, options: { bold?: boolean; color?: number } = {}) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    pdf.setFont("helvetica", options.bold ? "bold" : "normal");
    pdf.setFontSize(size);
    if (options.color !== undefined) pdf.setTextColor(options.color);
    else pdf.setTextColor(45);
    const lines = pdf.splitTextToSize(cleaned, contentWidth) as string[];
    const lineHeight = size * 1.35;
    const paragraphHeight = lines.length * lineHeight + 5;
    if (paragraphHeight < pageHeight - 116) addPageIfNeeded(paragraphHeight);
    for (const line of lines) {
      addPageIfNeeded(lineHeight);
      pdf.text(line, margin, y);
      y += lineHeight;
    }
    y += 5;
  };
  const writeHeading = (text: string, followingText = "") => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(11);
    const followingLines = followingText
      ? (pdf.splitTextToSize(followingText.trim(), contentWidth) as string[]).length
      : 1;
    addPageIfNeeded(34 + followingLines * 14.85 + 12);
    y += 8;
    writeParagraph(text, 14, { bold: true, color: 25 });
  };

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(21);
  pdf.setTextColor(25);
  const titleLines = pdf.splitTextToSize(doc.source, contentWidth) as string[];
  for (const line of titleLines) {
    addPageIfNeeded(29);
    pdf.text(line, margin, y);
    y += 29;
  }
  y += 4;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(105);
  pdf.text("DOCUMENT SUMMARY", margin, y);
  y += 22;

  if (doc.category) writeParagraph(`Category: ${doc.category}`, 10, { color: 75 });
  if (doc.tags?.length) writeParagraph(`Keywords: ${doc.tags.join(", ")}`, 10, { color: 75 });

  const overview = doc.rich_summary || doc.summary || "No summary available.";
  writeHeading("Overview", overview);
  writeParagraph(overview);

  if (doc.section_summaries?.length) {
    const firstSection = doc.section_summaries[0];
    writeHeading("Summary by section", firstSection ? `${firstSection.title}\n${firstSection.summary}` : "");
    for (const section of doc.section_summaries) {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11);
      const titleLines = pdf.splitTextToSize(section.title.trim(), contentWidth) as string[];
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(11);
      const summaryLines = pdf.splitTextToSize(section.summary.trim(), contentWidth) as string[];
      const sectionHeight = (titleLines.length + summaryLines.length) * 14.85 + 17;
      if (sectionHeight < pageHeight - 116) addPageIfNeeded(sectionHeight);
      writeParagraph(section.title, 11, { bold: true, color: 45 });
      writeParagraph(section.summary);
    }
  }

  if (doc.key_takeaways?.length) {
    writeHeading("Key takeaways", `${1}. ${doc.key_takeaways[0] ?? ""}`);
    doc.key_takeaways.forEach((takeaway, index) => writeParagraph(`${index + 1}. ${takeaway}`));
  }

  if (doc.key_terms?.length) {
    const firstTerm = doc.key_terms[0];
    writeHeading("Key terms", firstTerm ? `${firstTerm.term}: ${firstTerm.definition}` : "");
    for (const item of doc.key_terms) {
      writeParagraph(`${item.term}: ${item.definition}`);
    }
  }

  const pageCount = pdf.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page);
    pdf.setDrawColor(220);
    pdf.line(margin, pageHeight - 42, pageWidth - margin, pageHeight - 42);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(115);
    pdf.text("DocGround · Document summary", margin, pageHeight - 27);
    pdf.text(`${page} / ${pageCount}`, pageWidth - margin, pageHeight - 27, { align: "right" });
  }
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
