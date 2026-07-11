#!/usr/bin/env python3
"""
Gurbani Dictionary Scraper
Extracts Gurmukhi words from a PDF and fetches definitions from srigranth.org
Outputs:
  - dictionary.json   : complete, clean entries
  - incomplete.json   : entries with missing or unparseable data
"""

import argparse
import json
import os
import random
import sys
import time
import requests
import pdfplumber
from bs4 import BeautifulSoup

# Force UTF-8 output so Gurmukhi prints correctly on Windows consoles
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')

# ── Configuration ──────────────────────────────────────────────────────────────
PDF_PATH      = "word-list.pdf"
REQUEST_DELAY = 10.0         # base seconds between requests (slow to avoid rate-limit)
REQUEST_JITTER = 1.0         # random ± seconds added to delay
MAX_CONSECUTIVE_EMPTY = 3    # abort scrape if this many empty responses in a row
MAX_REQUEST_ERRORS = 5       # abort scrape if this many total request errors
BASE_URL      = "https://www.srigranth.org/servlet/gurbani.dictionary"
USER_AGENT    = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                 "AppleWebKit/537.36 (KHTML, like Gecko) "
                 "Chrome/120.0.0.0 Safari/537.36")
# ──────────────────────────────────────────────────────────────────────────────

SIHARI = '\u0A3F'
VIRAMA = '\u0A4D'
RARA = '\u0A30'
TIPPI = '\u0A70'
BINDI = '\u0A02'
GURMUKHI_CONSONANTS = set(chr(c) for c in range(0x0A15, 0x0A3A)) | {'ੜ'}

# Vowel signs (matras) that should never appear as standalone words
GURMUKHI_VOWEL_SIGNS = set('\u0A3E\u0A3F\u0A40\u0A41\u0A42\u0A47\u0A48\u0A4B\u0A4C\u0A02\u0A70\u0A71\u0A4D')

# Dependent vowel signs only (no tippi/bindi/virama) \u2014 used for nasal-reorder detection
GURMUKHI_DEP_VOWELS = set('\u0A3E\u0A3F\u0A40\u0A41\u0A42\u0A47\u0A48\u0A4B\u0A4C')


def normalize_gurmukhi(text):
    """Fix common PDF Gurmukhi encoding issues, in two passes:

    Pass 1 (per-character order fix):
      - Sihari (ਿ) appearing before its consonant instead of after

    Pass 2 (structural cluster fixes, applied to already-ordered text):
      - Pairi rara stored as C + ਰ + ੍ → C + ੍ + ਰ
      - Tippi/Bindi mis-ordered as C1 + C2 + nasal + V → C1 + nasal + C2 + V
        (PDF places the nasal after the next consonant+vowel cluster instead
        of directly after the consonant it actually nasalises)

    The two-pass order matters: pass 2 relies on sihari being already at its
    correct position, otherwise the tippi rule misfires on words where the
    sihari (a dep vowel) appears between the tippi and the consonant it
    actually belongs to.
    """
    # Pass 1: move misplaced sihari to after its consonant
    chars = []
    i = 0
    while i < len(text):
        if text[i] == SIHARI and i + 1 < len(text) and text[i + 1] in GURMUKHI_CONSONANTS:
            chars.append(text[i + 1])
            chars.append(SIHARI)
            i += 2
        else:
            chars.append(text[i])
            i += 1
    text = ''.join(chars)

    # Pass 2: structural cluster fixes
    result = []
    i = 0
    while i < len(text):
        # Fix pairi rara: C + ਰ + ੍ → C + ੍ + ਰ
        if (text[i] in GURMUKHI_CONSONANTS
                and i + 2 < len(text)
                and text[i + 1] == RARA
                and text[i + 2] == VIRAMA):
            result.append(text[i])
            result.append(VIRAMA)
            result.append(RARA)
            i += 3
        # Fix mis-ordered tippi/bindi: C1 + C2 + (ੰ|ਂ) + V → C1 + nasal + C2 + V
        elif (text[i] in GURMUKHI_CONSONANTS
                and i + 3 < len(text)
                and text[i + 1] in GURMUKHI_CONSONANTS
                and text[i + 2] in (TIPPI, BINDI)
                and text[i + 3] in GURMUKHI_DEP_VOWELS):
            result.append(text[i])         # C1
            result.append(text[i + 2])     # nasal
            result.append(text[i + 1])     # C2
            result.append(text[i + 3])     # vowel sign
            i += 4
        else:
            result.append(text[i])
            i += 1
    text = ''.join(result)

    # Pass 3: drop any vowel sign that immediately follows another vowel sign
    cleaned = []
    for c in text:
        if c in GURMUKHI_VOWEL_SIGNS and cleaned and cleaned[-1] in GURMUKHI_VOWEL_SIGNS:
            continue
        cleaned.append(c)
    return ''.join(cleaned)


def is_gurmukhi(text):
    """Return True if text contains Gurmukhi Unicode characters."""
    return any('\u0A00' <= c <= '\u0A7F' for c in text)


def extract_words_from_pdf(pdf_path):
    """Extract all unique Gurmukhi words from the PDF, normalised."""
    words = []
    seen = set()
    with pdfplumber.open(pdf_path) as pdf:
        total = len(pdf.pages)
        for i, page in enumerate(pdf.pages, 1):
            print(f"  Reading page {i}/{total}...", end='\r')
            text = page.extract_text()
            if not text:
                continue
            tokens = text.split()
            for j, token in enumerate(tokens):
                token = token.strip()
                if not is_gurmukhi(token):
                    continue
                # If token is only vowel signs, merge it onto the previous word
                if all(c in GURMUKHI_VOWEL_SIGNS for c in token):
                    if words:
                        prev = words.pop()
                        if prev in seen:
                            seen.discard(prev)
                        token = prev + token
                token = normalize_gurmukhi(token)
                if token not in seen:
                    seen.add(token)
                    words.append(token)
    print()
    return words


_session = None


def _get_session():
    """Lazily build a persistent session with browser-like headers."""
    global _session
    if _session is None:
        _session = requests.Session()
        _session.headers.update({
            'User-Agent': USER_AGENT,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-GB,en;q=0.9',
            'Referer': 'https://www.srigranth.org/',
        })
    return _session


def fetch_definition(word):
    """POST the word to srigranth.org and return the HTML response.
    Returns:
      - HTML string on success
      - None on exception (network error)
      - '' (empty string) when the server returns an empty body (rate-limited)
    """
    try:
        response = _get_session().post(
            BASE_URL,
            data={'Action': 'Dictionary', 'Param': word},
            timeout=15,
        )
        response.encoding = 'utf-8'
        return response.text
    except requests.RequestException as e:
        print(f"  Request error: {e}")
        return None


def has_no_results(html):
    """Return True if the site says no results were found for this word."""
    return 'No search results found' in html


def parse_sggs_entry(word, html):
    """
    Parse the 'SGGS Gurmukhi/Hindi to Punjabi-English/Hindi Dictionary' entry.
    Returns a complete dict or None if any required field is missing.
    """
    soup = BeautifulSoup(html, 'html.parser')

    # Find the correct dictionary table
    target_font = None
    for table in soup.find_all('table'):
        header = table.find('font', size='-1')
        if header and 'SGGS Gurmukhi/Hindi to Punjabi-English/Hindi Dictionary' in header.get_text():
            target_font = table.find('font', attrs={'color': '#080844'})
            break

    if not target_font:
        return None, 'no_sggs_entry'

    # Replace <br> with newlines then get plain text
    for br in target_font.find_all('br'):
        br.replace_with('\n')
    raw = target_font.get_text()

    # Must contain danda (।) to separate Punjabi from English
    if '।' not in raw:
        return None, 'no_danda'

    # Split on ਉਦਾਹਰਨ: if present, otherwise no example
    if 'ਉਦਾਹਰਨ:' in raw:
        def_part, example_part = raw.split('ਉਦਾਹਰਨ:', 1)
        example_part = example_part.strip()
    else:
        def_part = raw
        example_part = ''

    def_part = def_part.strip()

    before_dand, after_dand = def_part.split('।', 1)
    before_dand = before_dand.strip()
    after_dand = after_dand.strip()

    # Extract romanised (Latin text before first Gurmukhi character)
    romanised = ''
    punjabi_start = 0
    for i, char in enumerate(before_dand):
        if '\u0A00' <= char <= '\u0A7F':
            romanised = before_dand[:i].strip().rstrip('.')
            punjabi_start = i
            break

    punjabi = before_dand[punjabi_start:].strip()
    english = after_dand.strip().rstrip('.')

    # Parse examples as array of {line, reference} pairs
    examples = []
    if example_part:
        if '॥' in example_part:
            # Each pair: "[Gurmukhi line] ॥ [Reference]"
            # Split on ॥ — odd indices are references, even are lines
            chunks = example_part.split('॥')
            i = 0
            while i < len(chunks) - 1:
                line = chunks[i].strip()
                reference = chunks[i + 1].strip().rstrip('.').replace('(P:', '(Ang:')
                # Reference may be followed by another line — take only up to newline
                reference = reference.split('\n')[0].strip()
                if line and reference:
                    examples.append({'line': line, 'reference': reference})
                i += 2
        else:
            # Fall back: split on '. ' and pair Gurmukhi segments with Latin ones
            segments = [s.strip() for s in example_part.split('. ') if s.strip()]
            gurmukhi_buf = []
            for seg in segments:
                if is_gurmukhi(seg):
                    gurmukhi_buf.append(seg)
                elif gurmukhi_buf:
                    examples.append({
                        'line': '. '.join(gurmukhi_buf),
                        'reference': seg.rstrip('.').replace('(P:', '(Ang:'),
                    })
                    gurmukhi_buf = []

    # Require at minimum: romanised, punjabi, english
    missing = [k for k, v in {
        'romanised': romanised,
        'punjabi': punjabi,
        'english': english,
    }.items() if not v]

    if missing:
        return None, f"missing_fields: {', '.join(missing)}"

    return {
        'word': word,
        'romanised': romanised,
        'punjabi': punjabi,
        'english': english,
        'examples': examples,
    }, None


def load_json(path):
    if os.path.exists(path):
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    return []


def save_json(path, data):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def load_progress(path):
    if os.path.exists(path):
        with open(path, 'r', encoding='utf-8') as f:
            return set(json.load(f).get('processed', []))
    return set()


def save_progress(path, processed):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump({'processed': list(processed)}, f, ensure_ascii=False)


def main():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))

    parser = argparse.ArgumentParser(description='Gurbani Dictionary Scraper')
    parser.add_argument('--letter', type=str, default=None,
                        help='Process only words starting with this Gurmukhi letter (e.g. ਉ). Omit to process all.')
    parser.add_argument('--test', type=int, nargs='?', const=10, default=None,
                        help='Test mode: process only the first N words of the batch (default 10).')
    args = parser.parse_args()

    letter = args.letter
    suffix = f'_{letter}' if letter else ''
    output_complete   = f'dictionary{suffix}.json'
    output_incomplete = f'incomplete{suffix}.json'
    progress_file     = f'progress{suffix}.json'

    print("Gurbani Dictionary Scraper")
    print("==========================")
    if letter:
        print(f"Letter batch : {letter}")
    print(f"Complete out : {output_complete}")
    print(f"Incomplete out: {output_incomplete}\n")

    complete  = load_json(output_complete)
    incomplete = load_json(output_incomplete)
    processed  = load_progress(progress_file)

    print(f"Extracting words from {PDF_PATH}...")
    all_words = extract_words_from_pdf(PDF_PATH)
    print(f"Found {len(all_words)} unique Gurmukhi words in PDF")

    # Filter to the requested letter batch
    if letter:
        words = [w for w in all_words if w.startswith(letter)]
        print(f"Words starting with '{letter}': {len(words)}")
    else:
        words = all_words

    remaining = [w for w in words if w not in processed]
    print(f"Already processed: {len(processed)}")
    print(f"Remaining: {len(remaining)}\n")

    if args.test is not None:
        remaining = remaining[:args.test]
        print(f"TEST MODE — processing first {args.test} words only\n")

    consecutive_empty = 0
    total_request_errors = 0
    aborted = False

    for i, word in enumerate(remaining, 1):
        print(f"[{i}/{len(remaining)}] {word}", end=' ... ')

        html = fetch_definition(word)

        # Treat empty response as rate-limit signal: do NOT mark processed,
        # do NOT add to incomplete — leave it for retry on next run.
        if html == '':
            consecutive_empty += 1
            print(f"EMPTY RESPONSE ({consecutive_empty}/{MAX_CONSECUTIVE_EMPTY})")
            if consecutive_empty >= MAX_CONSECUTIVE_EMPTY:
                print(f"\n!! Aborting: {MAX_CONSECUTIVE_EMPTY} consecutive empty responses. Likely rate-limited.")
                print("   Wait, change IP, or slow down REQUEST_DELAY then re-run — these words will be retried.")
                aborted = True
                break
            time.sleep(REQUEST_DELAY + random.uniform(-REQUEST_JITTER, REQUEST_JITTER))
            continue

        consecutive_empty = 0

        if html is None:
            total_request_errors += 1
            incomplete.append({'word': word, 'reason': 'request_error'})
            print(f"FAILED (request_error) [{total_request_errors}/{MAX_REQUEST_ERRORS}]")
            if total_request_errors >= MAX_REQUEST_ERRORS:
                print(f"\n!! Aborting: {MAX_REQUEST_ERRORS} total request errors. Check your connection.")
                processed.add(word)
                aborted = True
                break
        elif has_no_results(html):
            incomplete.append({'word': word, 'reason': 'no_results'})
            print("SKIPPED (no_results)")
        else:
            entry, reason = parse_sggs_entry(word, html)
            if entry:
                complete.append(entry)
                print(f"OK — {entry['english'][:50]}")
            else:
                incomplete.append({'word': word, 'reason': reason})
                print(f"SKIPPED ({reason})")

        processed.add(word)

        if i % 10 == 0:
            save_json(output_complete, complete)
            save_json(output_incomplete, incomplete)
            save_progress(progress_file, processed)
            print(f"  ── saved ({len(complete)} complete, {len(incomplete)} incomplete) ──")

        time.sleep(REQUEST_DELAY + random.uniform(-REQUEST_JITTER, REQUEST_JITTER))

    # Final save
    save_json(output_complete, complete)
    save_json(output_incomplete, incomplete)
    save_progress(progress_file, processed)

    print(f"\n{'Aborted' if aborted else 'Finished'}!")
    print(f"  Complete entries  : {len(complete)}")
    print(f"  Incomplete entries: {len(incomplete)}")


if __name__ == '__main__':
    main()
