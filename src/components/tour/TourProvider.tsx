import { createContext, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { FIRST_LOGIN_STEPS, isFirstLoginStep, type FirstLoginStep } from './firstLoginSteps';
import { clearTourSuggestions } from './tourSuggestionSnapshot';

// 9:00 a.m. America/Chicago on December 7, 2026. Change this at rollout.
export const FIRST_LOGIN_TOUR_ROLLOUT_CUTOFF = '2026-12-07T15:00:00Z';

type TourState = {
  userId: string | undefined;
  hasCompleted: boolean | null;
  isActive: boolean;
  currentStep: number;
  eligibleForWelcome: boolean;
  newTourStep: FirstLoginStep | null;
  isFinishingNewTour: boolean;
  isStartingNewTour: boolean;
  startNewTour: () => Promise<void>;
  advanceNewTour: () => void;
  previousNewTour: () => void;
  finishNewTour: () => Promise<void>;
  startTour: () => void;
  setStep: (step: number) => void;
  endTour: (completed?: boolean) => Promise<void>;
};

export const TourContext = createContext<TourState | null>(null);

const key = (userId: string, value: string) => `inlight_tour:${userId}:${value}`;

export function TourProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [hasCompleted, setHasCompleted] = useState<boolean | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [eligibleForWelcome, setEligibleForWelcome] = useState(false);
  const [newTourStep, setNewTourStep] = useState<FirstLoginStep | null>(null);
  const [isFinishingNewTour, setIsFinishingNewTour] = useState(false);
  const [isStartingNewTour, setIsStartingNewTour] = useState(false);
  const currentUserId = useRef(user?.id);
  currentUserId.current = user?.id;
  const finishing = useRef(false);
  const starting = useRef(false);
  const initialization = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const run = ++initialization.current;
    setHasCompleted(null);
    setIsActive(false);
    setCurrentStep(0);
    setEligibleForWelcome(false);
    setNewTourStep(null);
    setIsFinishingNewTour(false);
    setIsStartingNewTour(false);
    finishing.current = false;
    starting.current = false;
    if (!user) return () => { cancelled = true; };

    const userId = user.id;
    const eligibilityDate = user.email_confirmed_at ?? user.created_at;
    const isNewUser = Date.parse(eligibilityDate) > Date.parse(FIRST_LOGIN_TOUR_ROLLOUT_CUTOFF);
    (async () => {
      const { data, error } = await supabase.from('profiles').select('has_completed_tour').eq('user_id', userId).maybeSingle();
      if (cancelled || run !== initialization.current) return;
      if (error || !data) return;
      const completed = data.has_completed_tour;
      setHasCompleted(completed);
      localStorage.setItem(key(userId, 'completed'), completed ? '1' : '0');

      const replaying = localStorage.getItem(key(userId, 'replay')) === '1';
      if (replaying && !completed) {
        setEligibleForWelcome(true);
        const savedStep = localStorage.getItem(key(userId, 'new_step'));
        setNewTourStep(isFirstLoginStep(savedStep) ? savedStep : FIRST_LOGIN_STEPS[0]);
        return;
      }
      if (replaying && completed) localStorage.removeItem(key(userId, 'replay'));

      if (isNewUser) {
        setEligibleForWelcome(!completed);
        if (!completed) {
          const savedStep = localStorage.getItem(key(userId, 'new_step'));
          setNewTourStep(isFirstLoginStep(savedStep) ? savedStep : FIRST_LOGIN_STEPS[0]);
        }
        return;
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id, user?.email_confirmed_at, user?.created_at]);

  const startNewTour = useCallback(async () => {
    if (!user || starting.current) return;
    const userId = user.id;
    starting.current = true;
    initialization.current++;
    setIsStartingNewTour(true);
    try {
      const { data, error } = await supabase.from('profiles').update({ has_completed_tour: false }).eq('user_id', userId).select('user_id').maybeSingle();
      if (error || !data) throw error || new Error('Profile not found');
      localStorage.setItem(key(userId, 'completed'), '0');
      localStorage.setItem(key(userId, 'replay'), '1');
      localStorage.setItem(key(userId, 'new_step'), FIRST_LOGIN_STEPS[0]);
      localStorage.removeItem(key(userId, 'connect_recipient'));
      clearTourSuggestions(userId);
      if (currentUserId.current !== userId) return;
      setHasCompleted(false);
      setEligibleForWelcome(true);
      setNewTourStep(FIRST_LOGIN_STEPS[0]);
    } catch {
      if (currentUserId.current === userId) toast.error('Could not start the tour. Please try again.');
    } finally {
      if (currentUserId.current === userId) {
        starting.current = false;
        setIsStartingNewTour(false);
      }
    }
  }, [user?.id]);

  const advanceNewTour = useCallback(() => {
    if (!user || !eligibleForWelcome || !newTourStep) return;
    const nextStep = FIRST_LOGIN_STEPS[FIRST_LOGIN_STEPS.indexOf(newTourStep) + 1];
    if (!nextStep) return;
    localStorage.setItem(key(user.id, 'new_step'), nextStep);
    setNewTourStep(nextStep);
  }, [user?.id, eligibleForWelcome, newTourStep]);

  const previousNewTour = useCallback(() => {
    if (!user || !eligibleForWelcome || !newTourStep || finishing.current) return;
    const previousStep = FIRST_LOGIN_STEPS[FIRST_LOGIN_STEPS.indexOf(newTourStep) - 1];
    if (!previousStep) return;
    localStorage.setItem(key(user.id, 'new_step'), previousStep);
    setNewTourStep(previousStep);
  }, [user?.id, eligibleForWelcome, newTourStep]);

  const finishNewTour = useCallback(async () => {
    if (!user || !eligibleForWelcome || finishing.current) return;
    const userId = user.id;
    finishing.current = true;
    setIsFinishingNewTour(true);
    try {
      const { data, error } = await supabase.from('profiles').update({ has_completed_tour: true }).eq('user_id', userId).select('user_id').maybeSingle();
      if (error || !data) throw error || new Error('Profile not found');
      localStorage.setItem(key(userId, 'completed'), '1');
      localStorage.removeItem(key(userId, 'new_step'));
      localStorage.removeItem(key(userId, 'replay'));
      localStorage.removeItem(key(userId, 'connect_recipient'));
      clearTourSuggestions(userId);
      if (currentUserId.current !== userId) return;
      setHasCompleted(true);
      setEligibleForWelcome(false);
      setNewTourStep(null);
    } catch {
      if (currentUserId.current === userId) {
        toast.error('Could not save tour completion. Please try again.');
      }
    } finally {
      if (currentUserId.current === userId) {
        finishing.current = false;
        setIsFinishingNewTour(false);
      }
    }
  }, [user?.id, eligibleForWelcome]);

  const startTour = useCallback(() => {
    if (!user) return;
    setCurrentStep(0);
    setIsActive(true);
    localStorage.setItem(key(user.id, 'active'), '1');
    localStorage.setItem(key(user.id, 'step'), '0');
  }, [user?.id]);

  const setStep = useCallback((step: number) => {
    if (!user) return;
    setCurrentStep(step);
    localStorage.setItem(key(user.id, 'step'), String(step));
  }, [user?.id]);

  const endTour = useCallback(async (completed = true) => {
    if (!user) return;
    if (completed) {
      const { data, error } = await supabase.from('profiles').update({ has_completed_tour: true }).eq('user_id', user.id).select('user_id').maybeSingle();
      if (error || !data) {
        setIsActive(false);
        toast.error('Could not save tour completion. Please restart the tour and try again.');
        return;
      }
      setHasCompleted(true);
      setEligibleForWelcome(false);
      localStorage.setItem(key(user.id, 'completed'), '1');
    }
    setIsActive(false);
    setCurrentStep(0);
    localStorage.setItem(key(user.id, 'active'), '0');
    localStorage.removeItem(key(user.id, 'step'));
  }, [user?.id]);

  return <TourContext.Provider value={{ userId: user?.id, hasCompleted, isActive, currentStep, eligibleForWelcome, newTourStep, isFinishingNewTour, isStartingNewTour, startNewTour, advanceNewTour, previousNewTour, finishNewTour, startTour, setStep, endTour }}>{children}</TourContext.Provider>;
}
