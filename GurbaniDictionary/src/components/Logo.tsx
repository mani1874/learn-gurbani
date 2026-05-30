import { View, Text, StyleSheet } from 'react-native';
import Svg, {
  Circle,
  Path,
  Defs,
  RadialGradient,
  Stop,
  Ellipse,
} from 'react-native-svg';

interface LogoProps {
  size?: number;
}

export default function Logo({ size = 120 }: LogoProps) {
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <Defs>
          {/* Dark navy circle background */}
          <RadialGradient id="bgGrad" cx="50%" cy="40%" r="60%">
            <Stop offset="0%" stopColor="#1B2E45" />
            <Stop offset="100%" stopColor="#050D14" />
          </RadialGradient>

          {/* Amber glow behind book */}
          <RadialGradient id="glowGrad" cx="50%" cy="62%" r="52%">
            <Stop offset="0%" stopColor="#FF9500" stopOpacity="0.75" />
            <Stop offset="55%" stopColor="#F5C518" stopOpacity="0.3" />
            <Stop offset="100%" stopColor="#F5C518" stopOpacity="0" />
          </RadialGradient>

          {/* Page fill gradient — lighter highlight top-left, deep gold bottom */}
          <RadialGradient id="pageGrad" cx="35%" cy="25%" r="75%">
            <Stop offset="0%" stopColor="#FFE066" />
            <Stop offset="100%" stopColor="#D48000" />
          </RadialGradient>
        </Defs>

        {/* Dark circle background */}
        <Circle cx="100" cy="100" r="96" fill="url(#bgGrad)" stroke="#1A3050" strokeWidth="2" />

        {/* Amber glow */}
        <Ellipse cx="100" cy="110" rx="80" ry="44" fill="url(#glowGrad)" />

        {/* Left page — curved outward like a real open book */}
        <Path
          d="M91,115 L91,70 Q54,60 18,70 Q11,92 16,114 Q48,124 91,115 Z"
          fill="url(#pageGrad)"
          stroke="#B87000"
          strokeWidth="1.5"
        />

        {/* Right page — mirror */}
        <Path
          d="M109,115 L109,70 Q146,60 182,70 Q189,92 184,114 Q152,124 109,115 Z"
          fill="url(#pageGrad)"
          stroke="#B87000"
          strokeWidth="1.5"
        />

        {/* Centre spine */}
        <Path
          d="M91,70 Q100,64 109,70 L109,115 Q100,122 91,115 Z"
          fill="#9A6000"
          stroke="#7A4800"
          strokeWidth="1"
        />

        {/* Bottom cover/binding */}
        <Path
          d="M16,114 Q100,130 184,114 L184,121 Q100,138 16,121 Z"
          fill="#6A3E00"
        />
      </Svg>

      {/* Text overlaid using React Native Text to avoid SVG rendering bugs */}
      <View style={StyleSheet.absoluteFillObject}>
        {/* "Learn" at top */}
        <Text
          style={[
            styles.label,
            { fontSize: size * 0.11, top: size * 0.17, left: 0, right: 0 },
          ]}
        >
          Learn
        </Text>

        {/* Gurmukhi left page — centred within left half */}
        <Text
          style={[
            styles.gurmukhi,
            { fontSize: size * 0.1, top: size * 0.37, left: size * 0.05, right: size * 0.5, textAlign: 'center' },
          ]}
        >
          ਵਾਹਿ
        </Text>

        {/* Gurmukhi right page — centred within right half */}
        <Text
          style={[
            styles.gurmukhi,
            { fontSize: size * 0.1, top: size * 0.37, left: size * 0.5, right: size * 0.05, textAlign: 'center' },
          ]}
        >
          ਗੁਰੂ
        </Text>

        {/* "Gurbani" at bottom */}
        <Text
          style={[
            styles.label,
            { fontSize: size * 0.11, bottom: size * 0.15, left: 0, right: 0 },
          ]}
        >
          Gurbani
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    position: 'absolute',
    textAlign: 'center',
    color: '#FFFFFF',
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  gurmukhi: {
    position: 'absolute',
    color: '#4A2E00',
    fontWeight: 'bold',
  },
});
