import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const SRIGRANTH_URL = 'https://www.srigranth.org/servlet/gurbani.dictionary'

interface GurbaniExample {
  line: string
  reference: string
}

interface DictionaryEntry {
  word: string
  romanised: string
  english: string
  punjabi: string
  examples: GurbaniExample[]
}

function isGurmukhi(char: string): boolean {
  const code = char.charCodeAt(0)
  return code >= 0x0A00 && code <= 0x0A7F
}

function isLatinLetter(char: string): boolean {
  const c = char.charCodeAt(0)
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122)
}

function cleanHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
}

function getAllSections(html: string, fromIndex: number): string[] {
  const sections: string[] = []
  let searchFrom = fromIndex
  while (true) {
    const fontStart = html.toLowerCase().indexOf('#080844', searchFrom)
    if (fontStart === -1) break
    const contentStart = html.indexOf('>', fontStart) + 1
    const contentEnd = html.indexOf('</font>', contentStart)
    if (contentEnd === -1) break
    let clean = cleanHtml(html.slice(contentStart, contentEnd))
    // Strip section-header text that bleeds in from adjacent table markup
    const sggsMarker = clean.indexOf('SGGS Gurmukhi')
    if (sggsMarker !== -1) clean = clean.slice(0, sggsMarker).trim()
    const mkMarker = clean.indexOf('Mahan Kosh Encyclopedia')
    if (mkMarker !== -1) clean = clean.slice(0, mkMarker).trim()
    if (clean) sections.push(clean)
    searchFrom = contentEnd
  }
  return sections
}

function parseDandaSection(raw: string): { romanised: string; punjabi: string; english: string; examplePart: string } | null {
  // Split off examples
  let defPart: string
  let examplePart = ''
  const exIdx = raw.search(/ਉਦਾਹਰਨ/)
  if (exIdx !== -1) {
    defPart = raw.slice(0, exIdx).trim()
    examplePart = raw.slice(exIdx)
  } else {
    defPart = raw
  }

  // Romanised is everything before the first Gurmukhi character
  let gurmukhiStart = -1
  for (let i = 0; i < defPart.length; i++) {
    if (isGurmukhi(defPart[i])) { gurmukhiStart = i; break }
  }
  if (gurmukhiStart === -1) {
    // Section uses legacy font encoding (Latin chars representing Gurmukhi) — no Unicode Gurmukhi present.
    // Still extract the romanised from before the danda so other sections can supply the definition.
    const dandaIdx = defPart.indexOf('।')
    if (dandaIdx === -1) return null
    const legacyRomanised = defPart.slice(0, dandaIdx).trim().replace(/[\s\d\.,\(\)]+$/, '').trim()
    if (!legacyRomanised) return null
    return { romanised: legacyRomanised, punjabi: '', english: '', examplePart }
  }

  const romanised = defPart.slice(0, gurmukhiStart).trim().replace(/[\s\d\.,\(\)]+$/, '').trim()
  if (!romanised) return null

  const body = defPart.slice(gurmukhiStart)

  // Find the danda where the following text (after optional "N. ") starts with a Latin letter
  let splitIdx = -1
  let pos = 0
  while (pos < body.length) {
    const di = body.indexOf('।', pos)
    if (di === -1) break
    const after = body.slice(di + 1).trimStart().replace(/^\d+[.,]\s*/, '')
    if (after.length > 0 && isLatinLetter(after[0])) { splitIdx = di; break }
    pos = di + 1
  }

  let punjabi: string
  let english: string

  if (splitIdx === -1) {
    punjabi = body.replace(/\d+\.\s*/g, '').split('।').map((s: string) => s.trim()).filter(Boolean).join('; ')
    english = ''
  } else {
    punjabi = body.slice(0, splitIdx).replace(/\d+\.\s*/g, '').split('।').map((s: string) => s.trim()).filter(Boolean).join('; ')
    english = body.slice(splitIdx + 1).replace(/\d+[.,]\s*/g, '').replace(/\s+/g, ' ').trim().replace(/\.$/, '')
    // Discard if Gurmukhi characters are present — indicates inline examples mixed in, not pure English
    if ([...english].some((c: string) => isGurmukhi(c))) english = ''
  }

  return { romanised, punjabi, english, examplePart }
}

function parseEntry(word: string, html: string): DictionaryEntry | null {
  const sggsIndex = html.indexOf('SGGS Gurmukhi/Hindi to Punjabi-English/Hindi Dictionary')
  // Some words only have the English section (no Punjabi/Hindi entry) — fall back to page start
  const sections = getAllSections(html, Math.max(0, sggsIndex))
  if (sections.length === 0) return null

  let romanised = ''
  let punjabi = ''
  let english = ''
  let examplePart = ''

  for (const section of sections) {
    if (section.includes('।')) {
      // Section has Gurmukhi definitions with dandas — parse it for romanised/punjabi/english
      const parsed = parseDandaSection(section)
      if (!parsed) continue
      if (!romanised) romanised = parsed.romanised
      if (!punjabi) punjabi = parsed.punjabi
      if (!english) english = parsed.english
      if (!examplePart) examplePart = parsed.examplePart
    } else if (section.includes('ਉਦਾਹਰਨ')) {
      // Romanised + optional Punjabi definition + examples (no danda separator)
      const exIdx = section.indexOf('ਉਦਾਹਰਨ')
      const beforeEx = section.slice(0, exIdx).trim()
      if (!romanised || !punjabi) {
        // Split on the first Gurmukhi character: Latin prefix = romanised, Gurmukhi suffix = punjabi
        let gurmukhiStart = -1
        for (let i = 0; i < beforeEx.length; i++) {
          if (isGurmukhi(beforeEx[i])) { gurmukhiStart = i; break }
        }
        if (gurmukhiStart !== -1) {
          if (!romanised) romanised = beforeEx.slice(0, gurmukhiStart).trim().replace(/[\s\d\.,\(\)]+$/, '').trim()
          if (!punjabi) punjabi = beforeEx.slice(gurmukhiStart).trim().replace(/[\s\d\.,\(\)]+$/, '').trim()
        } else if (!romanised) {
          // No Gurmukhi — just a romanised form, no Punjabi definition
          const extracted = beforeEx.replace(/[\s\d\.,\(\)]+$/, '').trim()
          if (extracted && isLatinLetter(extracted[0])) romanised = extracted
        }
      }
      if (!examplePart) examplePart = section.slice(exIdx)
    } else if (!english) {
      // No dandas, no examples — check if this is a Latin-only English section
      // Strip trailing bylines/section headers and numbered prefixes
      const bylineIdx = section.indexOf('SGGS Gurmukhi')
      const mkIdx = section.indexOf('Mahan Kosh')
      const endIdx = [bylineIdx, mkIdx].filter(i => i !== -1).reduce((a, b) => Math.min(a, b), section.length)
      const text = section.slice(0, endIdx).trim()
      const firstWord = text.replace(/^\d+\.\s*/, '').trimStart()
      if (firstWord.length > 0 && isLatinLetter(firstWord[0])) {
        english = text.replace(/\d+\.\s*/g, '').replace(/\s+/g, ' ').trim().replace(/\.$/, '')
      }
    }

    if (romanised && punjabi && english) break
  }

  if (!romanised && !english) return null
  if (!punjabi) punjabi = word  // fallback when Punjabi definition is absent or legacy-encoded

  // Examples: each Gurbani line sits on its own \n-separated line ending with ॥
  const examples: GurbaniExample[] = []
  for (const exLine of examplePart.split('\n')) {
    if (!exLine.includes('॥')) continue
    const parts = exLine.split('॥')
    const line = parts[0]
      .replace(/ਉਦਾਹਰਨ[ਾ:]?\s*/g, '')
      .replace(/^\s*\d+\.\s*/, '')
      .trim()
    if (!line) continue
    const refRaw = (parts[1] || '').trim()
    // Strip leading Punjabi meaning "(ਅਰਥ). " before the source reference
    const reference = refRaw
      .replace(/^\([^)]*\)\.\s*/, '')
      .replace(/\.$/, '')
      .replace('(P:', '(Ang:')
      .trim()
    if (reference) examples.push({ line, reference })
  }

  return { word, romanised, punjabi, english, examples }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const url = new URL(req.url)
    const word = url.searchParams.get('word')

    if (!word) {
      return new Response(
        JSON.stringify({ error: 'Missing word parameter' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    // Check DB cache first
    const { data: existing } = await supabase
      .from('dictionary')
      .select('*')
      .eq('word', word)
      .maybeSingle()

    if (existing) {
      return new Response(
        JSON.stringify(existing),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Scrape srigranth.org live
    const body = new URLSearchParams({ Action: 'Dictionary', Param: word })
    const response = await fetch(SRIGRANTH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://www.srigranth.org/',
      },
      body: body.toString(),
    })

    const html = await response.text()

    if (html.includes('No search results found')) {
      return new Response(
        JSON.stringify({ error: 'No results found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const entry = parseEntry(word, html)

    if (!entry) {
      return new Response(
        JSON.stringify({ error: 'Could not parse entry' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Cache in DB for future lookups, return the inserted record (includes id)
    const { data: inserted } = await supabase
      .from('dictionary')
      .insert(entry)
      .select()
      .single()

    return new Response(
      JSON.stringify(inserted ?? entry),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
