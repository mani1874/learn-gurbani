#!/usr/bin/env python3
"""
Shows the raw Unicode codepoints of tokens extracted from the PDF
around any word containing a virama (੍) — helps diagnose pairi rara issues.
"""
import pdfplumber

PDF_PATH = "word-list.pdf"
VIRAMA = '\u0A4D'
RARA = '\u0A30'

def codepoints(s):
    return ' '.join(f'U+{ord(c):04X}({c})' for c in s)

found = 0
with pdfplumber.open(PDF_PATH) as pdf:
    for page in pdf.pages:
        text = page.extract_text()
        if not text:
            continue
        tokens = text.split()
        for i, token in enumerate(tokens):
            if VIRAMA in token or (RARA in token and len(token) > 1):
                # Print surrounding context
                context = tokens[max(0, i-1): i+3]
                print(f"\nToken [{i}]: {token}")
                print(f"  Codepoints: {codepoints(token)}")
                print(f"  Context: {context}")
                found += 1
                if found >= 20:
                    break
        if found >= 20:
            break

print(f"\nShowed {found} tokens with virama or rara.")
