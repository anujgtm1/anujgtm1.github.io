export {
  AUTO_LAYOUT_VARIATIONS,
  createPlaceholderPhoto,
  fillDraftPlaceholders,
  generateAutoIssue,
  normalizeAutoLayoutVariation,
} from "./autoLayout.ts"
export type {
  AutoIssueOptions,
  AutoLayoutVariationId,
  AutoLayoutVariationPreset,
} from "./autoLayout.ts"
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
export {
  escapeTypstContent,
  escapeTypstString,
  exportIssueToTypst,
  formatTypstPhoto,
} from "./typstExporter.ts"
export type { TypstExportOptions } from "./typstExporter.ts"
export {
  ALL_PHOTO_TAGS,
  buildAiArtDirectorPrompt,
  classifyPhotoShape,
  createDefaultBrief,
  formatTravelMarkdown,
  isLoopbackAddress,
  isPhotoTag,
  isSafeChildFilename,
  isTravelRegion,
  isValidSlug,
  parseNotesTxt,
  parseStudioProjectState,
  parseTripMd,
  sanitizeSlug,
  suggestThemeFromColors,
  TRAVEL_REGIONS,
} from "./studio.ts"
export type { ParsedNoteEntry } from "./studio.ts"
