/** Types for build-coverage.mjs (used by test-ts/region-map.spec.ts). */
export function buildCoverage(): {
  _comment: string;
  operators: { provider: string; key: string; title: string; areas: { ags: string; part?: string[] }[] }[];
};
export const COVERAGE_FILE: string;
