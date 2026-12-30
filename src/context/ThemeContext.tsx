import React, { createContext, useContext, useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  isDark: false,
  toggleTheme: () => {},
  setTheme: () => {},
});

const STORAGE_KEY = 'marketmix_theme';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === 'dark',
        toggleTheme,
        setTheme: setThemeState,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

/**
 * Helper returning theme-aware Recharts styling tokens so axes, gridlines,
 * and tooltips stay legible in both Light and Night modes.
 */
export function useChartTheme() {
  const { isDark } = useTheme();
  const channelColors: Record<'tvSpend' | 'digitalSpend' | 'socialMediaSpend' | 'promotionSpend', string> = {
    tvSpend: isDark ? '#93C5FD' : '#0F1E3A',
    digitalSpend: isDark ? '#A78BFA' : '#5B21B6',
    socialMediaSpend: isDark ? '#2DD4BF' : '#0F766E',
    promotionSpend: isDark ? '#F59E0B' : '#B45309',
  };
  return {
    isDark,
    grid: isDark ? '#1E293B' : '#E2E8F0',
    axis: isDark ? '#334155' : '#CBD5E1',
    tick: isDark ? '#94A3B8' : '#64748B',
    tickStrong: isDark ? '#CBD5E1' : '#334155',
    primarySeries: isDark ? '#93C5FD' : '#0F1E3A',
    accentSeries: isDark ? '#A78BFA' : '#5B21B6',
    accentFill: isDark ? 'rgba(139, 92, 246, 0.24)' : '#EDE9FE',
    tealSeries: isDark ? '#2DD4BF' : '#0F766E',
    amberSeries: isDark ? '#F59E0B' : '#B45309',
    channelColor: (ch: 'tvSpend' | 'digitalSpend' | 'socialMediaSpend' | 'promotionSpend') =>
      channelColors[ch],
    tooltipStyle: {
      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
      borderColor: isDark ? '#334155' : '#CBD5E1',
      color: isDark ? '#F1F5F9' : '#0F172A',
      borderRadius: 8,
      fontSize: 12,
    },
    tooltipItemStyle: {
      color: isDark ? '#E2E8F0' : '#0F172A',
    },
    tooltipLabelStyle: {
      color: isDark ? '#94A3B8' : '#475569',
      marginBottom: 4,
    },
  };
}
