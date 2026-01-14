import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface ExtractedInsight {
  category: 'decision' | 'calculation' | 'action' | 'specification';
  title: string;
  content: string;
  importance: number;
}

const extractionTool = {
  type: "function",
  function: {
    name: "extract_insights",
    description: "Extract key insights from the conversation that should be remembered for future reference",
    parameters: {
      type: "object",
      properties: {
        insights: {
          type: "array",
          description: "List of extracted insights. Only include genuinely important information worth remembering.",
          items: {
            type: "object",
            properties: {
              category: { 
                type: "string", 
                enum: ["decision", "calculation", "action", "specification"],
                description: "decision=choices made, calculation=numbers/amounts/formulas, action=todo items/next steps, specification=technical specs/requirements"
              },
              title: { 
                type: "string", 
                maxLength: 100,
                description: "Short descriptive title for this memory" 
              },
              content: { 
                type: "string", 
                maxLength: 500,
                description: "The actual information to remember" 
              },
              importance: { 
                type: "number", 
                minimum: 1, 
                maximum: 5,
                description: "1=minor, 3=moderate, 5=critical. Only save items with importance >= 3"
              }
            },
            required: ["category", "title", "content", "importance"]
          }
        }
      },
      required: ["insights"]
    }
  }
};

async function extractInsights(
  messages: Message[],
  assistantResponse: string,
  apiKey: string
): Promise<ExtractedInsight[]> {
  // Build conversation summary for extraction
  const recentMessages = messages.slice(-6); // Last 6 messages for context
  const conversationText = recentMessages
    .map(m => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n\n');

const systemPrompt = `You are an AI that extracts ONLY critical information worth remembering from conversations.

Categories (use ONLY these 4):
- decision: Key choices or decisions made
- calculation: Numbers, amounts, BUDGETS, costs, prices, percentages, formulas
- action: Action items, next steps, or todos
- specification: Technical specs, requirements, or constraints

EXAMPLES TO CAPTURE:
- "budget is ₹52,000" → calculation, importance 5
- "we decided React" → decision, importance 4
- "deadline Friday" → action, importance 4
- "$500 for marketing" → calculation, importance 5

RULES:
- Extract MAXIMUM 3 insights per conversation
- ONLY extract genuinely important, specific information
- Skip general discussion, greetings, or chitchat
- Importance 3-5: facts/decisions that should be remembered
- If nothing important, return empty array []

Each insight MUST have:
- A unique, descriptive title (for dedup)
- Concise content (max 300 chars)
- Importance >= 3`;

  const userPrompt = `Conversation context:
${conversationText}

Latest assistant response:
${assistantResponse}

Extract any important insights worth remembering. If nothing is important enough, return an empty array.`;

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      tools: [extractionTool],
      tool_choice: { type: "function", function: { name: "extract_insights" } },
      max_tokens: 1000,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[extractInsights] OpenAI error:', response.status, errorText);
    return [];
  }

  const result = await response.json();
  const toolCall = result.choices?.[0]?.message?.tool_calls?.[0];
  
  if (!toolCall?.function?.arguments) {
    console.log('[extractInsights] No tool call in response');
    return [];
  }

  try {
    const parsed = JSON.parse(toolCall.function.arguments);
    return parsed.insights || [];
  } catch (e) {
    console.error('[extractInsights] Failed to parse tool response:', e);
    return [];
  }
}

// Simple text similarity check (Jaccard on word sets)
function calculateSimilarity(text1: string, text2: string): number {
  const words1 = new Set(text1.toLowerCase().split(/\s+/).filter(w => w.length > 3));
  const words2 = new Set(text2.toLowerCase().split(/\s+/).filter(w => w.length > 3));
  
  const intersection = new Set([...words1].filter(x => words2.has(x)));
  const union = new Set([...words1, ...words2]);
  
  return union.size > 0 ? intersection.size / union.size : 0;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
    if (!OPENAI_API_KEY) {
      console.error('[extractMemory] OPENAI_API_KEY not configured');
      return new Response(JSON.stringify({ error: 'OPENAI_API_KEY not configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { folderId, chatId, messages, assistantResponse, model } = await req.json();
    
    if (!folderId || !chatId || !messages?.length || !assistantResponse) {
      return new Response(JSON.stringify({ error: 'Missing required fields' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[extractMemory] Processing for folder ${folderId}, chat ${chatId}`);

    // Extract insights from the conversation
    const insights = await extractInsights(messages, assistantResponse, OPENAI_API_KEY);
    
    if (!insights.length) {
      console.log('[extractMemory] No insights extracted');
      return new Response(JSON.stringify({ success: true, saved: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[extractMemory] Extracted ${insights.length} potential insights`);

    // Filter by importance threshold (lowered to 3) and limit to max 3
    const importantInsights = insights.filter(i => i.importance >= 3).slice(0, 3);
    
    if (!importantInsights.length) {
      console.log('[extractMemory] No insights met importance threshold (>= 3)');
      return new Response(JSON.stringify({ success: true, saved: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Fetch existing memories for duplicate check (both title and content)
    const { data: existingMemories } = await supabase
      .from('folder_memory')
      .select('title, content')
      .eq('folder_id', folderId)
      .eq('user_id', user.id);

    const existingContents = existingMemories?.map(m => m.content) || [];
    const existingTitles = new Set(existingMemories?.map(m => m.title.toLowerCase().trim()) || []);
    
    // Content hash function for dedup
    const contentHash = (text: string) => 
      text.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 100);
    const existingHashes = new Set(existingContents.map(contentHash));

    // Save non-duplicate insights
    let savedCount = 0;
    for (const insight of importantInsights) {
      // Check for duplicates using title, content hash, and similarity
      const insightTitleLower = insight.title.toLowerCase().trim();
      const insightHash = contentHash(insight.content);
      
      const isDuplicate = existingTitles.has(insightTitleLower) ||
        existingHashes.has(insightHash) ||
        existingContents.some(existing => calculateSimilarity(existing, insight.content) > 0.7);

      if (isDuplicate) {
        console.log(`[extractMemory] Skipping duplicate: ${insight.title}`);
        continue;
      }
      
      // Add to sets to prevent duplicates within batch
      existingTitles.add(insightTitleLower);
      existingHashes.add(insightHash);

      const { error: insertError } = await supabase
        .from('folder_memory')
        .insert({
          folder_id: folderId,
          chat_id: chatId,
          user_id: user.id,
          category: insight.category,
          title: insight.title,
          content: insight.content,
          model: model || null,
          metadata: { 
            importance: insight.importance,
            auto_extracted: true 
          }
        });

      if (insertError) {
        console.error('[extractMemory] Insert error:', insertError);
      } else {
        savedCount++;
        existingContents.push(insight.content); // Prevent duplicates within batch
        console.log(`[extractMemory] Saved: [${insight.category}] ${insight.title}`);
      }
    }

    console.log(`[extractMemory] Complete: saved ${savedCount}/${importantInsights.length} insights`);

    return new Response(JSON.stringify({ 
      success: true, 
      extracted: insights.length,
      saved: savedCount,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('[extractMemory] Error:', e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
