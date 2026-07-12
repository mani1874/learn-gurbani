import { StatusBar } from 'expo-status-bar';
import { useState, useEffect, useMemo, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  FlatList,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Platform,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { DictionaryEntry } from './src/types';
import Logo from './src/components/Logo';
import { supabase } from './src/lib/supabase';

const COLORS = {
  background: '#0D1B2A',
  card: '#1B2E45',
  cardBorder: '#2A4060',
  orange: '#F5C518',
  orangeLight: '#FFE066',
  textPrimary: '#E5E5E5',
  textMuted: '#7A9BBF',
  inputBackground: '#162435',
  divider: '#2A4060',
};

function SplashScreen({ onDone }: { onDone: () => void }) {
  const opacity = useMemo(() => new Animated.Value(1), []);

  useEffect(() => {
    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 600,
        useNativeDriver: true,
      }).start(onDone);
    }, 2000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Animated.View style={[styles.splashContainer, { opacity }]}>
      <StatusBar style="light" />
      <Logo size={180} />
    </Animated.View>
  );
}

const LOOKUP_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/lookup`;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

async function lookupOnline(word: string): Promise<DictionaryEntry | null> {
  try {
    const res = await fetch(`${LOOKUP_URL}?word=${encodeURIComponent(word)}`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DictionaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEntry, setSelectedEntry] = useState<DictionaryEntry | null>(null);
  const searchIdRef = useRef(0);
  const edgeFnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load initial word list on mount
  useEffect(() => {
    const fetchInitial = async () => {
      const { data } = await supabase
        .from('dictionary')
        .select('*')
        .order('word')
        .limit(50);
      if (data) setResults(data as DictionaryEntry[]);
      setLoading(false);
    };
    fetchInitial();
  }, []);

  // Search DB, fall back to live lookup if no results
  useEffect(() => {
    if (edgeFnTimerRef.current) clearTimeout(edgeFnTimerRef.current);

    if (!query.trim()) {
      const myId = ++searchIdRef.current;
      const refetch = async () => {
        setLoading(true);
        const { data } = await supabase
          .from('dictionary')
          .select('*')
          .order('word')
          .limit(50);
        if (myId !== searchIdRef.current) return;
        if (data) setResults(data as DictionaryEntry[]);
        setLoading(false);
      };
      refetch();
      return;
    }

    const q = query.trim();

    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    const myId = ++searchIdRef.current;

    const search = async () => {
      setLoading(true);
      const { data } = await supabase
        .from('dictionary')
        .select('*')
        .ilike('word', `${q}%`)
        .limit(50);

      if (myId !== searchIdRef.current) return;

      if (data && data.length > 0) {
        setResults(data as DictionaryEntry[]);
        setLoading(false);
      } else {
        // Clear stale results so the spinner shows while we wait for live lookup
        setResults([]);
        // Debounce the live lookup to avoid spamming on every keystroke
        edgeFnTimerRef.current = setTimeout(async () => {
          const entry = await lookupOnline(q);
          if (myId !== searchIdRef.current) return;
          setResults(entry ? [entry] : []);
          setLoading(false);
        }, 400);
      }
    };
    search();
  }, [query]);

  if (showSplash) {
    return <SplashScreen onDone={() => setShowSplash(false)} />;
  }

  if (selectedEntry) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="light" />
        <View style={styles.header}>
          <TouchableOpacity onPress={() => setSelectedEntry(null)} style={styles.backButton}>
            <Text style={styles.backButtonText}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Definition</Text>
          <View style={styles.backButton} />
        </View>

        <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailContent}>
          <Text style={styles.detailWord}>{selectedEntry.word}</Text>
          <Text style={styles.detailRomanised}>{selectedEntry.romanised}</Text>

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>English</Text>
            <Text style={styles.sectionBody}>{selectedEntry.english}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>ਪੰਜਾਬੀ</Text>
            <Text style={styles.sectionBody}>{selectedEntry.punjabi}</Text>
          </View>

          {selectedEntry.examples.length > 0 && (
            <>
              <View style={styles.divider} />
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>
                  {selectedEntry.examples.length > 1 ? 'Examples from Guru Granth Sahib Ji' : 'Example from Guru Granth Sahib Ji'}
                </Text>
                {selectedEntry.examples.map((ex, i) => (
                  <View key={i} style={[styles.exampleCard, i > 0 && { marginTop: 10 }]}>
                    <Text style={styles.exampleLine}>{ex.line}</Text>
                    <View style={styles.referencePill}>
                      <Text style={styles.referenceText}>{ex.reference.replace('(P:', '(Ang:')}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />

      <View style={styles.header}>
        <Logo size={64} />
        <View style={styles.headerText}>
          <Text style={styles.appTitle}>Learn Gurbani</Text>
          <Text style={styles.appSubtitle}>Developing our understanding of the vocabulary we encounter in Gurbani</Text>
        </View>
      </View>

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search in Gurmukhi..."
          placeholderTextColor="#FFFFFF"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery('')} style={styles.clearButton}>
            <Text style={styles.clearButtonText}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {query.length === 0 ? (
        <Text style={styles.sectionTitle}>Commonly searched words</Text>
      ) : !loading && (
        <Text style={styles.resultsCount}>
          {results.length} result{results.length !== 1 ? 's' : ''} found
        </Text>
      )}

      <FlatList
        data={results}
        keyExtractor={(item) => String(item.id ?? item.word)}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.wordCard}
            onPress={() => setSelectedEntry(item)}
            activeOpacity={0.75}
          >
            <Text style={styles.wordText}>{item.word}</Text>
            <Text style={styles.wordPreview} numberOfLines={2}>
              {item.english}
            </Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator size="large" color={COLORS.orange} style={{ marginTop: 60 }} />
          ) : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyStateText}>No results found</Text>
              <Text style={styles.emptyStateSubtext}>Try a different word or spelling</Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? 32 : 0,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  headerText: {
    flex: 1,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.orange,
    letterSpacing: 0.5,
  },
  appSubtitle: {
    fontSize: 13,
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  backButton: {
    width: 70,
  },
  backButtonText: {
    color: COLORS.orange,
    fontSize: 16,
    fontWeight: '600',
  },
  searchContainer: {
    marginHorizontal: 20,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.inputBackground,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    paddingHorizontal: 16,
  },
  searchInput: {
    flex: 1,
    height: 50,
    color: '#FFFFFF',
    fontSize: 16,
  },
  clearButton: {
    padding: 4,
  },
  clearButtonText: {
    color: COLORS.textMuted,
    fontSize: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginHorizontal: 20,
    marginBottom: 12,
  },
  resultsCount: {
    color: COLORS.textMuted,
    fontSize: 13,
    marginHorizontal: 20,
    marginBottom: 8,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
  wordCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  wordText: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.orange,
    marginBottom: 6,
  },
  wordPreview: {
    fontSize: 14,
    color: COLORS.textPrimary,
    lineHeight: 20,
  },
  emptyState: {
    alignItems: 'center',
    marginTop: 60,
  },
  emptyStateText: {
    fontSize: 18,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  emptyStateSubtext: {
    fontSize: 14,
    color: COLORS.textMuted,
    marginTop: 8,
  },
  detailScroll: {
    flex: 1,
  },
  detailContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  detailWord: {
    fontSize: 42,
    fontWeight: '700',
    color: COLORS.orange,
    marginBottom: 4,
    marginTop: 8,
  },
  detailRomanised: {
    fontSize: 18,
    color: COLORS.textMuted,
    fontStyle: 'italic',
    marginBottom: 24,
  },
  section: {
    marginVertical: 12,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.orangeLight,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  sectionBody: {
    fontSize: 16,
    color: COLORS.textPrimary,
    lineHeight: 26,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.divider,
    marginVertical: 4,
  },
  exampleCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.orange,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  exampleLine: {
    fontSize: 20,
    color: COLORS.orange,
    fontWeight: '600',
    marginBottom: 10,
    lineHeight: 32,
  },
  referencePill: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.inputBackground,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  referenceText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
});
