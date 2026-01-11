import { useState } from 'react';
import { motion } from 'framer-motion';
import { Download, FileText, FileType, Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, BorderStyle, PageNumber, NumberFormat, Header, Footer, Tab, TabStopType, TabStopPosition } from 'docx';
import { jsPDF } from 'jspdf';
import { format } from 'date-fns';

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
}

interface ExportPanelProps {
  messages: Message[];
  className?: string;
}

// Strip markdown formatting and clean up conversational language
const cleanContent = (text: string, removeGreetings = false): string => {
  let cleaned = text
    .replace(/\*\*([^*]+)\*\*/g, '$1') // Bold **text**
    .replace(/\*([^*]+)\*/g, '$1') // Italic *text*
    .replace(/`{3}[\s\S]*?`{3}/g, (match) => match.replace(/`{3}\w*\n?/g, '').trim()) // Code blocks
    .replace(/`([^`]+)`/g, '$1') // Inline code
    .replace(/^#{1,6}\s+/gm, '') // Headers
    .replace(/^[-*]\s+/gm, '• ') // Bullet points to simple bullets
    .replace(/\n{3,}/g, '\n\n') // Multiple newlines
    .trim();
  
  if (removeGreetings) {
    // Remove common AI greeting patterns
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

const generateReportTitle = (messages: Message[]): string => {
  // Try to extract a meaningful title from the first user message
  const firstUserMsg = messages.find(m => m.role === 'user');
  if (firstUserMsg) {
    const content = firstUserMsg.content.slice(0, 100);
    // Extract key topic
    if (content.length > 50) {
      return content.slice(0, 50).trim() + '...';
    }
    return content;
  }
  return 'AI Analysis Report';
};

export const ExportPanel = ({ messages, className }: ExportPanelProps) => {
  const [isExporting, setIsExporting] = useState(false);

  const exportAsMarkdown = () => {
    const markdown = messages
      .filter(m => m.role !== 'system')
      .map((m) => `## ${m.role === 'user' ? 'You' : 'Assistant'}\n\n${m.content}`)
      .join('\n\n---\n\n');

    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chat-export.md';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported as Markdown');
  };

  const exportAsText = () => {
    const text = messages
      .filter(m => m.role !== 'system')
      .map((m) => `${m.role === 'user' ? 'You' : 'Assistant'}:\n${cleanContent(m.content)}`)
      .join('\n\n---\n\n');

    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chat-export.txt';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported as Text');
  };

  const exportAsDocx = async () => {
    setIsExporting(true);
    try {
      const reportDate = format(new Date(), 'MMMM d, yyyy');
      const reportTitle = generateReportTitle(messages);
      const filteredMessages = messages.filter(m => m.role !== 'system');
      
      const children: Paragraph[] = [];
      
      // Title Page
      children.push(
        new Paragraph({
          children: [new TextRun({ text: '' })],
          spacing: { after: 2400 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: 'ANALYSIS REPORT',
              bold: true,
              size: 48,
              color: '2563eb',
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 400 },
        }),
        new Paragraph({
          border: {
            bottom: { color: '2563eb', size: 12, style: BorderStyle.SINGLE, space: 1 },
          },
          spacing: { after: 800 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: reportTitle,
              size: 28,
              color: '374151',
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 1200 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: `Generated: ${reportDate}`,
              size: 22,
              color: '6b7280',
              italics: true,
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: `Total Exchanges: ${Math.ceil(filteredMessages.length / 2)}`,
              size: 22,
              color: '6b7280',
              italics: true,
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 2400 },
        })
      );

      // Content sections
      let queryCount = 0;
      filteredMessages.forEach((m, index) => {
        const isUser = m.role === 'user';
        
        if (isUser) {
          queryCount++;
          // Query section
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: `QUERY ${queryCount}`,
                  bold: true,
                  size: 24,
                  color: '1f2937',
                }),
              ],
              spacing: { before: index > 0 ? 600 : 200, after: 200 },
              border: {
                bottom: { color: 'e5e7eb', size: 6, style: BorderStyle.SINGLE, space: 4 },
              },
            })
          );
        } else {
          // Analysis section
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: 'ANALYSIS',
                  bold: true,
                  size: 24,
                  color: '2563eb',
                }),
              ],
              spacing: { before: 400, after: 200 },
            })
          );
        }

        // Content paragraphs
        const content = isUser ? cleanContent(m.content) : cleanContent(m.content, true);
        content.split('\n').filter(line => line.trim()).forEach(line => {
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
              spacing: { after: 120, line: 360 },
              indent: isBullet ? { left: 720 } : undefined,
            })
          );
        });
      });

      // Footer note
      children.push(
        new Paragraph({
          children: [new TextRun({ text: '' })],
          spacing: { before: 1200 },
          border: {
            top: { color: 'e5e7eb', size: 6, style: BorderStyle.SINGLE, space: 8 },
          },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: 'This report was generated using AI assistance. Please verify critical information independently.',
              size: 18,
              color: '9ca3af',
              italics: true,
            }),
          ],
          alignment: AlignmentType.CENTER,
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
          headers: {
            default: new Header({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: 'Analysis Report',
                      size: 18,
                      color: '9ca3af',
                    }),
                    new TextRun({
                      children: [new Tab()],
                    }),
                    new TextRun({
                      text: reportDate,
                      size: 18,
                      color: '9ca3af',
                    }),
                  ],
                  tabStops: [
                    {
                      type: TabStopType.RIGHT,
                      position: TabStopPosition.MAX,
                    },
                  ],
                }),
              ],
            }),
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: 'Page ',
                      size: 18,
                      color: '9ca3af',
                    }),
                    new TextRun({
                      children: [PageNumber.CURRENT],
                      size: 18,
                      color: '9ca3af',
                    }),
                    new TextRun({
                      text: ' of ',
                      size: 18,
                      color: '9ca3af',
                    }),
                    new TextRun({
                      children: [PageNumber.TOTAL_PAGES],
                      size: 18,
                      color: '9ca3af',
                    }),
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
      a.download = `analysis-report-${format(new Date(), 'yyyy-MM-dd')}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Exported as Professional Report (DOCX)');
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
      const reportDate = format(new Date(), 'MMMM d, yyyy');
      const reportTitle = generateReportTitle(messages);
      const filteredMessages = messages.filter(m => m.role !== 'system');

      // Title Page
      let y = 60;
      pdf.setFontSize(28);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(37, 99, 235); // Blue
      pdf.text('ANALYSIS REPORT', pageWidth / 2, y, { align: 'center' });
      
      y += 10;
      pdf.setDrawColor(37, 99, 235);
      pdf.setLineWidth(0.5);
      pdf.line(margin + 40, y, pageWidth - margin - 40, y);
      
      y += 25;
      pdf.setFontSize(14);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(55, 65, 81);
      const titleLines = pdf.splitTextToSize(reportTitle, maxWidth - 40);
      pdf.text(titleLines, pageWidth / 2, y, { align: 'center' });
      
      y += titleLines.length * 7 + 15;
      pdf.setFontSize(11);
      pdf.setTextColor(107, 114, 128);
      pdf.setFont('helvetica', 'italic');
      pdf.text(`Generated: ${reportDate}`, pageWidth / 2, y, { align: 'center' });
      
      y += 8;
      pdf.text(`Total Exchanges: ${Math.ceil(filteredMessages.length / 2)}`, pageWidth / 2, y, { align: 'center' });

      // Start content on new page
      pdf.addPage();
      y = margin;

      // Helper to add header/footer to each page
      const addHeaderFooter = (pageNum: number, totalPages: number) => {
        // Header
        pdf.setFontSize(9);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(156, 163, 175);
        pdf.text('Analysis Report', margin, 15);
        pdf.text(reportDate, pageWidth - margin, 15, { align: 'right' });
        
        // Header line
        pdf.setDrawColor(229, 231, 235);
        pdf.setLineWidth(0.3);
        pdf.line(margin, 18, pageWidth - margin, 18);
        
        // Footer
        pdf.text(`Page ${pageNum} of ${totalPages}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
      };

      let queryCount = 0;
      
      filteredMessages.forEach((m, index) => {
        const isUser = m.role === 'user';
        
        // Check if we need a new page
        if (y > pageHeight - margin * 2) {
          pdf.addPage();
          y = margin + 10;
        }

        if (isUser) {
          queryCount++;
          // Query header
          pdf.setFontSize(12);
          pdf.setFont('helvetica', 'bold');
          pdf.setTextColor(31, 41, 55);
          pdf.text(`QUERY ${queryCount}`, margin, y);
          y += 3;
          pdf.setDrawColor(229, 231, 235);
          pdf.setLineWidth(0.3);
          pdf.line(margin, y, margin + 60, y);
          y += 8;
        } else {
          // Analysis header
          pdf.setFontSize(12);
          pdf.setFont('helvetica', 'bold');
          pdf.setTextColor(37, 99, 235);
          pdf.text('ANALYSIS', margin, y);
          y += 10;
        }

        // Content
        pdf.setFontSize(11);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(55, 65, 81);
        
        const content = isUser ? cleanContent(m.content) : cleanContent(m.content, true);
        const lines = pdf.splitTextToSize(content, maxWidth);
        
        lines.forEach((line: string) => {
          if (y > pageHeight - margin - 15) {
            pdf.addPage();
            y = margin + 10;
          }
          pdf.text(line, margin, y);
          y += 6;
        });

        y += 8;
      });

      // Add disclaimer
      if (y > pageHeight - 40) {
        pdf.addPage();
        y = margin + 10;
      }
      y += 10;
      pdf.setDrawColor(229, 231, 235);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 10;
      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'italic');
      pdf.setTextColor(156, 163, 175);
      const disclaimer = 'This report was generated using AI assistance. Please verify critical information independently.';
      pdf.text(disclaimer, pageWidth / 2, y, { align: 'center' });

      // Add headers/footers to all pages
      const totalPages = pdf.getNumberOfPages();
      for (let i = 2; i <= totalPages; i++) {
        pdf.setPage(i);
        addHeaderFooter(i - 1, totalPages - 1);
      }

      pdf.save(`analysis-report-${format(new Date(), 'yyyy-MM-dd')}.pdf`);
      toast.success('Exported as Professional Report (PDF)');
    } catch (error) {
      console.error('PDF export error:', error);
      toast.error('Failed to export as PDF');
    } finally {
      setIsExporting(false);
    }
  };

  if (messages.filter(m => m.role !== 'system').length === 0) {
    return null;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={className}
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-9 px-4 rounded-xl glass border-border/50"
            disabled={isExporting}
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Download className="h-4 w-4 mr-2" />
            )}
            Export Chat
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="glass-strong rounded-xl">
          <DropdownMenuItem onClick={exportAsDocx} disabled={isExporting}>
            <Sparkles className="h-4 w-4 mr-2 text-primary" />
            Professional Report (.docx)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportAsPdf} disabled={isExporting}>
            <Sparkles className="h-4 w-4 mr-2 text-primary" />
            Professional Report (.pdf)
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={exportAsMarkdown}>
            <FileText className="h-4 w-4 mr-2" />
            Raw Markdown (.md)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportAsText}>
            <FileType className="h-4 w-4 mr-2" />
            Plain Text (.txt)
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </motion.div>
  );
};
