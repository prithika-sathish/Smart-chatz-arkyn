/**
 * Normalization layer for document exports.
 * Converts raw model output into a strict internal document structure.
 * DO NOT dump raw model text into PDF/DOCX - use this structure instead.
 */

export type SectionType = 'heading' | 'paragraph' | 'bullets' | 'numbered-list' | 'code-block';

export interface DocumentSection {
  type: SectionType;
  level?: 1 | 2 | 3; // For headings
  content: string;
  items?: string[]; // For lists
  language?: string; // For code blocks
}

export interface DocumentStructure {
  title: string;
  sections: DocumentSection[];
  metadata: {
    generatedAt: Date;
    sourceType: 'chat' | 'report' | 'message';
  };
}

/**
 * Parse sanitized text into a strict internal document structure.
 * Handles markdown headings, lists, paragraphs, and code blocks.
 */
export function parseToDocumentStructure(sanitizedText: string, sourceType: 'chat' | 'report' | 'message' = 'report'): DocumentStructure {
  const lines = sanitizedText.split('\n');
  const sections: DocumentSection[] = [];
  let title = '';
  let currentParagraph: string[] = [];
  let inCodeBlock = false;
  let codeBlockContent: string[] = [];
  let codeBlockLanguage = '';

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      const content = currentParagraph.join(' ').trim();
      if (content) {
        sections.push({
          type: 'paragraph',
          content,
        });
      }
      currentParagraph = [];
    }
  };

  const flushCodeBlock = () => {
    if (codeBlockContent.length > 0) {
      sections.push({
        type: 'code-block',
        content: codeBlockContent.join('\n'),
        language: codeBlockLanguage,
      });
      codeBlockContent = [];
      codeBlockLanguage = '';
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();

    // Handle code blocks
    if (trimmed.startsWith('```')) {
      if (inCodeBlock) {
        flushCodeBlock();
        inCodeBlock = false;
      } else {
        flushParagraph();
        inCodeBlock = true;
        codeBlockLanguage = trimmed.slice(3).trim();
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockContent.push(line);
      continue;
    }

    // H1 - Title (first one becomes document title)
    if (trimmed.startsWith('# ') && !trimmed.startsWith('## ')) {
      flushParagraph();
      const text = trimmed.slice(2).trim();
      if (!title) {
        title = text;
      } else {
        sections.push({ type: 'heading', level: 1, content: text });
      }
      continue;
    }

    // H2
    if (trimmed.startsWith('## ') && !trimmed.startsWith('### ')) {
      flushParagraph();
      sections.push({ type: 'heading', level: 2, content: trimmed.slice(3).trim() });
      continue;
    }

    // H3
    if (trimmed.startsWith('### ')) {
      flushParagraph();
      sections.push({ type: 'heading', level: 3, content: trimmed.slice(4).trim() });
      continue;
    }

    // Bullet list item
    if (/^[-*•]\s+/.test(trimmed)) {
      flushParagraph();
      const lastSection = sections[sections.length - 1];
      const bulletText = trimmed.replace(/^[-*•]\s+/, '').trim();

      if (lastSection?.type === 'bullets') {
        lastSection.items!.push(bulletText);
      } else {
        sections.push({ type: 'bullets', content: '', items: [bulletText] });
      }
      continue;
    }

    // Numbered list item
    if (/^\d+\.\s+/.test(trimmed)) {
      flushParagraph();
      const lastSection = sections[sections.length - 1];
      const itemText = trimmed.replace(/^\d+\.\s+/, '').trim();

      if (lastSection?.type === 'numbered-list') {
        lastSection.items!.push(itemText);
      } else {
        sections.push({ type: 'numbered-list', content: '', items: [itemText] });
      }
      continue;
    }

    // Empty line = paragraph break
    if (trimmed === '') {
      flushParagraph();
      continue;
    }

    // Regular text - accumulate for paragraph
    currentParagraph.push(trimmed);
  }

  // Flush any remaining content
  flushParagraph();
  if (inCodeBlock) {
    flushCodeBlock();
  }

  // Generate title if not found
  if (!title) {
    title = generateTitleFromContent(sections);
  }

  return {
    title,
    sections,
    metadata: {
      generatedAt: new Date(),
      sourceType,
    },
  };
}

/**
 * Generate a title from document content when no explicit title is found.
 */
function generateTitleFromContent(sections: DocumentSection[]): string {
  // Try to use first heading
  const firstHeading = sections.find(s => s.type === 'heading');
  if (firstHeading) {
    return firstHeading.content;
  }

  // Try to use first paragraph (truncated)
  const firstParagraph = sections.find(s => s.type === 'paragraph');
  if (firstParagraph) {
    const words = firstParagraph.content.split(' ').slice(0, 6);
    return words.join(' ') + (firstParagraph.content.split(' ').length > 6 ? '...' : '');
  }

  return 'Untitled Document';
}

/**
 * Extract a clean, filesystem-safe title for filenames.
 * Removes timestamps, model names, AI meta-text, and special characters.
 */
export function extractDocumentTitle(structure: DocumentStructure): string {
  let title = structure.title;
  
  // Remove AI meta-text that may have leaked into title
  title = title
    .replace(/^(based on|according to|from the|using the|reviewing).*?[,:]/i, '')
    .replace(/\(.*$/g, '') // Remove trailing parentheticals
    .trim();
  
  // Remove common AI prefixes
  title = title
    .replace(/^(here is|here's|this is|the following|below is).*?:/i, '')
    .replace(/^(analysis|summary|report) of:?\s*/i, '')
    .trim();
  
  // Clean for filesystem
  title = title
    .replace(/[<>:"/\\|?*()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  
  // Limit length (word boundary)
  if (title.length > 50) {
    const words = title.split(' ');
    let result = '';
    for (const word of words) {
      if ((result + ' ' + word).trim().length <= 50) {
        result = (result + ' ' + word).trim();
      } else break;
    }
    title = result || title.slice(0, 50);
  }

  return title || 'Document';
}

/**
 * Extract title from raw content for backward compatibility.
 * Used when we don't have a full document structure.
 */
export function extractTitleFromContent(content: string, modelName?: string): string {
  const lowered = content.toLowerCase();

  // Domain-specific patterns (highest priority)
  const domainPatterns = [
    { pattern: /\b(ARO|AI Recommendation Optimization)\b/i, title: 'ARO Analysis' },
    { pattern: /\b(SEO|Search Engine Optimization)\b/i, title: 'SEO Analysis' },
    { pattern: /\b(ROI|Return on Investment)\b/i, title: 'ROI Analysis' },
    { pattern: /\bpatent\s+(research|analysis|search)\b/i, title: 'Patent Research' },
    { pattern: /\bmarket\s+(research|analysis)\b/i, title: 'Market Analysis' },
    { pattern: /\bcompetitor\s+(analysis|research)\b/i, title: 'Competitor Analysis' },
    { pattern: /\bfinancial\s+(analysis|report)\b/i, title: 'Financial Analysis' },
    { pattern: /\bstrateg(y|ic)\s+(plan|analysis)\b/i, title: 'Strategic Plan' },
  ];

  for (const { pattern, title } of domainPatterns) {
    if (pattern.test(content)) return title;
  }

  // Extract first H1 or H2 heading
  const headingMatch = content.match(/^#{1,2}\s+([^\n]+)/m);
  if (headingMatch) {
    const heading = headingMatch[1].replace(/[*#]/g, '').trim();
    if (heading.length > 5 && heading.length < 60) {
      return heading;
    }
  }

  // Extract first numbered section title
  const numberedTitle = content.match(/^1\.\s+\*?\*?([^*\n:]{5,40})/m);
  if (numberedTitle) {
    const extracted = numberedTitle[1].replace(/\*\*/g, '').trim();
    if (extracted.length > 5 && !/^(introduction|overview|summary|background)$/i.test(extracted)) {
      return extracted;
    }
  }

  // Content type patterns
  if (/code|function|programming|javascript|python|typescript/i.test(lowered)) return 'Code Analysis';
  if (/recipe|ingredients|cook|bake/i.test(lowered)) return 'Recipe';
  if (/comparison|compare|versus|vs\b/i.test(lowered)) return 'Comparison';
  if (/research|found|results|sources|citations/i.test(lowered)) return 'Research';
  if (/analysis|analyze|breakdown|assessment/i.test(lowered)) return 'Analysis';
  if (/summary|summarize/i.test(lowered)) return 'Summary';
  if (/guide|tutorial|how to/i.test(lowered)) return 'Guide';

  // Default: use cleaned first line, NEVER model name
  const firstLine = content.split('\n')[0]?.trim();
  if (firstLine && firstLine.length > 5 && firstLine.length < 50) {
    const cleaned = firstLine
      .replace(/[*#]/g, '')
      .replace(/^(based on|according to|from the|using).*?[,:]/i, '')
      .trim();
    if (cleaned.length > 5) {
      return cleaned;
    }
  }

  // Final fallback - generic but clean (NO model names)
  return 'Document';
}
