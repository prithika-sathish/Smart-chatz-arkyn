import { useState } from 'react';
import { Download, FileText, FileType, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { Document, Packer, Paragraph, TextRun, AlignmentType, BorderStyle, PageNumber, Header, Footer, Tab, TabStopType, TabStopPosition } from 'docx';
import { jsPDF } from 'jspdf';
import { getModelById } from '@/lib/models';
import { format } from 'date-fns';

interface MessageExportProps {
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  createdAt: string;
  className?: string;
}

// Clean content and optionally remove AI greeting patterns
const cleanContent = (text: string, removeGreetings = false): string => {
  let cleaned = text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`{3}[\s\S]*?`{3}/g, (match) => match.replace(/`{3}\w*\n?/g, '').trim())
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  
  if (removeGreetings) {
    cleaned = cleaned
      .replace(/^(Hey there!?|Hi there!?|Hello!?|Hey!?)\s*/i, '')
      .replace(/^(I've|I have) (gone through|reviewed|analyzed|looked at|examined).*?\.\s*/i, '')
      .replace(/^(Let me|Let's|I'll|Allow me to).*?(dive into|break down|analyze|explain|walk you through).*?\.\s*/i, '')
      .replace(/^(Sure!?|Of course!?|Absolutely!?|Certainly!?)\s*/i, '')
      .replace(/^(Great question!?|Good question!?)\s*/i, '')
      .trim();
  }
  
  return cleaned;
};

export const MessageExport = ({ role, content, model, createdAt, className }: MessageExportProps) => {
  const [isExporting, setIsExporting] = useState(false);
  const modelInfo = model ? getModelById(model) : null;
  const timestamp = format(new Date(createdAt), 'MMMM d, yyyy h:mm a');
  const dateStr = format(new Date(createdAt), 'yyyy-MM-dd-HHmm');

  const exportAsDocx = async () => {
    setIsExporting(true);
    try {
      const isAssistant = role === 'assistant';
      const sectionTitle = isAssistant ? 'AI Analysis' : 'Query';
      const processedContent = isAssistant ? cleanContent(content, true) : cleanContent(content);

      const children: Paragraph[] = [
        // Title
        new Paragraph({
          children: [
            new TextRun({
              text: sectionTitle.toUpperCase(),
              bold: true,
              size: 32,
              color: isAssistant ? '2563eb' : '1f2937',
            }),
          ],
          alignment: AlignmentType.LEFT,
          spacing: { after: 200 },
        }),
        // Timestamp
        new Paragraph({
          children: [
            new TextRun({
              text: timestamp,
              size: 20,
              color: '6b7280',
              italics: true,
            }),
          ],
          spacing: { after: 100 },
        }),
      ];

      // Model info for assistant
      if (isAssistant && modelInfo) {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: `Model: ${modelInfo.name}`,
                size: 20,
                color: '6b7280',
                italics: true,
              }),
            ],
            spacing: { after: 300 },
          })
        );
      }

      // Divider
      children.push(
        new Paragraph({
          border: {
            bottom: { color: 'e5e7eb', size: 6, style: BorderStyle.SINGLE, space: 8 },
          },
          spacing: { after: 400 },
        })
      );

      // Content paragraphs
      processedContent.split('\n').filter(line => line.trim()).forEach(line => {
        const isBullet = line.startsWith('• ');
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: line,
                size: 22,
                color: '374151',
              }),
            ],
            spacing: { after: 140, line: 360 },
            indent: isBullet ? { left: 720 } : undefined,
          })
        );
      });

      // Disclaimer for AI content
      if (isAssistant) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: '' })],
            spacing: { before: 800 },
            border: {
              top: { color: 'e5e7eb', size: 6, style: BorderStyle.SINGLE, space: 8 },
            },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'This content was generated using AI. Please verify critical information independently.',
                size: 18,
                color: '9ca3af',
                italics: true,
              }),
            ],
            alignment: AlignmentType.CENTER,
          })
        );
      }

      const doc = new Document({
        sections: [{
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
                      text: sectionTitle,
                      size: 18,
                      color: '9ca3af',
                    }),
                    new TextRun({ children: [new Tab()] }),
                    new TextRun({
                      text: format(new Date(createdAt), 'MMM d, yyyy'),
                      size: 18,
                      color: '9ca3af',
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
                    new TextRun({ text: 'Page ', size: 18, color: '9ca3af' }),
                    new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '9ca3af' }),
                    new TextRun({ text: ' of ', size: 18, color: '9ca3af' }),
                    new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 18, color: '9ca3af' }),
                  ],
                  alignment: AlignmentType.CENTER,
                }),
              ],
            }),
          },
          children,
        }],
      });

      const blob = await Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sectionTitle.toLowerCase().replace(' ', '-')}-${dateStr}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Exported as DOCX');
    } catch (error) {
      console.error('DOCX export error:', error);
      toast.error('Failed to export as DOCX');
    } finally {
      setIsExporting(false);
    }
  };

  const exportAsPdf = async () => {
    setIsExporting(true);
    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 25;
      const maxWidth = pageWidth - margin * 2;
      
      const isAssistant = role === 'assistant';
      const sectionTitle = isAssistant ? 'AI ANALYSIS' : 'QUERY';
      const processedContent = isAssistant ? cleanContent(content, true) : cleanContent(content);

      let y = margin;

      // Title
      pdf.setFontSize(18);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(isAssistant ? 37 : 31, isAssistant ? 99 : 41, isAssistant ? 235 : 55);
      pdf.text(sectionTitle, margin, y);
      y += 10;

      // Timestamp
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'italic');
      pdf.setTextColor(107, 114, 128);
      pdf.text(timestamp, margin, y);
      y += 6;

      // Model info
      if (isAssistant && modelInfo) {
        pdf.text(`Model: ${modelInfo.name}`, margin, y);
        y += 6;
      }

      y += 2;
      pdf.setDrawColor(229, 231, 235);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 12;

      // Content
      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(55, 65, 81);
      
      const lines = pdf.splitTextToSize(processedContent, maxWidth);
      
      lines.forEach((line: string) => {
        if (y > pageHeight - margin - 20) {
          pdf.addPage();
          y = margin;
        }
        pdf.text(line, margin, y);
        y += 6;
      });

      // Disclaimer for AI content
      if (isAssistant) {
        if (y > pageHeight - 35) {
          pdf.addPage();
          y = margin;
        }
        y += 10;
        pdf.setDrawColor(229, 231, 235);
        pdf.line(margin, y, pageWidth - margin, y);
        y += 8;
        pdf.setFontSize(9);
        pdf.setFont('helvetica', 'italic');
        pdf.setTextColor(156, 163, 175);
        pdf.text('This content was generated using AI. Please verify critical information independently.', pageWidth / 2, y, { align: 'center' });
      }

      // Add page numbers
      const totalPages = pdf.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        pdf.setPage(i);
        pdf.setFontSize(9);
        pdf.setTextColor(156, 163, 175);
        pdf.text(`Page ${i} of ${totalPages}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
        
        // Header
        pdf.text(isAssistant ? 'AI Analysis' : 'Query', margin, 15);
        pdf.text(format(new Date(createdAt), 'MMM d, yyyy'), pageWidth - margin, 15, { align: 'right' });
        pdf.setDrawColor(229, 231, 235);
        pdf.setLineWidth(0.2);
        pdf.line(margin, 18, pageWidth - margin, 18);
      }

      pdf.save(`${sectionTitle.toLowerCase().replace(' ', '-')}-${dateStr}.pdf`);
      toast.success('Exported as PDF');
    } catch (error) {
      console.error('PDF export error:', error);
      toast.error('Failed to export as PDF');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={`h-7 px-2 text-xs rounded-lg ${className}`}
          disabled={isExporting}
        >
          {isExporting ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <>
              <Download className="h-3 w-3 mr-1" />
              Save
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="glass-glossy-sm rounded-xl min-w-[140px]">
        <DropdownMenuItem onClick={exportAsDocx} disabled={isExporting}>
          <FileType className="h-3.5 w-3.5 mr-2" />
          <span className="text-xs">Word (.docx)</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={exportAsPdf} disabled={isExporting}>
          <FileText className="h-3.5 w-3.5 mr-2" />
          <span className="text-xs">PDF (.pdf)</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
