export const FIRST_LOGIN_STEPS = ['welcome', 'profile', 'connect', 'finish'] as const;
export type FirstLoginStep = (typeof FIRST_LOGIN_STEPS)[number];

export function isFirstLoginStep(value: string | null): value is FirstLoginStep {
  return FIRST_LOGIN_STEPS.some((step) => step === value);
}
