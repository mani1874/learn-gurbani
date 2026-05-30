#!/usr/bin/env python3
import requests
from bs4 import BeautifulSoup

BASE_URL = "https://www.srigranth.org/servlet/gurbani.dictionary"
WORDS = ['ੴ', 'ਉਆ', 'ਉਆਹਿ']

for word in WORDS:
    print(f"\n{'='*60}")
    print(f"WORD: {word}")
    print('='*60)
    response = requests.post(BASE_URL, data={'Action': 'Dictionary', 'Param': word}, timeout=15)
    response.encoding = 'utf-8'
    soup = BeautifulSoup(response.text, 'html.parser')
    # Find the SGGS dictionary table and print its raw text
    for table in soup.find_all('table'):
        header = table.find('font', size='-1')
        if header and 'SGGS' in header.get_text():
            for br in table.find_all('br'):
                br.replace_with('\n')
            print(table.get_text())
            break
    else:
        print("No SGGS entry found on page")
