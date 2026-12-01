import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { errorMessage } from '@/lib/errorMessage';
import { SUPABASE_URL } from '@/integrations/supabase/config';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { toast } from 'sonner';
import { Loader2, ArrowLeft, Save, User, Image, Video, Music, FileText, Camera, MessageCircle, Lock, Globe, Bell, Mail, Briefcase, X, Plus, Eye, EyeOff, KeyRound, Star, Compass } from 'lucide-react';
import { Sun, Moon, Palette } from 'lucide-react';
import ShowcaseSettings from '@/components/profile/ShowcaseSettings';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MediaUploader } from '@/components/profile/MediaUploader';
import { AvatarCropper } from '@/components/profile/AvatarCropper';
import { useMediaUpload, useUserMedia } from '@/hooks/useMediaUpload';
import { validateProfileField, PROFILE_FIELD_LIMITS } from '@/lib/profileValidation';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { useTour } from '@/hooks/useTour';
import { useTheme } from '@/hooks/useTheme';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface Profile {
  id: string;
  user_id: string;
  email?: string | null;
  display_name: string | null;
  stage_name: string | null;
  avatar_url: string | null;
  headline: string | null;
  role: string | null;
  badges: string[] | null;
  website_url: string | null;
  instagram_url: string | null;
  message_privacy: string;
  anonymous_event_rsvps?: boolean;
  email_notifications: boolean | null;
  union_status: string | null;
  representation: string | null;
  gear_list: string[] | null;
  show_union_status: boolean;
  show_representation: boolean;
  show_gear_list: boolean;
}

type MediaType = 'photo' | 'video' | 'audio' | 'document';
type Visibility = 'public' | 'connections' | 'private';
type JobsEmailFrequency = 'daily' | 'weekly' | 'off';

const isJobsEmailFrequency = (value: unknown): value is JobsEmailFrequency =>
  value === 'daily' || value === 'weekly' || value === 'off';

const PROFILE_SETTINGS_FIELDS = `
  id,
  user_id,
  display_name,
  stage_name,
  avatar_url,
  headline,
  role,
  badges,
  website_url,
  instagram_url,
  message_privacy,
  union_status,
  representation,
  gear_list,
  show_union_status,
  show_representation,
  show_gear_list
`;

const EVENT_PRIVACY_DEBUG_PREFIX = '[Inlight Event Privacy Debug]';

const getEventPrivacyDebugContext = (userId?: string) => ({
  userId,
  path:
    typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}${window.location.hash}`
      : undefined,
  origin: typeof window !== 'undefined' ? window.location.origin : undefined,
  supabaseUrl: SUPABASE_URL,
  viteMode: import.meta.env.MODE,
  supabaseEnv: import.meta.env.VITE_SUPABASE_ENV,
  allowRemoteSandbox: import.meta.env.VITE_SUPABASE_ALLOW_REMOTE_SANDBOX,
});

const AFFILIATION_OPTIONS = [
  { tag: "etw", label: "Experimental Theatre Wing" },
  { tag: "nsb", label: "New Studio on Broadway" },
  { tag: "atlantic", label: "Atlantic" },
  { tag: "classical", label: "Classical" },
  { tag: "stonestreet", label: "Stonestreet" },
  { tag: "gradacting", label: "Graduate Acting" },
  { tag: "playwrights", label: "Playwrights" },
  { tag: "adler", label: "Stella Adler" },
  { tag: "meisner", label: "Meisner" },
  { tag: "innovation", label: "The Innovation Studio" },
  { tag: "strasberg", label: "Strasberg" },
  { tag: "UGFTV", label: "Film and TV" },
  { tag: "p&d", label: "Production and Design" },
  { tag: "cinemastudies", label: "Cinema Studies" },
  { tag: "recordedmusic", label: "Clive Davis Institute" },
  { tag: "photography", label: "Photography" },
  { tag: "collabarts", label: "Collaborative Arts" },
  { tag: "dance", label: "Dance" },
];

interface MediaItem {
  id: string;
  file_path: string;
  file_name: string;
  file_type: MediaType;
  mime_type: string;
  visibility: Visibility;
  url: string;
}

const ChangePasswordCard: React.FC = () => {
  return useChangePasswordCard();
};

const AppearanceCard: React.FC = () => {
  const { isDark, setTheme } = useTheme();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <Palette className="h-5 w-5" />
          Appearance
        </CardTitle>
        <CardDescription>
          Choose how Inlight looks to you. Switches the entire app between dark and light mode.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between p-4 border border-border rounded-lg">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-full bg-muted">
              {isDark ? <Moon className="w-4 h-4 text-muted-foreground" /> : <Sun className="w-4 h-4 text-muted-foreground" />}
            </div>
            <div>
              <p className="font-medium">{isDark ? 'Dark mode' : 'Light mode'}</p>
              <p className="text-sm text-muted-foreground">
                {isDark
                  ? 'The signature deep-space Inlight aesthetic.'
                  : 'A bright, blue-tinted surface for daytime browsing.'}
              </p>
            </div>
          </div>
          <Switch
            checked={!isDark}
            onCheckedChange={(checked) => setTheme(checked ? 'light' : 'dark')}
            aria-label="Toggle light mode"
          />
        </div>
      </CardContent>
    </Card>
  );
};

const useChangePasswordCard = () => {
  const { updatePassword } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    setSaving(true);
    const { error } = await updatePassword(newPassword);
    setSaving(false);
    if (error) {
      toast.error(error.message || 'Failed to update password');
    } else {
      toast.success('Password updated successfully!');
      setNewPassword('');
      setConfirmPassword('');
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <KeyRound className="h-5 w-5" />
          Change Password
        </CardTitle>
        <CardDescription>Update your account password</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="newPassword">New Password</Label>
            <div className="relative">
              <Input
                id="newPassword"
                type={showNew ? 'text' : 'password'}
                placeholder="Enter new password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm Password</Label>
            <div className="relative">
              <Input
                id="confirmPassword"
                type={showConfirm ? 'text' : 'password'}
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirm(!showConfirm)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <Button type="submit" disabled={saving || !newPassword || !confirmPassword}>
            {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Updating...</> : 'Update Password'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

const ProfileSettingsPage: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { startTour } = useTour();
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState('');
  const [stageName, setStageName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [headline, setHeadline] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [messagePrivacy, setMessagePrivacy] = useState('mutuals_only');
  const [anonymousEventRsvps, setAnonymousEventRsvps] = useState(false);
  const [emailNotifications, setEmailNotifications] = useState(false);
  const [emailSaveError, setEmailSaveError] = useState('');
  const [jobsFrequencySaveError, setJobsFrequencySaveError] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [cropperOpen, setCropperOpen] = useState(false);
  const [cropperImageSrc, setCropperImageSrc] = useState('');
  
  // Professional details state
  const [profileRole, setProfileRole] = useState('');
  const [profileBadges, setProfileBadges] = useState<string[]>([]);
  const [unionStatus, setUnionStatus] = useState('');
  const [representation, setRepresentation] = useState('');
  const [gearList, setGearList] = useState<string[]>([]);
  const [newGear, setNewGear] = useState('');
  const [showUnionStatus, setShowUnionStatus] = useState(false);
  const [showRepresentation, setShowRepresentation] = useState(false);
  const [showGearList, setShowGearList] = useState(false);

  const { deleteFile, updateVisibility } = useMediaUpload();
  const { fetchMedia } = useUserMedia(user?.id);

  // Fetch current profile
  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ['profile', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const debugContext = getEventPrivacyDebugContext(user.id);
      console.log(EVENT_PRIVACY_DEBUG_PREFIX, 'Profile settings load started', debugContext);

      const { data: profileByUserId, error: profileByUserIdError } = await supabase
        .from('profiles')
        .select(PROFILE_SETTINGS_FIELDS)
        .eq('user_id', user.id)
        .maybeSingle();

      if (profileByUserIdError) {
        console.error(EVENT_PRIVACY_DEBUG_PREFIX, 'Profile row load failed', {
          ...debugContext,
          error: profileByUserIdError,
        });
        console.error('ProfileSettingsPage: failed loading profile by user id', profileByUserIdError);
      }

      console.log(EVENT_PRIVACY_DEBUG_PREFIX, 'Profile row load finished', {
        ...debugContext,
        hasProfile: Boolean(profileByUserId),
        profileUserId: profileByUserId?.user_id,
      });

      if (!profileByUserId) {
        console.warn(EVENT_PRIVACY_DEBUG_PREFIX, 'Stopping settings load because no profile row was returned', debugContext);
        return null;
      }

      const { data: notificationSettings, error: notificationSettingsError } = await supabase
        .from('profiles')
        .select('email_notifications')
        .eq('user_id', user.id)
        .maybeSingle();

      if (notificationSettingsError) {
        console.error('ProfileSettingsPage: failed loading notification settings', notificationSettingsError);
      }

      console.log(EVENT_PRIVACY_DEBUG_PREFIX, 'Loading anonymous_event_rsvps directly from profiles', debugContext);
      const { data: eventPrivacyProfile, error: eventPrivacyPreferenceError } = await supabase
        .from('profiles')
        .select('anonymous_event_rsvps')
        .eq('user_id', user.id)
        .maybeSingle();

      if (eventPrivacyPreferenceError) {
        console.error(EVENT_PRIVACY_DEBUG_PREFIX, 'Direct anonymous_event_rsvps load failed', {
          ...debugContext,
          error: eventPrivacyPreferenceError,
        });
        console.error('ProfileSettingsPage: failed loading event privacy preference', eventPrivacyPreferenceError);
      } else {
        console.log(EVENT_PRIVACY_DEBUG_PREFIX, 'Direct anonymous_event_rsvps load succeeded', {
          ...debugContext,
          value: eventPrivacyProfile?.anonymous_event_rsvps,
          normalizedValue: Boolean(eventPrivacyProfile?.anonymous_event_rsvps),
        });
        setAnonymousEventRsvps(Boolean(eventPrivacyProfile?.anonymous_event_rsvps));
      }

      return {
        ...(profileByUserId as Profile),
        email_notifications: notificationSettings?.email_notifications === true,
        emailNotificationsLoadFailed: Boolean(notificationSettingsError || !notificationSettings),
        anonymous_event_rsvps: Boolean(eventPrivacyProfile?.anonymous_event_rsvps),
      };
    },
    enabled: !!user?.id,
  });

  const jobsFrequencyQuery = useQuery({
    queryKey: ['jobs-email-frequency', user?.id],
    queryFn: async () => {
      if (!user?.id) throw new Error('Not authenticated');
      const { data, error } = await supabase
        .from('profiles')
        .select('jobs_email_frequency')
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) throw error;
      if (!data || !isJobsEmailFrequency(data.jobs_email_frequency)) throw new Error('Jobs email frequency unavailable');
      return data.jobs_email_frequency;
    },
    enabled: !!user?.id,
  });

  // Fetch user media
  const { data: media = [], isLoading: mediaLoading, refetch: refetchMedia } = useQuery({
    queryKey: ['user-media', user?.id],
    queryFn: fetchMedia,
    enabled: !!user?.id,
  });

  // Filter media by type
  const photos = media.filter(m => m.file_type === 'photo') as MediaItem[];
  const videos = media.filter(m => m.file_type === 'video') as MediaItem[];
  const audioFiles = media.filter(m => m.file_type === 'audio') as MediaItem[];
  const documents = media.filter(m => m.file_type === 'document') as MediaItem[];

  // Populate form when profile loads
  useEffect(() => {
    if (profile) {
      console.log(EVENT_PRIVACY_DEBUG_PREFIX, 'Hydrating settings form from profile query', {
        ...getEventPrivacyDebugContext(user?.id),
        anonymousEventRsvpsFromProfile: profile.anonymous_event_rsvps,
      });
      setDisplayName(profile.display_name || '');
      setStageName(profile.stage_name || '');
      setAvatarUrl(profile.avatar_url || '');
      setHeadline(profile.headline || '');
      setProfileRole(profile.role || '');
      setProfileBadges(profile.badges || []);
      setWebsiteUrl(((profile as unknown as { website_url?: string | null }).website_url) || '');
      setInstagramUrl(((profile as unknown as { instagram_url?: string | null }).instagram_url) || '');
      setMessagePrivacy(profile.message_privacy || 'mutuals_only');
      setAnonymousEventRsvps(profile.anonymous_event_rsvps ?? false);
      setEmailNotifications(profile.email_notifications === true);
      // Professional details
      setUnionStatus(profile.union_status || '');
      setRepresentation(profile.representation || '');
      setGearList(profile.gear_list || []);
      setShowUnionStatus(profile.show_union_status ?? false);
      setShowRepresentation(profile.show_representation ?? false);
      setShowGearList(profile.show_gear_list ?? false);
    }
  }, [profile]);

  // Update profile mutation
  const updateProfile = useMutation({
    mutationFn: async (updates: Partial<Profile>) => {
      if (!user?.id) throw new Error('Not authenticated');
      
      const { data, error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('user_id', user.id);
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile', user?.id] });
      toast.success('Profile updated successfully!');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update profile');
    },
  });

  const updateEmailNotifications = useMutation({
    mutationFn: async (checked: boolean) => {
      if (!user?.id) throw new Error('Not authenticated');
      const { data, error } = await supabase
        .from('profiles')
        .update({ email_notifications: checked })
        .eq('user_id', user.id)
        .select('email_notifications')
        .maybeSingle();
      if (error) throw error;
      if (!data || data.email_notifications !== checked) throw new Error('Email preference was not saved');
      return checked;
    },
    onSuccess: (checked) => {
      setEmailNotifications(checked);
      setEmailSaveError('');
      queryClient.invalidateQueries({ queryKey: ['profile', user?.id] });
      toast.success('Email preference updated');
    },
    onError: (error: Error) => {
      setEmailSaveError(error.message || 'Failed to save email preference');
      toast.error(error.message || 'Failed to save email preference');
    },
  });

  const updateJobsEmailFrequency = useMutation({
    mutationFn: async (frequency: JobsEmailFrequency) => {
      if (!user?.id) throw new Error('Not authenticated');
      const { data, error } = await supabase
        .from('profiles')
        .update({ jobs_email_frequency: frequency })
        .eq('user_id', user.id)
        .select('jobs_email_frequency')
        .maybeSingle();
      if (error) throw error;
      if (!data || data.jobs_email_frequency !== frequency) throw new Error('Jobs email frequency was not saved');
      return frequency;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['jobs-email-frequency', user?.id] });
    },
    onSuccess: (frequency) => {
      queryClient.setQueryData(['jobs-email-frequency', user?.id], frequency);
      setJobsFrequencySaveError('');
      toast.success('Jobs email frequency updated');
    },
    onError: (error: Error) => {
      setJobsFrequencySaveError(error.message || 'Failed to save Jobs email frequency');
      toast.error(error.message || 'Failed to save Jobs email frequency');
    },
  });

  const updateAnonymousEventRsvpPreference = async (checked: boolean) => {
    const debugContext = getEventPrivacyDebugContext(user?.id);
    console.log(EVENT_PRIVACY_DEBUG_PREFIX, 'Toggle requested', {
      ...debugContext,
      checked,
      previousValue: anonymousEventRsvps,
      hasUser: Boolean(user?.id),
    });

    if (!user?.id) {
      console.warn(EVENT_PRIVACY_DEBUG_PREFIX, 'Toggle ignored because no authenticated user is available', debugContext);
      return;
    }

    const previousValue = anonymousEventRsvps;
    setAnonymousEventRsvps(checked);

    console.log(EVENT_PRIVACY_DEBUG_PREFIX, 'Updating profiles.anonymous_event_rsvps directly', {
      ...debugContext,
      shouldAttendAnonymously: checked,
    });

    const { error } = await supabase
      .from('profiles')
      .update({ anonymous_event_rsvps: checked })
      .eq('user_id', user.id);

    if (error) {
      setAnonymousEventRsvps(previousValue);
      console.error(EVENT_PRIVACY_DEBUG_PREFIX, 'Direct profiles.anonymous_event_rsvps update failed', {
        ...debugContext,
        requestedValue: checked,
        rolledBackTo: previousValue,
        error,
      });
      console.error('ProfileSettingsPage: failed updating event privacy preference', error);
      if (/anonymous_event_rsvps|schema cache|column/i.test(error.message)) {
        toast.error('Event privacy setting is not available until the latest database migration is applied.');
        return;
      }

      toast.error(error.message || 'Failed to update event privacy setting');
      return;
    }

    console.log(EVENT_PRIVACY_DEBUG_PREFIX, 'Direct profiles.anonymous_event_rsvps update succeeded', {
      ...debugContext,
      requestedValue: checked,
      savedPreference: checked,
    });
    console.log(EVENT_PRIVACY_DEBUG_PREFIX, 'Invalidating event privacy related queries', debugContext);
    queryClient.invalidateQueries({ queryKey: ['profile', user?.id] });
    queryClient.invalidateQueries({ queryKey: ['event-rsvps'] });
    toast.success('Event privacy updated successfully!');
  };

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Create a URL for the cropper
    const reader = new FileReader();
    reader.onload = () => {
      setCropperImageSrc(reader.result as string);
      setCropperOpen(true);
    };
    reader.readAsDataURL(file);

    // Reset input
    if (avatarInputRef.current) {
      avatarInputRef.current.value = '';
    }
  };

  const handleCroppedAvatarUpload = async (blob: Blob) => {
    setUploadingAvatar(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const ownerId = authData.user?.id;
      if (!ownerId) {
        throw new Error('You must be signed in to update your profile picture.');
      }

      const fileName = `${ownerId}/avatars/avatar-${Date.now()}.jpg`;

      // Upload cropped image to storage
      const { error: uploadError } = await supabase.storage
        .from('profile-media')
        .upload(fileName, blob, {
          contentType: 'image/jpeg',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      // Get public URL
      const { data: urlData } = supabase.storage
        .from('profile-media')
        .getPublicUrl(fileName);

      // Update profile with new avatar URL
      const newAvatarUrl = `${urlData.publicUrl}?t=${Date.now()}`;
      setAvatarUrl(newAvatarUrl);
      
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: newAvatarUrl })
        .eq('user_id', ownerId);

      if (updateError) throw updateError;

      queryClient.invalidateQueries({ queryKey: ['profile', ownerId] });
      toast.success('Avatar updated!');
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to upload avatar'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validate before submitting
    const trimmedName = displayName.trim() || null;
    const trimmedStageName = stageName.trim() || null;
    const trimmedHeadline = headline.trim() || null;
    const trimmedRole = profileRole.trim() || null;

    if (trimmedName && !validateProfileField('display_name', trimmedName)) return;
    if (trimmedStageName && !validateProfileField('stage_name', trimmedStageName)) return;
    if (trimmedHeadline && !validateProfileField('headline', trimmedHeadline)) return;
    if (trimmedRole) {
      const roles = trimmedRole.split(',').map((r) => r.trim()).filter(Boolean);
      if (roles.length > 4) {
        toast.error('Maximum 4 roles allowed');
        return;
      }
      if (!validateProfileField('role', trimmedRole)) return;
    }

    // Validate website URL if provided
    const rawWebsite = websiteUrl.trim();
    let normalizedWebsite: string | null = null;
    if (rawWebsite) {
      const candidate = /^https?:\/\//i.test(rawWebsite) ? rawWebsite : `https://${rawWebsite}`;
      try {
        const u = new URL(candidate);
        if (!u.hostname.includes('.')) throw new Error('invalid');
        normalizedWebsite = u.toString().replace(/\/$/, '');
      } catch {
        toast.error('Please enter a valid website URL');
        return;
      }
    }

    // Normalize Instagram if provided
    const rawIg = instagramUrl.trim();
    let normalizedIg: string | null = null;
    if (rawIg) {
      let handle = rawIg.replace(/^@/, '');
      const igMatch = handle.match(/instagram\.com\/([^/?#]+)/i);
      if (igMatch) handle = igMatch[1];
      handle = handle.replace(/\/$/, '');
      if (!/^[A-Za-z0-9._]+$/.test(handle)) {
        toast.error('Please enter a valid Instagram username or URL');
        return;
      }
      normalizedIg = `https://www.instagram.com/${handle}`;
    }

    updateProfile.mutate({
      display_name: trimmedName,
      stage_name: trimmedStageName,
      avatar_url: avatarUrl.trim() || null,
      headline: trimmedHeadline,
      role: trimmedRole,
      badges: profileBadges.length > 0 ? profileBadges : null,
      message_privacy: messagePrivacy,
      website_url: normalizedWebsite,
      instagram_url: normalizedIg,
    } as Partial<Profile>);
  };

  const handleDeleteMedia = async (id: string, filePath: string) => {
    await deleteFile(id, filePath);
    refetchMedia();
  };

  const handleVisibilityChange = async (id: string, visibility: Visibility) => {
    await updateVisibility(id, visibility);
    refetchMedia();
  };

  const getInitials = (name: string | null, email: string | null) => {
    if (name) {
      return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    }
    return email?.charAt(0).toUpperCase() || 'U';
  };

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => {
            const state = location.state as { returnTo?: string } | null;
            if (state?.returnTo) navigate(state.returnTo);
            else navigate('/');
          }}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-2xl font-bold">Profile Settings</h1>
        </div>

        {/* Settings Form */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <User className="h-5 w-5" />
              Edit Profile
            </CardTitle>
            <CardDescription>
              Update your public profile information
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="displayName">Display Name</Label>
                <Input
                  id="displayName"
                  type="text"
                  placeholder="Jane Doe"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={100}
                />
                <p className="text-xs text-muted-foreground">
                  This is how your name will appear to others
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="stageName">Stage Name</Label>
                <Input
                  id="stageName"
                  type="text"
                  placeholder="Your stage or professional name (optional)"
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  maxLength={100}
                />
                <p className="text-xs text-muted-foreground">
                  If you have a stage name, it will display prominently on your profile
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="profileRole">Title</Label>
                <Input
                  id="profileRole"
                  type="text"
                  placeholder="Director, Actor, Cinematographer"
                  value={profileRole}
                  onChange={(e) => setProfileRole(e.target.value)}
                  maxLength={100}
                />
                <p className="text-xs text-muted-foreground">
                  Up to 4 roles, comma-separated. Shown on your profile as your professional title.
                </p>
              </div>

              <div className="space-y-2">
                <Label>Affiliation</Label>
                {profileBadges.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {profileBadges.map((tag) => {
                      const option = AFFILIATION_OPTIONS.find((o) => o.tag === tag);
                      return (
                        <div key={tag} className="flex items-center gap-1 px-2 py-1 bg-secondary rounded-md">
                          <span className="text-sm">{option?.label || tag}</span>
                          <button
                            type="button"
                            onClick={() => setProfileBadges((prev) => prev.filter((b) => b !== tag))}
                            className="text-muted-foreground hover:text-destructive"
                            aria-label={`Remove ${option?.label || tag}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <Select
                  onValueChange={(val) => {
                    if (!profileBadges.includes(val)) {
                      setProfileBadges((prev) => [...prev, val]);
                    }
                  }}
                  value=""
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Add affiliation…" />
                  </SelectTrigger>
                  <SelectContent>
                    {AFFILIATION_OPTIONS.filter((o) => !profileBadges.includes(o.tag)).map((o) => (
                      <SelectItem key={o.tag} value={o.tag}>
                        {o.label}
                      </SelectItem>
                    ))}
                    {AFFILIATION_OPTIONS.every((o) => profileBadges.includes(o.tag)) && (
                      <SelectItem value="__none__" disabled>All affiliations added</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="headline">Headline</Label>
                <Textarea
                  id="headline"
                  placeholder="Actor, Director, and Playwright based in NYC"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  maxLength={200}
                  rows={3}
                />
                <p className="text-xs text-muted-foreground">
                  A short bio or tagline ({headline.length}/200)
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="instagramUrl">Instagram</Label>
                <Input
                  id="instagramUrl"
                  type="text"
                  placeholder="@yourhandle or https://instagram.com/yourhandle"
                  value={instagramUrl}
                  onChange={(e) => setInstagramUrl(e.target.value)}
                  maxLength={200}
                />
                <p className="text-xs text-muted-foreground">
                  Shown next to your website link below your name.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="websiteUrl">Website</Label>
                <Input
                  id="websiteUrl"
                  type="url"
                  placeholder="https://yourwebsite.com"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  maxLength={500}
                />
                <p className="text-xs text-muted-foreground">
                  Shown as a link directly below your name on your profile
                </p>
              </div>

              <div className="flex gap-3">
                <Button 
                  type="submit" 
                  disabled={updateProfile.isPending}
                  className="flex-1"
                >
                  {updateProfile.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 h-4 w-4" />
                      Save Changes
                    </>
                  )}
                </Button>
                <Button 
                  type="button" 
                  variant="outline"
                  onClick={() => navigate('/')}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Message Privacy Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <MessageCircle className="h-5 w-5" />
              Message Settings
            </CardTitle>
            <CardDescription>
              Control who can send you direct messages
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RadioGroup
              value={messagePrivacy}
              onValueChange={(value) => {
                setMessagePrivacy(value);
                updateProfile.mutate({ message_privacy: value });
              }}
              className="space-y-4"
            >
              <div className="flex items-start space-x-3 p-4 border border-border rounded-lg hover:bg-accent/50 transition-colors">
                <RadioGroupItem value="mutuals_only" id="mutuals_only" className="mt-1" />
                <div className="flex-1">
                  <Label htmlFor="mutuals_only" className="flex items-center gap-2 cursor-pointer">
                    <Lock className="w-4 h-4 text-muted-foreground" />
                    <span className="font-medium">Mutual Connections Only</span>
                  </Label>
                  <p className="text-sm text-muted-foreground mt-1">
                    Only people you follow who also follow you back can message you
                  </p>
                </div>
              </div>
              
              <div className="flex items-start space-x-3 p-4 border border-border rounded-lg hover:bg-accent/50 transition-colors">
                <RadioGroupItem value="open" id="open" className="mt-1" />
                <div className="flex-1">
                  <Label htmlFor="open" className="flex items-center gap-2 cursor-pointer">
                    <Globe className="w-4 h-4 text-muted-foreground" />
                    <span className="font-medium">Open to All</span>
                  </Label>
                  <p className="text-sm text-muted-foreground mt-1">
                    Anyone on the platform can send you messages
                  </p>
                </div>
              </div>
            </RadioGroup>
          </CardContent>
        </Card>

        {/* Event Privacy Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <EyeOff className="h-5 w-5" />
              Event Privacy
            </CardTitle>
            <CardDescription>
              Choose how your RSVP appears on event attendee lists
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between p-4 border border-border rounded-lg">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-full bg-muted">
                  <EyeOff className="w-4 h-4 text-muted-foreground" />
                </div>
                <div>
                  <p className="font-medium">Attend events anonymously</p>
                  <p className="text-sm text-muted-foreground">
                    Hide your name from public attendee lists and include your RSVP in the anonymous count
                  </p>
                </div>
              </div>
              <Switch
                checked={anonymousEventRsvps}
                onCheckedChange={updateAnonymousEventRsvpPreference}
              />
            </div>
          </CardContent>
        </Card>

        {/* Appearance / Theme */}
        <AppearanceCard />

        {/* Email Notification Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Mail className="h-5 w-5" />
              Email Notifications
            </CardTitle>
            <CardDescription>
              Choose whether to receive email alerts for important activity
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between p-4 border border-border rounded-lg">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-full bg-muted">
                  <Bell className="w-4 h-4 text-muted-foreground" />
                </div>
                <div>
                  <p className="font-medium">Email Notifications</p>
                  <p className="text-sm text-muted-foreground">
                    Receive emails for new messages, role applications, and project invitations
                  </p>
                  {(!profile || profile.emailNotificationsLoadFailed) && (
                    <p className="text-sm text-destructive" role="alert">Unable to load email preference.</p>
                  )}
                  {emailSaveError && <p className="text-sm text-destructive" role="alert">{emailSaveError}</p>}
                </div>
              </div>
              <Switch
                checked={emailNotifications}
                disabled={!profile || profile.emailNotificationsLoadFailed || updateEmailNotifications.isPending}
                onCheckedChange={(checked) => {
                  setEmailSaveError('');
                  updateEmailNotifications.mutate(checked);
                }}
              />
            </div>
            <div className="mt-4 space-y-2 p-4 border border-border rounded-lg">
              <Label htmlFor="jobs-email-frequency">Jobs email frequency</Label>
              <p className="text-sm text-muted-foreground">
                Jobs emails also require email notifications to be enabled. Off applies only to Jobs emails. This frequency preference is not yet applied to delivery.
              </p>
              <Select
                value={jobsFrequencyQuery.isError ? '' : jobsFrequencyQuery.data ?? ''}
                disabled={!jobsFrequencyQuery.data || jobsFrequencyQuery.isError || updateJobsEmailFrequency.isPending}
                onValueChange={(value) => {
                  if (!isJobsEmailFrequency(value)) return;
                  setJobsFrequencySaveError('');
                  updateJobsEmailFrequency.mutate(value);
                }}
              >
                <SelectTrigger id="jobs-email-frequency">
                  <SelectValue placeholder={jobsFrequencyQuery.isLoading ? 'Loading frequency…' : 'Frequency unavailable'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="off">Off</SelectItem>
                </SelectContent>
              </Select>
              {jobsFrequencyQuery.isError && <p className="text-sm text-destructive" role="alert">Unable to load Jobs email frequency.</p>}
              {jobsFrequencySaveError && <p className="text-sm text-destructive" role="alert">{jobsFrequencySaveError}</p>}
            </div>
          </CardContent>
        </Card>

        {/* Change Password */}
        <ChangePasswordCard />

        {/* Onboarding Tour */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Compass className="h-5 w-5" />
              Onboarding Tour
            </CardTitle>
            <CardDescription>
              Re-take the guided walkthrough of Inlight any time.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between p-4 border border-border rounded-lg">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-full bg-muted">
                  <Compass className="w-4 h-4 text-muted-foreground" />
                </div>
                <div>
                  <p className="font-medium">Restart the tour</p>
                  <p className="text-sm text-muted-foreground">
                    Re-launch the 7-step onboarding tour from your profile.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                onClick={() => {
                  startTour();
                  if (user) navigate(`/profile/${user.id}`);
                }}
              >
                Start tour
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Professional Details */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Briefcase className="h-5 w-5" />
              Professional Details
            </CardTitle>
            <CardDescription>
              Manage your union status, representation, and personal gear. Toggle which ones appear on your public profile.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Union Status */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label htmlFor="unionStatus">Union Status</Label>
                <div className="flex items-center gap-2">
                  <Label htmlFor="showUnionStatus" className="text-sm text-muted-foreground">
                    Display on profile
                  </Label>
                  <Checkbox
                    id="showUnionStatus"
                    checked={showUnionStatus}
                    onCheckedChange={(checked) => {
                      setShowUnionStatus(checked === true);
                      updateProfile.mutate({ show_union_status: checked === true });
                    }}
                  />
                </div>
              </div>
              <Input
                id="unionStatus"
                type="text"
                placeholder="e.g., SAG-AFTRA, AEA, Non-Union"
                value={unionStatus}
                onChange={(e) => setUnionStatus(e.target.value)}
                onBlur={() => {
                  updateProfile.mutate({ union_status: unionStatus.trim() || null });
                }}
                maxLength={100}
              />
            </div>

            {/* Representation */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label htmlFor="representation">Representation</Label>
                <div className="flex items-center gap-2">
                  <Label htmlFor="showRepresentation" className="text-sm text-muted-foreground">
                    Display on profile
                  </Label>
                  <Checkbox
                    id="showRepresentation"
                    checked={showRepresentation}
                    onCheckedChange={(checked) => {
                      setShowRepresentation(checked === true);
                      updateProfile.mutate({ show_representation: checked === true });
                    }}
                  />
                </div>
              </div>
              <Input
                id="representation"
                type="text"
                placeholder="e.g., Agency name"
                value={representation}
                onChange={(e) => setRepresentation(e.target.value)}
                onBlur={() => {
                  updateProfile.mutate({ representation: representation.trim() || null });
                }}
                maxLength={200}
              />
            </div>

            {/* Personal Gear */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Personal Gear</Label>
                <div className="flex items-center gap-2">
                  <Label htmlFor="showGearList" className="text-sm text-muted-foreground">
                    Display on profile
                  </Label>
                  <Checkbox
                    id="showGearList"
                    checked={showGearList}
                    onCheckedChange={(checked) => {
                      setShowGearList(checked === true);
                      updateProfile.mutate({ show_gear_list: checked === true });
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mb-2">
                {gearList.map((gear, i) => (
                  <div key={i} className="flex items-center gap-1 px-2 py-1 bg-secondary rounded-md">
                    <span className="text-sm">{gear}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = gearList.filter((_, idx) => idx !== i);
                        setGearList(updated);
                        updateProfile.mutate({ gear_list: updated });
                      }}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  type="text"
                  placeholder="Add gear item"
                  value={newGear}
                  onChange={(e) => setNewGear(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newGear.trim()) {
                      e.preventDefault();
                      if (newGear.trim().length > 100) {
                        toast.error('Gear item must be 100 characters or less');
                        return;
                      }
                      if (gearList.includes(newGear.trim())) {
                        toast.error('Gear already exists');
                        return;
                      }
                      const updated = [...gearList, newGear.trim()];
                      setGearList(updated);
                      setNewGear('');
                      updateProfile.mutate({ gear_list: updated });
                    }
                  }}
                  maxLength={100}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (!newGear.trim()) return;
                    if (newGear.trim().length > 100) {
                      toast.error('Gear item must be 100 characters or less');
                      return;
                    }
                    if (gearList.includes(newGear.trim())) {
                      toast.error('Gear already exists');
                      return;
                    }
                    const updated = [...gearList, newGear.trim()];
                    setGearList(updated);
                    setNewGear('');
                    updateProfile.mutate({ gear_list: updated });
                  }}
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Press Enter or click + to add gear items
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Media Management */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Your Media</CardTitle>
            <CardDescription>
              Upload and manage your photos, videos, audio, and documents
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="photos" className="w-full">
              <div className="overflow-x-auto scrollbar-thin -mx-4 px-4 sm:mx-0 sm:px-0">
                <TabsList className="inline-flex w-auto min-w-full sm:min-w-0">
                  <TabsTrigger value="photos" className="flex items-center gap-2 flex-shrink-0 whitespace-nowrap">
                    <Image className="h-4 w-4" />
                    <span className="hidden sm:inline">Photos</span>
                    {photos.length > 0 && <span className="text-xs">({photos.length})</span>}
                  </TabsTrigger>
                  <TabsTrigger value="videos" className="flex items-center gap-2 flex-shrink-0 whitespace-nowrap">
                    <Video className="h-4 w-4" />
                    <span className="hidden sm:inline">Videos</span>
                    {videos.length > 0 && <span className="text-xs">({videos.length})</span>}
                  </TabsTrigger>
                  <TabsTrigger value="audio" className="flex items-center gap-2 flex-shrink-0 whitespace-nowrap">
                    <Music className="h-4 w-4" />
                    <span className="hidden sm:inline">Audio</span>
                    {audioFiles.length > 0 && <span className="text-xs">({audioFiles.length})</span>}
                  </TabsTrigger>
                  <TabsTrigger value="documents" className="flex items-center gap-2 flex-shrink-0 whitespace-nowrap">
                    <FileText className="h-4 w-4" />
                    <span className="hidden sm:inline">Docs</span>
                    {documents.length > 0 && <span className="text-xs">({documents.length})</span>}
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="photos" className="mt-6">
                {user?.id && (
                  <MediaUploader
                    userId={user.id}
                    mediaType="photo"
                    items={photos}
                    onUploadComplete={refetchMedia}
                    onDelete={handleDeleteMedia}
                    onVisibilityChange={handleVisibilityChange}
                  />
                )}
              </TabsContent>

              <TabsContent value="videos" className="mt-6">
                {user?.id && (
                  <MediaUploader
                    userId={user.id}
                    mediaType="video"
                    items={videos}
                    onUploadComplete={refetchMedia}
                    onDelete={handleDeleteMedia}
                    onVisibilityChange={handleVisibilityChange}
                  />
                )}
              </TabsContent>

              <TabsContent value="audio" className="mt-6">
                {user?.id && (
                  <MediaUploader
                    userId={user.id}
                    mediaType="audio"
                    items={audioFiles}
                    onUploadComplete={refetchMedia}
                    onDelete={handleDeleteMedia}
                    onVisibilityChange={handleVisibilityChange}
                  />
                )}
              </TabsContent>

              <TabsContent value="documents" className="mt-6">
                {user?.id && (
                  <MediaUploader
                    userId={user.id}
                    mediaType="document"
                    items={documents}
                    onUploadComplete={refetchMedia}
                    onDelete={handleDeleteMedia}
                    onVisibilityChange={handleVisibilityChange}
                  />
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* Showcase Settings */}
        <ShowcaseSettings />
      </div>
    </div>
  );
};

export default ProfileSettingsPage;
