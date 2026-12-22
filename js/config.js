// Ending Gang settings (build spec v1.5 + ADHD local test adjustments 2026-12-22).
export const CONFIG = {
  APP: 'ending-gang', DROP: 'v1-test-local',
  // Resolved settings
  PEEK_CAP: 3, LEVEL_ORDER: 'linear_plus_testout', MAEDCHEN_AS_RULE_BREAKER: false, VOICE_SET: 'hired_native_one',
  // D23: internal test build uses the pre-generated AI voice. A release build must set 'human' (the build fails otherwise).
  VOICE_PIPELINE: 'ai',
  // Tunables (ADHD: error lock 1.0 to 1.2s, default 1100ms; 10-12 words per level)
  WALK_MS: 1400, NEXT_DELAY_MS: 900, FIX_LOCK_MS: 1100,
  FIX_LOCK_MIN_MS: 1000, FIX_LOCK_MAX_MS: 1200,
  WORDS_PER_LEVEL_MIN: 10, WORDS_PER_LEVEL_MAX: 12,
  CALM_TRIGGER: 3, CALM_COUNT: 3, CALM_HOLD_MS: 1500,
  ENDING_TAP_FROM_LEVEL: 3, ENDING_TAP_MISSES: 2, ENDING_TAP_WINDOW: 6, ENDING_TAP_COUNT: 3,
  YAWN_MS: 8000, PEEK_WIGGLE_MS: 12000,
  FLICK_MIN_SPEED: 300, FLICK_CONE_DEG: 30, VEL_WINDOW_MS: 80,
  MIN_DRAG_PX: 40, HOUSE_PAD_PX: 24, TOUCH_MIN_PX: 120, GAP_PX: 16,
  RETURN_OFFSET: [2, 3], PEEK_RETURN_OFFSET: [3, 4], MAX_RETURNS: 2,
  HOUSE_RUN_MAX: 2,
  HOUSE_SHARE: {
    1: [0.20, 0.50], 2: [0.20, 0.50],
    3: { der: [0.25, 0.40], die: [0.25, 0.45], das: [0.25, 0.40] },
    4: [0.25, 0.45], 5: [0.25, 0.45], 6: [0.25, 0.40],
    7: [0.25, 0.45], 8: [0.25, 0.45], 9: [0.25, 0.45], 10: [0.25, 0.45],
  },
  CLOCK_SPEED: 1, DEV_SEED: null,
  WARMUP_MAX: 4, MEET_MAX_PER_LEVEL: 2, RULECARD_MIN_MS: 2000,
  ROOF_MAX: 12, HAT_SPARK_STEPS: [30, 60, 85],
  SKIP_ITEMS: 10, SKIP_PASS: 8, SKIP_NEW: 8, SKIP_REVIEW: 2,
  RETIRE_AFTER: 4, RETIRE_CHECK_DAYS: 30,
  WORD_GATE: 0.55, RETIRE_MISS_STEP: 1, TESTOUT_MAX_HOUSE: 5,
  MEDAL_SILVER: 0.70, MEDAL_GOLD: 0.90,
  FIX_WRONG_LOCK_MS: 1000,
  FLIGHT_MS: 350, HOP_MS: 350, DRAG_LAG: 0.35,
};
export function assertConfig(c = CONFIG) {
  const bad = [];
  if (!(c.FIX_LOCK_MS >= 1000 && c.FIX_LOCK_MS <= 2000)) bad.push('FIX_LOCK_MS must be 1000-2000');
  if (!(Number.isInteger(c.RETIRE_AFTER) && c.RETIRE_AFTER >= 3 && c.RETIRE_AFTER <= 5)) bad.push('RETIRE_AFTER must be 3-5');
  if (c.PEEK_CAP !== 3 || c.LEVEL_ORDER !== 'linear_plus_testout' || c.MAEDCHEN_AS_RULE_BREAKER !== false || c.VOICE_SET !== 'hired_native_one') bad.push('resolved settings changed');
  if (!['ai', 'human'].includes(c.VOICE_PIPELINE)) bad.push('VOICE_PIPELINE must be ai or human');
  if (!(c.FIX_WRONG_LOCK_MS >= 1000)) bad.push('FIX_WRONG_LOCK_MS must be at least 1000');
  if (!(c.MEDAL_SILVER === 0.7 && c.MEDAL_GOLD === 0.9 && c.WORD_GATE === 0.55 && c.TESTOUT_MAX_HOUSE === 5 && c.RETIRE_MISS_STEP === 1)) bad.push('D38-D40 constants changed');
  return bad;
}
