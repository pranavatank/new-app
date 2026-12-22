// ── Typography & Spacing (theme-independent) ─────────────────────────────────

const BASE_TYPOGRAPHY = {
  sizes: {
    micro: 9,
    caption: 10,
    xs:   11,
    sm:   13,
    base: 15,
    md:   17,
    lg:   20,
    xl:   24,
    xxl:  30,
    hero: 38,
    display: 48,
  },
  weights: {
    regular:  '400',
    medium:   '500',
    semibold: '600',
    bold:     '700',
    heavy:    '800',
    black:    '900',
  },
};

const BASE_SPACING = {
  xs:   4,
  sm:   8,
  md:   12,
  base: 16,
  lg:   20,
  xl:   24,
  xxl:  32,
  xxxl: 48,
};

const BASE_RADIUS = {
  sm:   8,
  md:   12,
  lg:   16,
  xl:   20,
  xxl:  24,
  full: 999,
};

// Scale helper
export const scaleTheme = (scale = 1) => ({
  Typography: {
    sizes: Object.fromEntries(
      Object.entries(BASE_TYPOGRAPHY.sizes).map(([k, v]) => [k, Math.round(v * scale)])
    ),
    weights: BASE_TYPOGRAPHY.weights,
  },
  Spacing: Object.fromEntries(
    Object.entries(BASE_SPACING).map(([k, v]) => [k, Math.round(v * scale)])
  ),
  Radius: Object.fromEntries(
    Object.entries(BASE_RADIUS).map(([k, v]) => [k, k === 'full' ? 999 : Math.round(v * scale)])
  ),
});

// Default exports (scale = 1) - for StyleSheet.create at module level
export const Typography = BASE_TYPOGRAPHY;
export const Spacing = BASE_SPACING;
export const Radius = BASE_RADIUS;
export const Layout = { contentWidth: 760, navigationWidth: 500, touchTarget: 48, fieldHeight: 52 };
export const dockLayout = { actionSize: 50, verticalPadding: 4, borderWidth: 1 };
export const dockBottomGap = safeBottom => Math.max(10, safeBottom + 4);

// Blue surfaces and controls. Teal, rose and steel blue distinguish income, expenses and online activity.
export const LightColors = {
  bg: '#F1F5FC',
  bgCard: '#FFFFFF',
  bgElevated: '#E8EFF9',
  bgInput: '#F5F8FD',
  bgChrome: '#FAFCFF',

  primary: '#204B72',
  primaryDim: '#E1EAF4',
  primarySoft: '#9FBBD4',
  primaryDark: '#173B5D',
  skyBg: '#E7F1FD',
  sandBg: '#FBF0DC',
  income: '#186A53',
  incomeSoft: '#307D68',
  incomeLight: '#186A5320',
  incomeBg: '#E2F4EC',
  expense: '#A33F52',
  expenseSoft: '#B76072',
  expenseLight: '#A33F521C',
  expenseBg: '#FCECF0',
  online: '#2B5A82',
  onlineSoft: '#4A7698',
  onlineLight: '#2B5A821C',
  onlineBg: '#E8F1F8',

  textPrimary: '#17243D',
  textSecondary: '#384D69',
  textMuted: '#4F627E',
  textOnPrimary: '#FFFFFF',
  textOnAction: '#F8FBFF',
  textOnGradient: '#FFFFFF',
  incomeOnGradient: '#C9F6E3',
  expenseOnGradient: '#FFDDE6',
  onlineOnGradient: '#E0EFFB',
  gradientMuted: '#E0EAFF',
  gradientSubtle: '#FFFFFF21',
  gradientBorder: '#FFFFFF4D',
  headerForeground: '#FFFFFF',
  headerMuted: '#E0EAFF',
  headerSubtle: '#FFFFFF24',
  navAccentEnd: '#173B5D',
  subtle: '#E8EFF9',

  border: '#D5DFEE',
  fieldBorder: '#7D90AD',
  divider: '#E4EBF6',
  shadow: '#203761',
  overlay: 'rgba(14,26,48,0.52)',
  transparent: 'transparent',

  success: '#186A53',
  warning: '#835710',
  danger: '#A33F52',
  iconHome: '#294CC6',
  iconExpense: '#9B4B2D',
  iconTask: '#2B6175',
  iconBalance: '#23647B',
  iconPlaces: '#246584',
  iconNotes: '#805D36',
  iconStats: '#345A7E',
  iconSettings: '#465A78',

  brandLinkedIn: '#0A66C2',
  brandGmail: '#EA4335',
  rankColors: ['#9F772E', '#616C73', '#885840'],
  accents: ['#204B72', '#246584', '#805D36', '#9B4B2D', '#2B6175', '#186A53', '#A33F52', '#4F627E'],
  gradients: {
    primary: ['#132C48', '#285A79'],
    secondary: ['#E0ECF8', '#F0F5FB'],
    balance: ['#152A54', '#214266', '#1C5261'],
    income: ['#186A53', '#23755E'],
    expense: ['#903447', '#A33F52'],
    online: ['#254C71', '#2B5A82'],
    card: ['#FFFFFF', '#EDF3FD'],
    chrome: ['#F1F5FC', '#F9FBFF'],
    header: ['#182D58', '#284776'],
    dock: ['#FFFFFF', '#EFF5FB'],
  },
  isDark: false,
};

export const DarkColors = {
  bg: '#101824',
  bgCard: '#182639',
  bgElevated: '#22344B',
  bgInput: '#1C2B40',
  bgChrome: '#142031',

  primary: '#B5D5EE',
  primaryDim: '#254259',
  primarySoft: '#BDD9EE',
  primaryDark: '#91BFE2',
  skyBg: '#1B344C',
  sandBg: '#3D3123',
  income: '#8DDEBF',
  incomeSoft: '#A4E6CD',
  incomeLight: '#8DDEBF21',
  incomeBg: '#183A36',
  expense: '#F3ACA4',
  expenseSoft: '#F3C1BA',
  expenseLight: '#F3ACA421',
  expenseBg: '#432D32',
  online: '#AAD1EF',
  onlineSoft: '#C1DFF5',
  onlineLight: '#AAD1EF21',
  onlineBg: '#213B53',

  textPrimary: '#F2F6FB',
  textSecondary: '#C8D6E7',
  textMuted: '#AABCD0',
  textOnPrimary: '#111B32',
  textOnAction: '#092237',
  textOnGradient: '#F4F8FF',
  incomeOnGradient: '#C5F8E0',
  expenseOnGradient: '#FCD6CF',
  onlineOnGradient: '#DAEDFB',
  gradientMuted: '#D9E7FF',
  gradientSubtle: '#FFFFFF1B',
  gradientBorder: '#FFFFFF3D',
  headerForeground: '#F4F8FF',
  headerMuted: '#D9E7FF',
  headerSubtle: '#FFFFFF1B',
  navAccentEnd: '#ADD1EE',
  subtle: '#22304C',

  border: '#384E67',
  fieldBorder: '#778BAC',
  divider: '#2D4058',
  shadow: '#050A15',
  overlay: 'rgba(3,8,19,0.72)',
  transparent: 'transparent',

  success: '#8DDEBF',
  warning: '#EBC582',
  danger: '#F3ACA4',
  iconHome: '#B5D5EE',
  iconExpense: '#FFC19E',
  iconTask: '#A1DAD9',
  iconBalance: '#9DDBEE',
  iconPlaces: '#9DD6EE',
  iconNotes: '#E4C18E',
  iconStats: '#ACCCE6',
  iconSettings: '#B8C7E1',

  brandLinkedIn: '#0A66C2',
  brandGmail: '#EA4335',
  rankColors: ['#C9AB74', '#B1BDC4', '#C59983'],
  accents: ['#B5D5EE', '#9DD6EE', '#E4C18E', '#FFC19E', '#A1DAD9', '#8DDEBF', '#F3ACA4', '#B8C7E1'],
  gradients: {
    primary: ['#8ED5FF', '#54A8E0'],
    secondary: ['#2B435B', '#1B3045'],
    balance: ['#192B43', '#254460', '#264D58'],
    income: ['#8DDEBF', '#A4E6CD'],
    expense: ['#F3ACA4', '#F3C1BA'],
    online: ['#AAD1EF', '#8FB9DC'],
    card: ['#1D2D42', '#172437'],
    chrome: ['#101824', '#182638'],
    header: ['#172A40', '#253F57'],
    dock: ['#21344A', '#19283B'],
  },
  isDark: true,
};

export const makeShadow = C => ({
  sm: {
    shadowColor: C.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.07,
    shadowRadius: 4,
    elevation: 1,
  },
  md: {
    shadowColor: C.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  lg: {
    shadowColor: C.shadow,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  primary: {
    shadowColor: C.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.13,
    shadowRadius: 8,
    elevation: 3,
  },
});
