export {
  assertNever,
  getLayoutDefinition,
  getPageSpan,
  getPageWeight,
  isMagazinePageType,
  LAYOUT_REGISTRY,
  MAGAZINE_PAGE_TYPES,
} from "./layouts.ts"
export type { LayoutDefinition } from "./layouts.ts"
export {
  getAllMagazineIssues,
  getMagazineIssueBySlug,
  indexMagazineIssues,
} from "./loader.ts"
export {
  buildSpreadViews,
  buildTocEntries,
  computePageSlots,
  extractIssuePhotos,
  getPagePhotos,
} from "./pagination.ts"
export type {
  ExtractedIssuePhoto,
  MagazineTocEntry,
  PageSlot,
  SpreadLayoutPlan,
  SpreadSlotRef,
  SpreadView,
  TocPageType,
} from "./pagination.ts"
export {
  countPlaceholderPhotos,
  isPlaceholderPhoto,
  parseMagazineIssue,
  validateMagazineIssue,
} from "./schema.ts"
export type {
  MagazineValidationWarning,
  MagazineWarningCode,
  ParseResult,
} from "./schema.ts"
export {
  isMagazineThemeName,
  isValidHexColor,
  MAGAZINE_THEME_NAMES,
  MAGAZINE_THEMES,
  resolveMagazineTheme,
} from "./themes.ts"
export type {
  MagazineThemeDefinition,
  ResolvedMagazineTheme,
} from "./themes.ts"
