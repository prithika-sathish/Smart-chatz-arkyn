import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Strict origin allowlist - no wildcards
// Note: Update these for your new deployment domain
const ALLOWED_ORIGINS = [
  'https://brain-booster-space.lovable.app',
  'https://id-preview--a9f8a774-120e-4b22-8025-27633509a1df.lovable.app',
  // Add your new domain here after deployment:
  // 'https://your-new-domain.com',
]

// Reliable file listing via storage.objects table query
async function listAllUserFiles(
  supabase: any,
  bucket: string,
  userIdPrefix: string
): Promise<{ name: string; metadata: Record<string, unknown> }[]> {
  const { data, error } = await supabase
    .from('objects')
    .select('name, metadata')
    .eq('bucket_id', bucket)
    .like('name', `${userIdPrefix}/%`)
  
  if (error) {
    console.error(`[remap] Error listing files from ${bucket}:`, error)
    return []
  }
  
  return data || []
}

// Copy single file with metadata preservation
async function copyFileWithMetadata(
  supabase: any,
  bucket: string,
  oldPath: string,
  newPath: string,
  metadata: Record<string, unknown>
): Promise<boolean> {
  try {
    const { data: fileData, error: downloadError } = await supabase.storage
      .from(bucket)
      .download(oldPath)
    
    if (downloadError || !fileData) {
      console.error(`[remap] Download failed ${bucket}/${oldPath}:`, downloadError)
      return false
    }

    const contentType = (metadata?.mimetype as string) || 'application/octet-stream'

    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(newPath, fileData, {
        contentType,
        cacheControl: (metadata?.cacheControl as string) || '3600',
        upsert: false
      })
    
    if (uploadError) {
      console.error(`[remap] Upload failed ${bucket}/${newPath}:`, uploadError)
      return false
    }

    return true
  } catch (err) {
    console.error(`[remap] Exception copying ${bucket}/${oldPath}:`, err)
    return false
  }
}

serve(async (req) => {
  const origin = req.headers.get('Origin') || ''
  const isAllowedOrigin = ALLOWED_ORIGINS.includes(origin)
  
  const corsHeaders = {
    'Access-Control-Allow-Origin': isAllowedOrigin ? origin : '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-worker-secret',
  }

  if (req.method === 'OPTIONS') {
    if (!isAllowedOrigin) {
      return new Response(null, { status: 403 })
    }
    return new Response(null, { headers: corsHeaders })
  }

  // Security: require valid origin OR worker secret
  const workerSecret = req.headers.get('x-worker-secret')
  const expectedSecret = Deno.env.get('WORKER_SECRET')
  
  if (!isAllowedOrigin && workerSecret !== expectedSecret) {
    console.error('[remap] Unauthorized request - invalid origin and no worker secret')
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'No auth header' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: { user }, error: userError } = await supabaseUser.auth.getUser()
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid user' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const newUserId = user.id
    const userEmail = user.email

    console.log(`[remap] Checking migration for: ${userEmail}`)

    // Check for unmigrated data
    const { data: mapping, error: mappingError } = await supabaseAdmin
      .from('user_email_mapping')
      .select('*')
      .eq('email', userEmail)
      .is('migrated_at', null)
      .single()

    if (mappingError || !mapping) {
      console.log(`[remap] No unmigrated data for ${userEmail}`)
      return new Response(JSON.stringify({ migrated: false, message: 'No data to migrate' }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const oldUserId = mapping.old_user_id
    console.log(`[remap] Starting migration: ${oldUserId} -> ${newUserId}`)

    // ========================================
    // STEP 1: COPY ALL STORAGE FILES (before any DB changes)
    // ========================================
    const buckets = ['documents', 'chat-documents']
    const copiedFiles: { bucket: string; oldPath: string; newPath: string }[] = []

    for (const bucket of buckets) {
      const files = await listAllUserFiles(supabaseAdmin, bucket, oldUserId)
      console.log(`[remap] Found ${files.length} files in ${bucket}/${oldUserId}`)

      for (const file of files) {
        const oldPath = file.name
        const newPath = oldPath.replace(oldUserId, newUserId)
        
        const success = await copyFileWithMetadata(
          supabaseAdmin, bucket, oldPath, newPath, file.metadata || {}
        )
        
        if (!success) {
          // ABORT: Delete any files we already copied and exit
          console.error(`[remap] ABORT: Storage copy failed at ${bucket}/${oldPath}`)
          
          for (const copied of copiedFiles) {
            await supabaseAdmin.storage.from(copied.bucket).remove([copied.newPath])
          }
          
          return new Response(JSON.stringify({ 
            error: 'Storage migration failed',
            failed_at: `${bucket}/${oldPath}`
          }), {
            status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          })
        }
        
        copiedFiles.push({ bucket, oldPath, newPath })
        console.log(`[remap] Copied: ${bucket}/${oldPath}`)
      }
    }

    console.log(`[remap] Storage copy complete: ${copiedFiles.length} files`)

    // ========================================
    // STEP 2: ATOMIC DB REMAP (all tables in one transaction)
    // ========================================
    const { error: dbError } = await supabaseAdmin.rpc('remap_all_user_data', {
      p_old_user_id: oldUserId,
      p_new_user_id: newUserId
    })

    if (dbError) {
      console.error('[remap] DB remap failed:', dbError)
      return new Response(JSON.stringify({ 
        error: 'Database migration failed',
        details: dbError.message
      }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    console.log('[remap] DB tables remapped')

    // ========================================
    // STEP 3: UPDATE FILE PATHS IN DB
    // ========================================
    const { error: pathError } = await supabaseAdmin.rpc('update_file_paths', {
      p_old_user_id: oldUserId,
      p_new_user_id: newUserId
    })

    if (pathError) {
      console.warn('[remap] Warning: File path update failed:', pathError)
    }

    // ========================================
    // STEP 4: DELETE OLD STORAGE FILES (cleanup)
    // ========================================
    for (const bucket of buckets) {
      const oldPaths = copiedFiles
        .filter(f => f.bucket === bucket)
        .map(f => f.oldPath)
      
      if (oldPaths.length > 0) {
        const { error: deleteError } = await supabaseAdmin.storage
          .from(bucket)
          .remove(oldPaths)
        
        if (deleteError) {
          console.warn(`[remap] Warning: Failed to delete old files from ${bucket}`)
        }
      }
    }

    // ========================================
    // STEP 5: MARK AS MIGRATED
    // ========================================
    await supabaseAdmin.rpc('mark_user_migrated', {
      p_old_user_id: oldUserId,
      p_new_user_id: newUserId
    })

    console.log(`[remap] Migration complete for ${userEmail}`)

    return new Response(JSON.stringify({ 
      migrated: true, 
      old_user_id: oldUserId,
      new_user_id: newUserId,
      files_migrated: copiedFiles.length,
      message: 'Migration complete - refreshing'
    }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error: unknown) {
    console.error('[remap] Unhandled error:', error)
    const message = error instanceof Error ? error.message : 'Unknown error'
    return new Response(JSON.stringify({ error: message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
