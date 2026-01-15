/**
 * Shared document rendering layer.
 * DOCX and PDF share the same composer rules (fonts, spacing, headings).
 * PDF should not render raw chat text - use DocumentStructure instead.
 */

import {
  Document,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Packer,
  BorderStyle,
  Header,
  Footer,
  PageNumber,
  Tab,
  TabStopType,
  TabStopPosition,
} from 'docx';
import { jsPDF } from 'jspdf';
import { format } from 'date-fns';
import type { DocumentStructure, DocumentSection } from './document-structure';

// Shared style constants for consistent rendering
const STYLES = {
  fonts: {
    heading: 'helvetica',
    body: 'helvetica',
  },
  sizes: {
    title: 24,
    h1: 20,
    h2: 16,
    h3: 14,
    body: 11,
    bullet: 11,
    code: 10,
    footer: 9,
  },
  spacing: {
    afterTitle: 24,
    afterHeading: 12,
    afterParagraph: 8,
    afterBullet: 4,
    afterCode: 12,
    lineHeight: 1.4,
  },
  colors: {
    title: { r: 37, g: 99, b: 235 }, // Blue
    heading: { r: 31, g: 41, b: 55 }, // Dark gray
    body: { r: 55, g: 65, b: 81 }, // Medium gray
    bullet: { r: 55, g: 65, b: 81 },
    code: { r: 75, g: 85, b: 99 },
    muted: { r: 156, g: 163, b: 175 },
  },
  docxColors: {
    title: '2563eb',
    heading: '1f2937',
    body: '374151',
    muted: '9ca3af',
    border: 'e5e7eb',
  },
} as const;

/**
 * Compose a PDF document from a DocumentStructure.
 * Uses shared styling rules for consistent output.
 */
export function composePdf(structure: DocumentStructure): jsPDF {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 25;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - margin - 15) {
      doc.addPage();
      y = margin;
    }
  };

  const setColor = (color: { r: number; g: number; b: number }) => {
    doc.setTextColor(color.r, color.g, color.b);
  };

  // Title
  doc.setFont(STYLES.fonts.heading, 'bold');
  doc.setFontSize(STYLES.sizes.title);
  setColor(STYLES.colors.title);
  const titleLines = doc.splitTextToSize(structure.title, maxWidth);
  checkPageBreak(titleLines.length * 10 + STYLES.spacing.afterTitle);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 10;

  // Decorative underline
  doc.setDrawColor(STYLES.colors.title.r, STYLES.colors.title.g, STYLES.colors.title.b);
  doc.setLineWidth(0.8);
  doc.line(margin, y, margin + Math.min(80, maxWidth * 0.4), y);
  y += STYLES.spacing.afterTitle;

  // Date
  doc.setFont(STYLES.fonts.body, 'italic');
  doc.setFontSize(STYLES.sizes.footer);
  setColor(STYLES.colors.muted);
  doc.text(format(structure.metadata.generatedAt, 'MMMM d, yyyy'), margin, y);
  y += 12;

  // Sections
  for (const section of structure.sections) {
    switch (section.type) {
      case 'heading': {
        const fontSize =
          section.level === 1
            ? STYLES.sizes.h1
            : section.level === 2
              ? STYLES.sizes.h2
              : STYLES.sizes.h3;

        checkPageBreak(fontSize + STYLES.spacing.afterHeading + 10);

        doc.setFont(STYLES.fonts.heading, 'bold');
        doc.setFontSize(fontSize);
        setColor(STYLES.colors.heading);
        const headingLines = doc.splitTextToSize(section.content, maxWidth);
        doc.text(headingLines, margin, y);
        y += headingLines.length * (fontSize * 0.4) + STYLES.spacing.afterHeading;
        break;
      }

      case 'paragraph': {
        doc.setFont(STYLES.fonts.body, 'normal');
        doc.setFontSize(STYLES.sizes.body);
        setColor(STYLES.colors.body);
        const paraLines = doc.splitTextToSize(section.content, maxWidth);

        for (const line of paraLines) {
          checkPageBreak(6);
          doc.text(line, margin, y);
          y += 5;
        }
        y += STYLES.spacing.afterParagraph;
        break;
      }

      case 'bullets':
      case 'numbered-list': {
        doc.setFont(STYLES.fonts.body, 'normal');
        doc.setFontSize(STYLES.sizes.bullet);
        setColor(STYLES.colors.bullet);

        for (let i = 0; i < (section.items?.length || 0); i++) {
          const prefix = section.type === 'bullets' ? '•' : `${i + 1}.`;
          const itemText = `${prefix}  ${section.items![i]}`;
          const itemLines = doc.splitTextToSize(itemText, maxWidth - 10);

          for (let j = 0; j < itemLines.length; j++) {
            checkPageBreak(6);
            doc.text(itemLines[j], margin + (j === 0 ? 5 : 12), y);
            y += 5;
          }
          y += STYLES.spacing.afterBullet;
        }
        y += 4; // Extra space after list
        break;
      }

      case 'code-block': {
        doc.setFont('courier', 'normal');
        doc.setFontSize(STYLES.sizes.code);
        setColor(STYLES.colors.code);

        // Light background for code
        const codeLines = section.content.split('\n');
        const codeHeight = codeLines.length * 4.5 + 8;
        checkPageBreak(codeHeight);

        doc.setFillColor(248, 250, 252);
        doc.rect(margin - 2, y - 4, maxWidth + 4, codeHeight, 'F');

        for (const codeLine of codeLines) {
          doc.text(codeLine.slice(0, 80), margin, y); // Truncate long lines
          y += 4.5;
        }
        y += STYLES.spacing.afterCode;

        // Reset font
        doc.setFont(STYLES.fonts.body, 'normal');
        break;
      }
    }
  }

  // Add page numbers to all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont(STYLES.fonts.body, 'normal');
    doc.setFontSize(STYLES.sizes.footer);
    setColor(STYLES.colors.muted);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
  }

  return doc;
}

/**
 * Compose a DOCX document from a DocumentStructure.
 * Uses shared styling rules for consistent output.
 */
export async function composeDocx(structure: DocumentStructure): Promise<Blob> {
  const children: Paragraph[] = [];
  const reportDate = format(structure.metadata.generatedAt, 'MMMM d, yyyy');

  // Title
  children.push(
    new Paragraph({
      children: [
        new TextRun({
          text: structure.title,
          bold: true,
          size: STYLES.sizes.title * 2, // DOCX uses half-points
          color: STYLES.docxColors.title,
        }),
      ],
      alignment: AlignmentType.LEFT,
      spacing: { after: 120 },
    }),
    // Decorative underline
    new Paragraph({
      border: {
        bottom: {
          color: STYLES.docxColors.title,
          size: 12,
          style: BorderStyle.SINGLE,
          space: 1,
        },
      },
      spacing: { after: 200 },
    }),
    // Date
    new Paragraph({
      children: [
        new TextRun({
          text: reportDate,
          size: 20,
          color: STYLES.docxColors.muted,
          italics: true,
        }),
      ],
      spacing: { after: 400 },
    })
  );

  // Sections
  for (const section of structure.sections) {
    switch (section.type) {
      case 'heading': {
        const level =
          section.level === 1
            ? HeadingLevel.HEADING_1
            : section.level === 2
              ? HeadingLevel.HEADING_2
              : HeadingLevel.HEADING_3;

        const fontSize =
          section.level === 1
            ? STYLES.sizes.h1 * 2
            : section.level === 2
              ? STYLES.sizes.h2 * 2
              : STYLES.sizes.h3 * 2;

        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: section.content,
                bold: true,
                size: fontSize,
                color: STYLES.docxColors.heading,
              }),
            ],
            heading: level,
            spacing: { before: 300, after: STYLES.spacing.afterHeading * 20 },
          })
        );
        break;
      }

      case 'paragraph': {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: section.content,
                size: STYLES.sizes.body * 2,
                color: STYLES.docxColors.body,
              }),
            ],
            spacing: { after: STYLES.spacing.afterParagraph * 20, line: 340 },
          })
        );
        break;
      }

      case 'bullets': {
        for (const item of section.items || []) {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: item,
                  size: STYLES.sizes.bullet * 2,
                  color: STYLES.docxColors.body,
                }),
              ],
              bullet: { level: 0 },
              spacing: { after: STYLES.spacing.afterBullet * 20 },
            })
          );
        }
        break;
      }

      case 'numbered-list': {
        for (let i = 0; i < (section.items?.length || 0); i++) {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: `${i + 1}. ${section.items![i]}`,
                  size: STYLES.sizes.bullet * 2,
                  color: STYLES.docxColors.body,
                }),
              ],
              spacing: { after: STYLES.spacing.afterBullet * 20 },
              indent: { left: 360 },
            })
          );
        }
        break;
      }

      case 'code-block': {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: section.content,
                size: STYLES.sizes.code * 2,
                font: 'Courier New',
              }),
            ],
            spacing: { before: 100, after: STYLES.spacing.afterCode * 20 },
            shading: { fill: 'f8fafc' },
          })
        );
        break;
      }
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: structure.title.slice(0, 40),
                    size: 18,
                    color: STYLES.docxColors.muted,
                  }),
                  new TextRun({ children: [new Tab()] }),
                  new TextRun({
                    text: reportDate,
                    size: 18,
                    color: STYLES.docxColors.muted,
                  }),
                ],
                tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: 'Page ', size: 18, color: STYLES.docxColors.muted }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 18,
                    color: STYLES.docxColors.muted,
                  }),
                  new TextRun({ text: ' of ', size: 18, color: STYLES.docxColors.muted }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 18,
                    color: STYLES.docxColors.muted,
                  }),
                ],
                alignment: AlignmentType.CENTER,
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

/**
 * Generate a clean filename from document structure.
 * No timestamps, no model names - just human-readable titles.
 */
export function generateCleanFilename(structure: DocumentStructure, extension: 'pdf' | 'docx'): string {
  let title = structure.title;
  
  // 1. Remove parenthetical content that might truncate poorly
  title = title.replace(/\([^)]*$/g, ''); // Remove unclosed parens
  title = title.replace(/\([^)]{30,}\)/g, ''); // Remove long parentheticals
  
  // 2. Remove special characters but preserve spaces for now
  title = title
    .replace(/[<>:"/\\|?*()[\]{}]/g, '') // Remove all special chars
    .replace(/[^\w\s-]/g, '') // Keep only word chars, spaces, hyphens
    .trim();
  
  // 3. Convert to title case for human readability
  title = title
    .split(/\s+/)
    .filter(word => word.length > 0)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
  
  // 4. Truncate at word boundary (max 50 chars)
  if (title.length > 50) {
    const words = title.split(' ');
    let result = '';
    for (const word of words) {
      if ((result + ' ' + word).trim().length <= 50) {
        result = (result + ' ' + word).trim();
      } else {
        break;
      }
    }
    title = result || title.slice(0, 50);
  }
  
  // 5. Fallback if empty
  if (!title || title.length < 3) {
    title = 'Document';
  }
  
  return `${title}.${extension}`;
}
