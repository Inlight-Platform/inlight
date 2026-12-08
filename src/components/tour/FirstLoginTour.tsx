import { BriefcaseBusiness, GraduationCap, HeartHandshake } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTour } from '@/hooks/useTour';
import { WelcomeSheet } from './WelcomeSheet';
import { TourProgress } from './TourProgress';
import { ConnectSheet } from './ConnectSheet';
import { ProfileSheet } from './ProfileSheet';

export function FirstLoginTour() {
  const { userId, newTourStep, advanceNewTour, previousNewTour, finishNewTour, isFinishingNewTour } = useTour();

  return (
    <>
      <WelcomeSheet open={newTourStep === 'welcome'} onNext={advanceNewTour} />
      {newTourStep === 'connect' && userId && (
        <ConnectSheet key={userId} userId={userId} onBack={previousNewTour} onNext={advanceNewTour} />
      )}
      {newTourStep === 'profile' && userId && (
        <ProfileSheet key={userId} userId={userId} onBack={previousNewTour} onNext={advanceNewTour} />
      )}
      <Dialog open={newTourStep === 'finish'}>
        <DialogContent
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          className="flex max-h-[min(90dvh,800px)] w-[calc(100%-2rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-lg p-0 [&>button]:hidden"
        >
          <TourProgress step="finish" />
          <DialogHeader className="shrink-0 px-6 pb-4 pt-6 text-left sm:px-8">
            <DialogTitle className="font-display text-2xl leading-tight sm:text-3xl">That's it for now! Happy exploring!</DialogTitle>
            <p className="pt-1 text-base font-medium text-foreground">Here are some other things you can do:</p>
          </DialogHeader>
          <div className="min-h-0 overflow-y-auto px-6 py-2 text-sm leading-relaxed sm:px-8">
            <ul className="space-y-4">
              <li className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><GraduationCap className="h-4 w-4" aria-hidden="true" /></span>
                <span className="pt-1">Navigate schools and alumni</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><BriefcaseBusiness className="h-4 w-4" aria-hidden="true" /></span>
                <span className="pt-1">Post job opportunities</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><HeartHandshake className="h-4 w-4" aria-hidden="true" /></span>
                <span className="pt-1">Vouch for people you really enjoy working with. This helps them stand out and is worth more than a follow.</span>
              </li>
            </ul>
            <div className="mt-6 pb-3 text-left">
              <p>Have fun and go make something cool,</p>
              <p className="mt-2 font-display text-lg font-medium text-[hsl(40_80%_25%)] dark:text-[hsl(45_76%_58%)]">-xoxo</p>
              <span aria-hidden="true" className="mt-2 block h-px w-8 bg-[hsl(40_100%_25%)]/50 dark:bg-accent/50" />
              <p className="mt-1 font-display text-xl font-bold tracking-wide text-foreground">
                <span className="bg-gradient-to-r from-foreground to-[hsl(40_100%_25%)] bg-clip-text text-transparent dark:to-accent">Inlight</span>
              </p>
            </div>
          </div>
          <div className="flex shrink-0 justify-end gap-3 border-t px-6 py-4 sm:px-8">
            <Button variant="outline" disabled={isFinishingNewTour} onClick={previousNewTour}>Back</Button>
            <Button disabled={isFinishingNewTour} onClick={() => void finishNewTour()}>
              {isFinishingNewTour ? 'Saving…' : 'Finish'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
