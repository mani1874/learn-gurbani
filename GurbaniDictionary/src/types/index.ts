export interface GurbaniExample {
  line: string;
  reference: string;
}

export interface DictionaryEntry {
  id: number | string;
  word: string;
  romanised: string;
  english: string;
  punjabi: string;
  examples: GurbaniExample[];
}
