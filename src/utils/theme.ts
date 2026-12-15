import { ThemeId } from '../types';

export interface ThemeTokens {
  id: ThemeId;
  brandTitle: string;
  label: string;
  description: string;
  primaryBtn: string;
  primaryText: string;
  primaryBgSoft: string;
  primaryBorder: string;
  primaryRing: string;
  navActive: string;
  chartBarPrimary: string;
  chartBarSecondary: string;
  sidebarAccent: string;
}

const THEMES: Record<ThemeId, ThemeTokens> = {
  drinks_man: {
    id: 'drinks_man',
    brandTitle: 'Drinks Man',
    label: 'Theme A: Drinks Man (Indigo & Slate)',
    description: 'Indigo & dark slate executive business-management aesthetic.',
    primaryBtn:
      'bg-indigo-600 hover:bg-indigo-700 text-white focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2',
    primaryText: 'text-indigo-600',
    primaryBgSoft: 'bg-indigo-50 text-indigo-700',
    primaryBorder: 'border-indigo-200',
    primaryRing: 'focus:ring-indigo-500 focus:border-indigo-500',
    navActive: 'bg-indigo-600 text-white',
    chartBarPrimary: '#4f46e5',
    chartBarSecondary: '#0f172a',
    sidebarAccent: 'text-indigo-400',
  },
  drinks_biz_invent: {
    id: 'drinks_biz_invent',
    brandTitle: 'Drinks Biz Invent',
    label: 'Theme B: Drinks Biz Invent (Emerald & Slate)',
    description: 'Emerald green & dark slate retail inventory-management aesthetic.',
    primaryBtn:
      'bg-emerald-600 hover:bg-emerald-700 text-white focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2',
    primaryText: 'text-emerald-600',
    primaryBgSoft: 'bg-emerald-50 text-emerald-700',
    primaryBorder: 'border-emerald-200',
    primaryRing: 'focus:ring-emerald-500 focus:border-emerald-500',
    navActive: 'bg-emerald-600 text-white',
    chartBarPrimary: '#059669',
    chartBarSecondary: '#0f172a',
    sidebarAccent: 'text-emerald-400',
  },
};

export function getThemeTokens(theme: ThemeId): ThemeTokens {
  return THEMES[theme] ?? THEMES.drinks_man;
}
