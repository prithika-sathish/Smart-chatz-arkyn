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
import { getModelById } from '@/lib/models';
import { sanitizeDocumentText } from '@/lib/document-sanitizer';
import { parseToDocumentStructure, extractTitleFromContent, extractDocumentTitle } from '@/lib/document-structure';
import { composePdf, composeDocx, generateCleanFilename } from '@/lib/document-composer';

interface MessageExportProps {
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  createdAt: string;
  className?: string;
}

export const MessageExport = ({ role, content, model, createdAt, className }: MessageExportProps) => {
  const [isExporting, setIsExporting] = useState(false);
  const modelInfo = model ? getModelById(model) : null;

  /**
   * Export single message as DOCX using the structured document pipeline.
   * Steps: Raw content → Sanitize → Parse to structure → Compose DOCX
   */
  const exportAsDocx = async () => {
    setIsExporting(true);
    try {
      const isAssistant = role === 'assistant';

      // Step 1: Create raw content with title
      const title = isAssistant
        ? extractTitleFromContent(content, modelInfo?.name)
        : 'Query';
      const rawContent = `# ${title}\n\n${content}`;

      // Step 2: Sanitize (mandatory post-processor)
      const sanitized = sanitizeDocumentText(rawContent);

      // Step 3: Parse into strict document structure
      const structure = parseToDocumentStructure(sanitized, 'message');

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
      toast.success('Exported as DOCX');
    } catch (error) {
      console.error('DOCX export error:', error);
      toast.error('Failed to export as DOCX');
    } finally {
      setIsExporting(false);
    }
  };

  /**
   * Export single message as PDF using the structured document pipeline.
   * Steps: Raw content → Sanitize → Parse to structure → Compose PDF
   */
  const exportAsPdf = async () => {
    setIsExporting(true);
    try {
      const isAssistant = role === 'assistant';

      // Step 1: Create raw content with title
      const title = isAssistant
        ? extractTitleFromContent(content, modelInfo?.name)
        : 'Query';
      const rawContent = `# ${title}\n\n${content}`;

      // Step 2: Sanitize (mandatory post-processor)
      const sanitized = sanitizeDocumentText(rawContent);

      // Step 3: Parse into strict document structure
      const structure = parseToDocumentStructure(sanitized, 'message');

      // Step 4: Compose using shared rendering rules
      const pdf = composePdf(structure);

      // Step 5: Generate clean filename (no timestamps, no model names)
      const filename = generateCleanFilename(structure, 'pdf');

      pdf.save(filename);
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
