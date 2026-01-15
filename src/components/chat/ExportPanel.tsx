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
import { format } from 'date-fns';
import { useAuth } from '@/contexts/AuthContext';
import { sanitizeDocumentText } from '@/lib/document-sanitizer';
import { parseToDocumentStructure, extractDocumentTitle } from '@/lib/document-structure';
import { composePdf, composeDocx, generateCleanFilename } from '@/lib/document-composer';

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
}

interface ExportPanelProps {
  messages: Message[];
  className?: string;
}

export const ExportPanel = ({ messages, className }: ExportPanelProps) => {
  const [isExporting, setIsExporting] = useState(false);
  const { session } = useAuth();

  /**
   * Generate professional report using AI (non-streaming).
   * Returns raw AI output that must be sanitized before export.
   */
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
[Main discussion points organized into clear sections with ## and ### headers]

## Action Items & Decisions
- [Bullet list of actionable items]

STRICT RULES:
- Remove all casual language and greetings
- Be concise and professional
- Use clear section headers with ## and ###
- Use bullet points with - for lists
- Focus on substance over conversation flow
- Write as if this is an original professional document
- End the report cleanly after the last section`
            },
            {
              role: 'user',
              content: `Convert this conversation to a professional report:\n\n${chatContent}`
            }
          ],
          model: 'gpt-4o',
          stream: false,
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

  /**
   * Convert messages to a combined text for non-AI exports.
   */
  const messagesToText = (messages: Message[]): string => {
    return messages
      .filter(m => m.role !== 'system')
      .map(m => {
        const role = m.role === 'user' ? 'Question' : 'Response';
        return `## ${role}\n\n${m.content}`;
      })
      .join('\n\n---\n\n');
  };

  /**
   * Generate a title from the first user message.
   */
  const generateReportTitle = (messages: Message[]): string => {
    const firstUserMsg = messages.find(m => m.role === 'user');
    if (!firstUserMsg) return 'Conversation';

    const firstSentence = firstUserMsg.content.split(/[.!?]/)[0].trim();
    const cleaned = firstSentence
      .replace(/^(can you|could you|please|help me|i need|i want to|what is|what are|how do|how can|tell me about)/i, '')
      .trim();

    const capitalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);

    if (capitalized.length > 60) {
      return capitalized.slice(0, 57).trim() + '...';
    }

    return capitalized || firstSentence.slice(0, 60) || 'Conversation';
  };

  // ============ RAW EXPORTS (no pipeline) ============

  const exportAsMarkdown = () => {
    const markdown = messages
      .filter(m => m.role !== 'system')
      .map((m) => `## ${m.role === 'user' ? 'You' : 'Assistant'}\n\n${m.content}`)
      .join('\n\n---\n\n');

    const title = generateReportTitle(messages);
    const filename = title.toLowerCase().replace(/\s+/g, '-').slice(0, 50) || 'chat-export';

    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported as Markdown');
  };

  const exportAsText = () => {
    const sanitized = sanitizeDocumentText(messagesToText(messages));

    const title = generateReportTitle(messages);
    const filename = title.toLowerCase().replace(/\s+/g, '-').slice(0, 50) || 'chat-export';

    const blob = new Blob([sanitized], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported as Text');
  };

  // ============ PIPELINE EXPORTS ============

  /**
   * Export as DOCX using the structured document pipeline.
   * Steps: Raw content → Sanitize → Parse to structure → Compose DOCX
   */
  const exportAsDocx = async () => {
    setIsExporting(true);
    try {
      // Step 1: Combine messages into raw text with structure hints
      const rawContent = `# ${generateReportTitle(messages)}\n\n` + messagesToText(messages);

      // Step 2: Sanitize (mandatory post-processor)
      const sanitized = sanitizeDocumentText(rawContent);

      // Step 3: Parse into strict document structure
      const structure = parseToDocumentStructure(sanitized, 'chat');

      // Step 4: Compose using shared rendering rules
      const blob = await composeDocx(structure);

      // Step 5: Generate clean filename (no timestamps, no model names)
      const filename = generateCleanFilename(structure, 'docx');

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Exported as Report (DOCX)');
    } catch (error) {
      console.error('DOCX export error:', error);
      toast.error('Failed to export as DOCX');
    } finally {
      setIsExporting(false);
    }
  };

  /**
   * Export as PDF using the structured document pipeline.
   * Steps: Raw content → Sanitize → Parse to structure → Compose PDF
   */
  const exportAsPdf = async () => {
    setIsExporting(true);
    try {
      // Step 1: Combine messages into raw text with structure hints
      const rawContent = `# ${generateReportTitle(messages)}\n\n` + messagesToText(messages);

      // Step 2: Sanitize (mandatory post-processor)
      const sanitized = sanitizeDocumentText(rawContent);

      // Step 3: Parse into strict document structure
      const structure = parseToDocumentStructure(sanitized, 'chat');

      // Step 4: Compose using shared rendering rules
      const pdf = composePdf(structure);

      // Step 5: Generate clean filename (no timestamps, no model names)
      const filename = generateCleanFilename(structure, 'pdf');

      pdf.save(filename);
      toast.success('Exported as Report (PDF)');
    } catch (error) {
      console.error('PDF export error:', error);
      toast.error('Failed to export as PDF');
    } finally {
      setIsExporting(false);
    }
  };

  /**
   * AI-powered Professional Report DOCX export.
   * Steps: Generate with AI → Sanitize → Parse to structure → Compose DOCX
   */
  const exportAsProfessionalDocx = async () => {
    if (!session?.access_token) {
      toast.error('Please log in to use AI report generation');
      return;
    }

    setIsExporting(true);
    try {
      toast.info('AI is generating professional report...');

      // Step 1: Generate raw report with AI
      const rawReport = await generateProfessionalReport(messages);

      // Step 2: Sanitize (mandatory post-processor)
      const sanitized = sanitizeDocumentText(rawReport);

      // Step 3: Parse into strict document structure
      const structure = parseToDocumentStructure(sanitized, 'report');

      // Step 4: Compose using shared rendering rules
      const blob = await composeDocx(structure);

      // Step 5: Generate clean filename
      const filename = generateCleanFilename(structure, 'docx');

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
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

  /**
   * AI-powered Professional Report PDF export.
   * Steps: Generate with AI → Sanitize → Parse to structure → Compose PDF
   */
  const exportAsProfessionalPdf = async () => {
    if (!session?.access_token) {
      toast.error('Please log in to use AI report generation');
      return;
    }

    setIsExporting(true);
    try {
      toast.info('AI is generating professional report...');

      // Step 1: Generate raw report with AI
      const rawReport = await generateProfessionalReport(messages);

      // Step 2: Sanitize (mandatory post-processor)
      const sanitized = sanitizeDocumentText(rawReport);

      // Step 3: Parse into strict document structure
      const structure = parseToDocumentStructure(sanitized, 'report');

      // Step 4: Compose using shared rendering rules
      const pdf = composePdf(structure);

      // Step 5: Generate clean filename
      const filename = generateCleanFilename(structure, 'pdf');

      pdf.save(filename);
      toast.success('AI Professional Report exported (PDF)');
    } catch (error) {
      console.error('AI PDF export error:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to generate AI report');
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
