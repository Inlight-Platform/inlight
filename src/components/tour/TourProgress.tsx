import { FIRST_LOGIN_STEPS, type FirstLoginStep } from './firstLoginSteps';

export function TourProgress({ step }: { step: FirstLoginStep }) {
  const currentIndex = FIRST_LOGIN_STEPS.indexOf(step);
  return (
    <div className="flex shrink-0 gap-1.5 px-6 pt-6 sm:px-8 sm:pt-8" role="progressbar" aria-label="Tour progress" aria-valuemin={1} aria-valuemax={FIRST_LOGIN_STEPS.length} aria-valuenow={currentIndex + 1}>
      {FIRST_LOGIN_STEPS.map((item, index) => (
        <span key={item} className={`h-1 flex-1 rounded-full ${index <= currentIndex ? 'bg-accent' : 'bg-muted'}`} />
      ))}
    </div>
  );
}
