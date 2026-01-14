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
import { useAuth } from '@/contexts/AuthContext';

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
  const firstUserMsg = messages.find(m => m.role === 'user');
  if (!firstUserMsg) return 'Conversation';
  
  const content = firstUserMsg.content;
  
  // Extract the main topic/question - first sentence
  const firstSentence = content.split(/[.!?]/)[0].trim();
  
  // Clean up common prefixes
  const cleaned = firstSentence
    .replace(/^(can you|could you|please|help me|i need|i want to|what is|what are|how do|how can|tell me about)/i, '')
    .trim();
  
  // Capitalize first letter
  const capitalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  
  if (capitalized.length > 60) {
    return capitalized.slice(0, 57).trim() + '...';
  }
  
  return capitalized || firstSentence.slice(0, 60) || 'Conversation';
};

export const ExportPanel = ({ messages, className }: ExportPanelProps) => {
  const [isExporting, setIsExporting] = useState(false);
  const { session } = useAuth();

  // Generate professional report using AI (non-streaming)
  const generateProfessionalReport = async (messages: Message[]): Promise<string> => {
    if (!session?.access_token) {
      throw new Error('You must be logged in to generate AI reports');
    }
    
    const chatContent = messages
      .filter(m => m.role !== 'system')
      .map(m => `${m.role.toUpperCase()}: ${m.content}`)
      .join('\n\n');
    
    const response = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chat`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          messages: [
            {
              role: 'system',
              content: `You are a professional report writer. Convert the following conversation into a structured business report.

Format:
# [Report Title]

## Executive Summary
[2-3 sentence summary of key outcomes]

## Key Findings
[Main discussion points organized into clear sections]

## Action Items & Decisions
- [Bullet list of actionable items]

## Appendix
[Supporting details if relevant]

Rules:
- Remove all casual language and greetings
- Be concise and professional
- Use clear section headers
- Focus on substance over conversation flow
- Do NOT include any AI-style greetings or pleasantries`
            },
            {
              role: 'user',
              content: `Convert this conversation to a professional report:\n\n${chatContent}`
            }
          ],
          model: 'gpt-4o',
          stream: false, // Non-streaming for JSON response
        }),
      }
    );
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Failed to generate report');
    }
    
    const data = await response.json();
    return data.content;
  };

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

  // Regular DOCX export (without AI rewrite)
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
              text: reportTitle.toUpperCase(),
              bold: true,
              size: 44,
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
          spacing: { after: 1200 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: `${reportDate}`,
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
      filteredMessages.forEach((m, index) => {
        const isUser = m.role === 'user';
        
        if (index > 0) {
          children.push(
            new Paragraph({
              border: {
                bottom: { color: 'e5e7eb', size: 4, style: BorderStyle.SINGLE, space: 8 },
              },
              spacing: { before: 400, after: 400 },
            })
          );
        }

        const content = isUser ? cleanContent(m.content) : cleanContent(m.content, true);
        content.split('\n').filter(line => line.trim()).forEach((line, lineIndex) => {
          const isBullet = line.startsWith('• ');
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: line,
                  size: 22,
                  color: isUser ? '6b7280' : '374151',
                  italics: isUser && lineIndex === 0,
                }),
              ],
              spacing: { after: 120, line: 360 },
              indent: isBullet ? { left: 720 } : (isUser ? { left: 360 } : undefined),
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

  // AI-powered Professional Report DOCX export
  const exportAsProfessionalDocx = async () => {
    if (!session?.access_token) {
      toast.error('Please log in to use AI report generation');
      return;
    }
    
    setIsExporting(true);
    try {
      toast.info('AI is generating professional report...');
      const reportContent = await generateProfessionalReport(messages);
      
      const reportDate = format(new Date(), 'MMMM d, yyyy');
      const children: Paragraph[] = [];
      
      // Parse the AI-generated markdown and create DOCX
      const lines = reportContent.split('\n');
      
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        
        // Headers
        if (trimmed.startsWith('# ')) {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: trimmed.slice(2),
                  bold: true,
                  size: 44,
                  color: '2563eb',
                }),
              ],
              alignment: AlignmentType.CENTER,
              spacing: { after: 400 },
            })
          );
        } else if (trimmed.startsWith('## ')) {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: trimmed.slice(3),
                  bold: true,
                  size: 28,
                  color: '374151',
                }),
              ],
              spacing: { before: 400, after: 200 },
            })
          );
        } else if (trimmed.startsWith('### ')) {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: trimmed.slice(4),
                  bold: true,
                  size: 24,
                  color: '4b5563',
                }),
              ],
              spacing: { before: 300, after: 150 },
            })
          );
        } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: '• ' + trimmed.slice(2),
                  size: 22,
                }),
              ],
              spacing: { after: 100 },
              indent: { left: 720 },
            })
          );
        } else {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: trimmed,
                  size: 22,
                }),
              ],
              spacing: { after: 120, line: 360 },
            })
          );
        }
      }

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
              margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
            },
          },
          headers: {
            default: new Header({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: 'Professional Report', size: 18, color: '9ca3af' }),
                    new TextRun({ children: [new Tab()] }),
                    new TextRun({ text: reportDate, size: 18, color: '9ca3af' }),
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
      a.download = `professional-report-${format(new Date(), 'yyyy-MM-dd')}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('AI Professional Report exported');
    } catch (error) {
      console.error('AI DOCX export error:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to generate AI report');
    } finally {
      setIsExporting(false);
    }
  };

  // AI-powered Professional Report PDF export
  const exportAsProfessionalPdf = async () => {
    if (!session?.access_token) {
      toast.error('Please log in to use AI report generation');
      return;
    }
    
    setIsExporting(true);
    try {
      toast.info('AI is generating professional report...');
      const reportContent = await generateProfessionalReport(messages);
      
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

      let y = margin;
      const lines = reportContent.split('\n');

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          y += 4;
          continue;
        }

        // Check for page break
        if (y > pageHeight - margin - 20) {
          pdf.addPage();
          y = margin;
        }

        if (trimmed.startsWith('# ')) {
          pdf.setFontSize(24);
          pdf.setFont('helvetica', 'bold');
          pdf.setTextColor(37, 99, 235);
          const titleLines = pdf.splitTextToSize(trimmed.slice(2), maxWidth);
          pdf.text(titleLines, pageWidth / 2, y, { align: 'center' });
          y += titleLines.length * 10 + 10;
        } else if (trimmed.startsWith('## ')) {
          pdf.setFontSize(16);
          pdf.setFont('helvetica', 'bold');
          pdf.setTextColor(55, 65, 81);
          pdf.text(trimmed.slice(3), margin, y);
          y += 10;
        } else if (trimmed.startsWith('### ')) {
          pdf.setFontSize(14);
          pdf.setFont('helvetica', 'bold');
          pdf.setTextColor(75, 85, 99);
          pdf.text(trimmed.slice(4), margin, y);
          y += 8;
        } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          pdf.setFontSize(11);
          pdf.setFont('helvetica', 'normal');
          pdf.setTextColor(55, 65, 81);
          const bulletLines = pdf.splitTextToSize('• ' + trimmed.slice(2), maxWidth - 10);
          bulletLines.forEach((bLine: string) => {
            if (y > pageHeight - margin - 10) {
              pdf.addPage();
              y = margin;
            }
            pdf.text(bLine, margin + 5, y);
            y += 6;
          });
        } else {
          pdf.setFontSize(11);
          pdf.setFont('helvetica', 'normal');
          pdf.setTextColor(55, 65, 81);
          const textLines = pdf.splitTextToSize(trimmed, maxWidth);
          textLines.forEach((tLine: string) => {
            if (y > pageHeight - margin - 10) {
              pdf.addPage();
              y = margin;
            }
            pdf.text(tLine, margin, y);
            y += 6;
          });
        }
      }

      // Disclaimer
      if (y > pageHeight - 30) {
        pdf.addPage();
        y = margin;
      }
      y += 10;
      pdf.setDrawColor(229, 231, 235);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 8;
      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'italic');
      pdf.setTextColor(156, 163, 175);
      pdf.text('This report was generated using AI assistance. Please verify critical information independently.', pageWidth / 2, y, { align: 'center' });

      // Add headers/footers
      const totalPages = pdf.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        pdf.setPage(i);
        pdf.setFontSize(9);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(156, 163, 175);
        pdf.text('Professional Report', margin, 15);
        pdf.text(reportDate, pageWidth - margin, 15, { align: 'right' });
        pdf.text(`Page ${i} of ${totalPages}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
      }

      pdf.save(`professional-report-${format(new Date(), 'yyyy-MM-dd')}.pdf`);
      toast.success('AI Professional Report exported (PDF)');
    } catch (error) {
      console.error('AI PDF export error:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to generate AI report');
    } finally {
      setIsExporting(false);
    }
  };

  // Regular PDF export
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
      pdf.setFontSize(24);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(37, 99, 235);
      const titleLines = pdf.splitTextToSize(reportTitle.toUpperCase(), maxWidth - 40);
      pdf.text(titleLines, pageWidth / 2, y, { align: 'center' });
      
      y += titleLines.length * 10 + 5;
      pdf.setDrawColor(37, 99, 235);
      pdf.setLineWidth(0.5);
      pdf.line(margin + 40, y, pageWidth - margin - 40, y);
      
      y += 20;
      pdf.setFontSize(11);
      pdf.setTextColor(107, 114, 128);
      pdf.setFont('helvetica', 'italic');
      pdf.text(reportDate, pageWidth / 2, y, { align: 'center' });

      // Start content on new page
      pdf.addPage();
      y = margin;

      const addHeaderFooter = (pageNum: number, totalPages: number) => {
        pdf.setFontSize(9);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(156, 163, 175);
        pdf.text('Analysis Report', margin, 15);
        pdf.text(reportDate, pageWidth - margin, 15, { align: 'right' });
        
        pdf.setDrawColor(229, 231, 235);
        pdf.setLineWidth(0.3);
        pdf.line(margin, 18, pageWidth - margin, 18);
        
        pdf.text(`Page ${pageNum} of ${totalPages}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
      };

      filteredMessages.forEach((m, index) => {
        const isUser = m.role === 'user';
        
        if (y > pageHeight - margin * 2) {
          pdf.addPage();
          y = margin + 10;
        }

        if (index > 0) {
          pdf.setDrawColor(229, 231, 235);
          pdf.setLineWidth(0.3);
          pdf.line(margin, y, pageWidth - margin, y);
          y += 10;
        }

        pdf.setFontSize(11);
        pdf.setFont('helvetica', isUser ? 'italic' : 'normal');
        pdf.setTextColor(isUser ? 107 : 55, isUser ? 114 : 65, isUser ? 128 : 81);
        
        const content = isUser ? cleanContent(m.content) : cleanContent(m.content, true);
        const pdfLines = pdf.splitTextToSize(content, isUser ? maxWidth - 10 : maxWidth);
        
        pdfLines.forEach((pdfLine: string) => {
          if (y > pageHeight - margin - 15) {
            pdf.addPage();
            y = margin + 10;
          }
          pdf.text(pdfLine, isUser ? margin + 5 : margin, y);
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
          {/* AI-Powered Reports */}
          <DropdownMenuItem onClick={exportAsProfessionalDocx} disabled={isExporting || !session}>
            <Sparkles className="h-4 w-4 mr-2 text-primary" />
            AI Professional Report (.docx)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportAsProfessionalPdf} disabled={isExporting || !session}>
            <Sparkles className="h-4 w-4 mr-2 text-primary" />
            AI Professional Report (.pdf)
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {/* Regular Reports */}
          <DropdownMenuItem onClick={exportAsDocx} disabled={isExporting}>
            <FileText className="h-4 w-4 mr-2" />
            Report (.docx)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportAsPdf} disabled={isExporting}>
            <FileText className="h-4 w-4 mr-2" />
            Report (.pdf)
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {/* Raw Exports */}
          <DropdownMenuItem onClick={exportAsMarkdown}>
            <FileType className="h-4 w-4 mr-2" />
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
