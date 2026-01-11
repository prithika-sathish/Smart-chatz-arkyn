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
import { Document, Packer, Paragraph, TextRun, HeadingLevel, BorderStyle, AlignmentType } from 'docx';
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

// Strip markdown formatting
const stripMarkdown = (text: string): string => {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`{3}[\s\S]*?`{3}/g, (match) => match.replace(/`{3}\w*\n?/g, '').trim())
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export const MessageExport = ({ role, content, model, createdAt, className }: MessageExportProps) => {
  const [isExporting, setIsExporting] = useState(false);
  const modelInfo = model ? getModelById(model) : null;
  const timestamp = format(new Date(createdAt), 'MMM d, yyyy h:mm a');

  const exportAsDocx = async () => {
    setIsExporting(true);
    try {
      const cleanContent = stripMarkdown(content);
      const speaker = role === 'user' ? 'You' : 'Assistant';
      const modelLabel = modelInfo ? ` (${modelInfo.name})` : '';

      const children: Paragraph[] = [
        // Header with speaker and time
        new Paragraph({
          children: [
            new TextRun({
              text: speaker + modelLabel,
              bold: true,
              size: 28,
              color: role === 'user' ? '1a1a1a' : '4a4a4a',
            }),
          ],
          spacing: { after: 100 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: timestamp,
              size: 18,
              color: '888888',
              italics: true,
            }),
          ],
          spacing: { after: 200 },
        }),
        // Divider line
        new Paragraph({
          border: {
            bottom: {
              color: 'e0e0e0',
              size: 1,
              style: BorderStyle.SINGLE,
              space: 1,
            },
          },
          spacing: { after: 200 },
        }),
      ];

      // Content paragraphs
      cleanContent.split('\n').forEach(line => {
        if (line.trim()) {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: line,
                  size: 24,
                }),
              ],
              spacing: { after: 120, line: 360 },
            })
          );
        }
      });

      // Footer
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `Exported from AI Chat`,
              size: 16,
              color: 'aaaaaa',
              italics: true,
            }),
          ],
          spacing: { before: 400 },
          alignment: AlignmentType.RIGHT,
        })
      );

      const doc = new Document({
        sections: [{
          properties: {
            page: {
              margin: {
                top: 1440,
                right: 1440,
                bottom: 1440,
                left: 1440,
              },
            },
          },
          children,
        }],
      });

      const blob = await Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${speaker.toLowerCase()}-message-${format(new Date(createdAt), 'yyyy-MM-dd-HHmm')}.docx`;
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
      let y = margin;

      const speaker = role === 'user' ? 'You' : 'Assistant';
      const modelLabel = modelInfo ? ` (${modelInfo.name})` : '';

      // Header
      pdf.setFontSize(16);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(role === 'user' ? 30 : 70, role === 'user' ? 30 : 70, role === 'user' ? 30 : 70);
      pdf.text(speaker + modelLabel, margin, y);
      y += 8;

      // Timestamp
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'italic');
      pdf.setTextColor(130, 130, 130);
      pdf.text(timestamp, margin, y);
      y += 8;

      // Divider
      pdf.setDrawColor(220, 220, 220);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 10;

      // Content
      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(50, 50, 50);
      
      const cleanContent = stripMarkdown(content);
      const lines = pdf.splitTextToSize(cleanContent, maxWidth);
      
      lines.forEach((line: string) => {
        if (y > pageHeight - margin - 20) {
          pdf.addPage();
          y = margin;
        }
        pdf.text(line, margin, y);
        y += 6;
      });

      // Footer
      y = pageHeight - margin;
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'italic');
      pdf.setTextColor(170, 170, 170);
      pdf.text('Exported from AI Chat', pageWidth - margin, y, { align: 'right' });

      // Page numbers
      const pageCount = pdf.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        pdf.setPage(i);
        pdf.setFontSize(8);
        pdf.setTextColor(170, 170, 170);
        pdf.text(`Page ${i} of ${pageCount}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
      }

      pdf.save(`${speaker.toLowerCase()}-message-${format(new Date(createdAt), 'yyyy-MM-dd-HHmm')}.pdf`);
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
