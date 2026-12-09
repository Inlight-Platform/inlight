import { CalendarDays, Clapperboard, GraduationCap, Sparkles, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TourProgress } from './TourProgress';

type WelcomeSheetProps = {
  open: boolean;
  onNext: () => void;
};

export function WelcomeSheet({ open, onNext }: WelcomeSheetProps) {
  return (
    <Dialog open={open}>
      <DialogContent
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="flex max-h-[min(90dvh,800px)] w-[calc(100%-2rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-lg p-0 [&>button]:hidden"
      >
        <TourProgress step="welcome" />
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6 text-left sm:px-8">
          <DialogTitle className="font-display text-2xl leading-tight sm:text-3xl">Welcome to Inlight!</DialogTitle>
          <DialogDescription asChild><h3 className="pt-1 text-base font-medium text-foreground">What can you do here?</h3></DialogDescription>
        </DialogHeader>
        <ul className="min-h-0 space-y-4 overflow-y-auto px-6 py-2 text-sm leading-relaxed sm:px-8">
          <li className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><UsersRound className="h-4 w-4" aria-hidden="true" /></span>
            <span className="pt-1">Find your next collaborators for your projects via school, skill, or interest</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Clapperboard className="h-4 w-4" aria-hidden="true" /></span>
            <span className="pt-1">Record your previous credits so people can know what you have worked on! And be sure to invite your collaborators on those projects too, so you can map your whole team.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><CalendarDays className="h-4 w-4" aria-hidden="true" /></span>
            <span className="pt-1">Attend in-person events to grow your community!</span>
          </li>
          <li className="flex items-start gap-3 rounded-lg border border-primary/25 bg-primary/10 p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Sparkles className="h-4 w-4" aria-hidden="true" /></span>
            <span className="pt-1 font-medium">We challenge you to connect with 10 new people in the next 7 days. You can either meet new folks here or invite old friends!</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><GraduationCap className="h-4 w-4" aria-hidden="true" /></span>
            <span className="pt-1">If you are a student/alumni at one of the schools we have opened to, find out details about your peers and see who is in what department!</span>
          </li>
        </ul>
        <div className="flex shrink-0 justify-end border-t px-6 py-4 sm:px-8">
          <Button onClick={onNext}>Next</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
