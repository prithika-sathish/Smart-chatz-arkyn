import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Verify user
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { chatDocumentId } = await req.json();
    if (!chatDocumentId) {
      return new Response(JSON.stringify({ error: 'Missing chatDocumentId' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[promote-chat-document] User ${user.id} promoting document ${chatDocumentId}`);

    // Get the chat document
    const { data: chatDoc, error: docError } = await supabase
      .from('chat_documents')
      .select('*, chats(folder_id)')
      .eq('id', chatDocumentId)
      .eq('user_id', user.id)
      .single();

    if (docError || !chatDoc) {
      console.error('Document not found:', docError);
      return new Response(JSON.stringify({ error: 'Document not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const folderId = chatDoc.chats?.folder_id;
    if (!folderId) {
      return new Response(JSON.stringify({ error: 'Chat has no associated folder' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[promote-chat-document] Folder ID: ${folderId}, File: ${chatDoc.name}`);

    // Check for duplicates using content_hash OR (name + file_size)
    let duplicateQuery = supabase
      .from('documents')
      .select('id, name')
      .eq('folder_id', folderId)
      .eq('user_id', user.id);

    if (chatDoc.content_hash) {
      duplicateQuery = duplicateQuery.eq('content_hash', chatDoc.content_hash);
    } else {
      duplicateQuery = duplicateQuery
        .eq('name', chatDoc.name)
        .eq('file_size', chatDoc.file_size);
    }

    const { data: existingDocs } = await duplicateQuery;

    if (existingDocs && existingDocs.length > 0) {
      console.log(`[promote-chat-document] Duplicate found: ${existingDocs[0].name}`);
      return new Response(JSON.stringify({ 
        status: 'duplicate',
        existingDocument: existingDocs[0],
        message: `A similar document "${existingDocs[0].name}" already exists in this folder`
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Download file from chat-documents bucket
    const { data: fileData, error: downloadError } = await supabase.storage
      .from('chat-documents')
      .download(chatDoc.file_path);

    if (downloadError || !fileData) {
      console.error('Failed to download file:', downloadError);
      return new Response(JSON.stringify({ error: 'Failed to download file' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Upload to documents bucket
    const newFilePath = `${user.id}/${folderId}/${Date.now()}-${chatDoc.name}`;
    const { error: uploadError } = await supabase.storage
      .from('documents')
      .upload(newFilePath, fileData, {
        contentType: chatDoc.file_type,
      });

    if (uploadError) {
      console.error('Failed to upload to documents bucket:', uploadError);
      return new Response(JSON.stringify({ error: 'Failed to copy file' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[promote-chat-document] File copied to ${newFilePath}`);

    // Create document record in documents table
    const { data: newDoc, error: insertError } = await supabase
      .from('documents')
      .insert({
        folder_id: folderId,
        user_id: user.id,
        name: chatDoc.name,
        file_path: newFilePath,
        file_type: chatDoc.file_type,
        file_size: chatDoc.file_size,
        content_hash: chatDoc.content_hash,
        status: 'completed', // Already processed
      })
      .select()
      .single();

    if (insertError || !newDoc) {
      console.error('Failed to create document record:', insertError);
      return new Response(JSON.stringify({ error: 'Failed to create document' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[promote-chat-document] Document record created: ${newDoc.id}`);

    // Copy chunks from chat_document_chunks to document_chunks
    const { data: chatChunks, error: chunksError } = await supabase
      .from('chat_document_chunks')
      .select('*')
      .eq('chat_document_id', chatDocumentId);

    if (chunksError) {
      console.error('Failed to fetch chat chunks:', chunksError);
    } else if (chatChunks && chatChunks.length > 0) {
      console.log(`[promote-chat-document] Copying ${chatChunks.length} chunks`);
      
      for (const chunk of chatChunks) {
        const { error: chunkInsertError } = await supabase
          .from('document_chunks')
          .insert({
            document_id: newDoc.id,
            folder_id: folderId,
            user_id: user.id,
            content: chunk.content,
            chunk_index: chunk.chunk_index,
          });

        if (chunkInsertError) {
          console.error('Failed to copy chunk:', chunkInsertError);
        }
      }
      
      console.log(`[promote-chat-document] Chunks copied successfully`);
    }

    return new Response(JSON.stringify({
      status: 'success',
      document: newDoc,
      message: `"${chatDoc.name}" promoted to folder knowledge pool`,
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[promote-chat-document] Error:', error);
    return new Response(JSON.stringify({ error: errMsg }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
