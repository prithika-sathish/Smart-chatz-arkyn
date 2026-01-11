import { useState } from 'react';
import { motion } from 'framer-motion';
import { Download, FileText, FileType, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';
import { jsPDF } from 'jspdf';

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
}

interface ExportPanelProps {
  messages: Message[];
  className?: string;
}

// Strip markdown formatting (asterisks, hashes, backticks)
const stripMarkdown = (text: string): string => {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1') // Bold **text**
    .replace(/\*([^*]+)\*/g, '$1') // Italic *text*
    .replace(/`{3}[\s\S]*?`{3}/g, (match) => match.replace(/`{3}\w*\n?/g, '').trim()) // Code blocks
    .replace(/`([^`]+)`/g, '$1') // Inline code
    .replace(/^#{1,6}\s+/gm, '') // Headers
    .replace(/^[-*]\s+/gm, '• ') // Bullet points to simple bullets
    .replace(/\n{3,}/g, '\n\n') // Multiple newlines
    .trim();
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
      .map((m) => `${m.role === 'user' ? 'You' : 'Assistant'}:\n${stripMarkdown(m.content)}`)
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
      const children: Paragraph[] = [];
      
      messages
        .filter(m => m.role !== 'system')
        .forEach((m, index) => {
          // Add speaker heading
          children.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_2,
              children: [
                new TextRun({
                  text: m.role === 'user' ? 'You' : 'Assistant',
                  bold: true,
                }),
              ],
              spacing: { before: index > 0 ? 400 : 0 },
            })
          );

          // Add content paragraphs (split by newlines)
          const cleanContent = stripMarkdown(m.content);
          cleanContent.split('\n').forEach(line => {
            children.push(
              new Paragraph({
                children: [new TextRun(line)],
                spacing: { after: 120 },
              })
            );
          });

          // Add separator
          children.push(
            new Paragraph({
              children: [new TextRun({ text: '───────────────────', color: 'AAAAAA' })],
              spacing: { before: 200, after: 200 },
            })
          );
        });

      const doc = new Document({
        sections: [{ children }],
      });

      const blob = await Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'chat-export.docx';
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
      const margin = 20;
      const maxWidth = pageWidth - margin * 2;
      let y = margin;

      messages
        .filter(m => m.role !== 'system')
        .forEach((m, index) => {
          // Check if we need a new page
          if (y > pageHeight - margin * 2) {
            pdf.addPage();
            y = margin;
          }

          // Speaker heading
          pdf.setFontSize(14);
          pdf.setFont('helvetica', 'bold');
          pdf.text(m.role === 'user' ? 'You' : 'Assistant', margin, y);
          y += 8;

          // Content
          pdf.setFontSize(11);
          pdf.setFont('helvetica', 'normal');
          const cleanContent = stripMarkdown(m.content);
          const lines = pdf.splitTextToSize(cleanContent, maxWidth);
          
          lines.forEach((line: string) => {
            if (y > pageHeight - margin) {
              pdf.addPage();
              y = margin;
            }
            pdf.text(line, margin, y);
            y += 5;
          });

          // Separator
          y += 5;
          pdf.setDrawColor(200, 200, 200);
          pdf.line(margin, y, pageWidth - margin, y);
          y += 10;
        });

      pdf.save('chat-export.pdf');
      toast.success('Exported as PDF');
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
          <DropdownMenuItem onClick={exportAsMarkdown}>
            <FileText className="h-4 w-4 mr-2" />
            Markdown (.md)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportAsText}>
            <FileText className="h-4 w-4 mr-2" />
            Plain Text (.txt)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportAsDocx} disabled={isExporting}>
            <FileType className="h-4 w-4 mr-2" />
            Word Document (.docx)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportAsPdf} disabled={isExporting}>
            <FileText className="h-4 w-4 mr-2" />
            PDF (.pdf)
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </motion.div>
  );
};