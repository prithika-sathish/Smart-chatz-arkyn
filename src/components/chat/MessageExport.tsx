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
import { Document, Packer, Paragraph, TextRun, AlignmentType, BorderStyle, PageNumber, Header, Footer, Tab, TabStopType, TabStopPosition, HeadingLevel } from 'docx';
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

interface ParsedSection {
  number: string | null;
  title: string;
  content: string[];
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

// Parse content into structured sections for professional formatting
const parseIntoSections = (content: string): ParsedSection[] => {
  const sections: ParsedSection[] = [];
  const lines = content.split('\n');
  let currentSection: ParsedSection | null = null;
  let introContent: string[] = [];
  
  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) continue;
    
    // Detect numbered sections: "1. Title", "2. The Problem", etc.
    const numberedMatch = trimmedLine.match(/^(\d+)\.\s+(.+)/);
    // Detect markdown headers: "## Title", "### Subtitle"
    const headerMatch = trimmedLine.match(/^#{1,3}\s+(.+)/);
    // Detect bold headers: "**Title**" or "**Title:**"
    const boldHeaderMatch = trimmedLine.match(/^\*\*([^*]+)\*\*:?\s*$/);
    
    if (numberedMatch) {
      if (currentSection) sections.push(currentSection);
      else if (introContent.length > 0) {
        sections.push({ number: null, title: 'Overview', content: introContent });
        introContent = [];
      }
      currentSection = {
        number: numberedMatch[1],
        title: numberedMatch[2].replace(/\*\*/g, '').replace(/:$/, '').trim(),
        content: []
      };
    } else if (headerMatch || boldHeaderMatch) {
      if (currentSection) sections.push(currentSection);
      else if (introContent.length > 0) {
        sections.push({ number: null, title: 'Overview', content: introContent });
        introContent = [];
      }
      currentSection = {
        number: null,
        title: (headerMatch?.[1] || boldHeaderMatch?.[1]).replace(/\*\*/g, '').replace(/:$/, '').trim(),
        content: []
      };
    } else if (currentSection) {
      currentSection.content.push(trimmedLine);
    } else {
      introContent.push(trimmedLine);
    }
  }
  
  if (currentSection) sections.push(currentSection);
  else if (introContent.length > 0) {
    sections.push({ number: null, title: '', content: introContent });
  }
  
  return sections;
};

// Extract meaningful title from content
const extractTitleFromContent = (content: string, modelName?: string): string => {
  const lowered = content.toLowerCase();
  
  // 1. First, try to extract specific domain terms/acronyms (highest priority)
  const domainPatterns = [
    { pattern: /\b(ARO|AI Recommendation Optimization)\b/i, title: 'ARO Analysis' },
    { pattern: /\b(SEO|Search Engine Optimization)\b/i, title: 'SEO Analysis' },
    { pattern: /\b(ROI|Return on Investment)\b/i, title: 'ROI Analysis' },
    { pattern: /\bpatent\s+(research|analysis|search)\b/i, title: 'Patent Research' },
    { pattern: /\bmarket\s+(research|analysis)\b/i, title: 'Market Analysis' },
    { pattern: /\bcompetitor\s+(analysis|research)\b/i, title: 'Competitor Analysis' },
  ];
  
  for (const { pattern, title } of domainPatterns) {
    if (pattern.test(content)) return title;
  }
  
  // 2. Check for very specific content types (poetry, etc.)
  if (/haiku|5-7-5|syllable/i.test(content) && content.length < 500) return 'Haiku';
  if (/limerick|there once was/i.test(content) && content.length < 800) return 'Limerick';
  if (/sonnet|fourteen lines/i.test(lowered)) return 'Sonnet';
  if (/poem|verse|stanza|rhyme/i.test(lowered) && content.length < 1500) return 'Poem';
  
  // 3. Try to extract first numbered section title (e.g., "1. Patent Strategy")
  const numberedTitle = content.match(/^1\.\s+\*?\*?([^*\n:]{5,40})/m);
  if (numberedTitle) {
    const extracted = numberedTitle[1].replace(/\*\*/g, '').trim();
    if (extracted.length > 5 && !/^(introduction|overview|summary|background)$/i.test(extracted)) {
      return extracted;
    }
  }
  
  // 4. Try to extract markdown heading with meaningful content
  const headingMatch = content.match(/^#{1,3}\s+([A-Z][^.\n#]{5,40})$/m);
  if (headingMatch) {
    const heading = headingMatch[1].replace(/[*]/g, '').trim();
    if (heading.length > 5 && !/^(introduction|overview|summary|background)$/i.test(heading)) {
      return heading;
    }
  }
  
  // 5. Check for content type patterns (lower priority than domain terms)
  if (/code|function|programming|javascript|python|typescript/i.test(lowered)) return 'Code Response';
  if (/recipe|ingredients|cook|bake/i.test(lowered)) return 'Recipe';
  if (/comparison|compare|versus|vs\b/i.test(lowered)) return 'Comparison';
  if (/search|found|results|sources|citations/i.test(lowered)) return 'Research';
  if (/analysis|analyze|breakdown|assessment/i.test(lowered)) return 'Analysis';
  if (/summary|summarize/i.test(lowered)) return 'Summary';
  
  // 6. Default to model name + Response (avoid generic terms like "Guide", "Explanation")
  return modelName ? `${modelName} Response` : 'AI Response';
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
      const processedContent = isAssistant ? cleanContent(content, true) : cleanContent(content);
      const sectionTitle = isAssistant ? extractTitleFromContent(processedContent, modelInfo?.name) : 'Query';
      const sections = parseIntoSections(processedContent);

      const children: Paragraph[] = [
        // Title with decorative styling
        new Paragraph({
          children: [
            new TextRun({
              text: sectionTitle.toUpperCase(),
              bold: true,
              size: 36,
              color: isAssistant ? '2563eb' : '1f2937',
            }),
          ],
          alignment: AlignmentType.LEFT,
          spacing: { after: 120 },
        }),
        // Decorative underline for title
        new Paragraph({
          border: {
            bottom: { color: isAssistant ? '3b82f6' : '6b7280', size: 12, style: BorderStyle.SINGLE, space: 1 },
          },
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
            spacing: { after: 400 },
          })
        );
      } else {
        children.push(new Paragraph({ spacing: { after: 200 } }));
      }

      // Add sections with professional formatting
      sections.forEach((section, sectionIndex) => {
        // Section header with number
        if (section.title) {
          const headerText = section.number 
            ? `${section.number}. ${section.title}`
            : section.title;
          
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: headerText,
                  bold: true,
                  size: 26,
                  color: '1f2937',
                }),
              ],
              heading: HeadingLevel.HEADING_2,
              spacing: { before: sectionIndex > 0 ? 400 : 0, after: 80 },
            }),
            // Section underline
            new Paragraph({
              border: {
                bottom: { color: 'e5e7eb', size: 4, style: BorderStyle.SINGLE, space: 4 },
              },
              spacing: { after: 200 },
            })
          );
        }

        // Section content
        section.content.forEach(line => {
          const isBullet = line.startsWith('• ');
          const isSubBullet = line.startsWith('  • ') || line.startsWith('   • ');
          
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: line,
                  size: 22,
                  color: '374151',
                }),
              ],
              spacing: { after: 120, line: 340 },
              indent: isSubBullet ? { left: 1080 } : isBullet ? { left: 540 } : undefined,
            })
          );
        });
      });

      // Disclaimer for AI content
      if (isAssistant) {
        children.push(
          new Paragraph({ spacing: { before: 600 } }),
          new Paragraph({
            border: {
              top: { color: 'e5e7eb', size: 6, style: BorderStyle.SINGLE, space: 12 },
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
            spacing: { before: 200 },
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
      const processedContent = isAssistant ? cleanContent(content, true) : cleanContent(content);
      const sectionTitle = isAssistant ? extractTitleFromContent(processedContent, modelInfo?.name).toUpperCase() : 'QUERY';
      const sections = parseIntoSections(processedContent);

      let y = margin;

      // Title
      pdf.setFontSize(20);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(isAssistant ? 37 : 31, isAssistant ? 99 : 41, isAssistant ? 235 : 55);
      pdf.text(sectionTitle, margin, y);
      y += 4;

      // Decorative underline
      pdf.setDrawColor(isAssistant ? 59 : 107, isAssistant ? 130 : 114, isAssistant ? 246 : 128);
      pdf.setLineWidth(0.8);
      pdf.line(margin, y, margin + 50, y);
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
        y += 8;
      } else {
        y += 4;
      }

      // Content sections
      sections.forEach((section, sectionIndex) => {
        // Check for page break
        if (y > pageHeight - 40) {
          pdf.addPage();
          y = margin;
        }

        // Section header
        if (section.title) {
          if (sectionIndex > 0) y += 6;
          
          pdf.setFontSize(13);
          pdf.setFont('helvetica', 'bold');
          pdf.setTextColor(31, 41, 55);
          
          const headerText = section.number 
            ? `${section.number}. ${section.title}`
            : section.title;
          
          pdf.text(headerText, margin, y);
          y += 4;

          // Section underline
          pdf.setDrawColor(229, 231, 235);
          pdf.setLineWidth(0.3);
          pdf.line(margin, y, pageWidth - margin, y);
          y += 8;
        }

        // Section content
        pdf.setFontSize(11);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(55, 65, 81);

        section.content.forEach(line => {
          if (y > pageHeight - margin - 20) {
            pdf.addPage();
            y = margin;
          }
          
          const isBullet = line.startsWith('• ');
          const xOffset = isBullet ? margin + 5 : margin;
          
          const lines = pdf.splitTextToSize(line, maxWidth - (isBullet ? 5 : 0));
          lines.forEach((textLine: string) => {
            if (y > pageHeight - margin - 20) {
              pdf.addPage();
              y = margin;
            }
            pdf.text(textLine, xOffset, y);
            y += 6;
          });
        });
      });

      // Disclaimer for AI content
      if (isAssistant) {
        if (y > pageHeight - 35) {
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
        pdf.text('This content was generated using AI. Please verify critical information independently.', pageWidth / 2, y, { align: 'center' });
      }

      // Add page numbers and headers to all pages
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
