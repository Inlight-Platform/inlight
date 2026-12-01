import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, formatDistanceToNow } from 'date-fns';
import { 
  MapPin, DollarSign, Clock, Users, Briefcase, Globe, Building2,
  CheckCircle2, Bookmark, BookmarkCheck, CalendarPlus, Pencil, Trash2, ExternalLink, X
} from 'lucide-react';
import { useSavedItems } from '@/hooks/useSavedItems';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useAdmin } from '@/hooks/useAdmin';
import { OpportunityView, useOpportunities } from '@/hooks/useOpportunities';
import { buildOpportunityCalendarUrl, parseDeadlineDate, isDeadlinePassed, useDeadlineRefresh } from '@/lib/opportunityCalendar';
import ApplicationDialog from './ApplicationDialog';
import OpportunityDetailSheet from './OpportunityDetailSheet';
import EditOpportunityDialog from './EditOpportunityDialog';
import { DeleteConfirmDialog } from '@/components/ui/delete-confirm-dialog';
import { VisitorAuthPrompt } from '@/components/auth/VisitorAuthPrompt';

interface OpportunityCardProps {
  opportunity: OpportunityView;
  compact?: boolean;
}

const opportunityTypeColors: Record<string, string> = {
  job: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  casting: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  gig: 'bg-green-500/20 text-green-400 border-green-500/30',
  collaboration: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
};

const experienceLevelLabels: Record<string, string> = {
  entry: 'Entry Level',
  intermediate: 'Intermediate',
  senior: 'Professional',
  any: 'Any Level',
};

const OpportunityCard: React.FC<OpportunityCardProps> = ({ opportunity, compact = false }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isAdmin } = useAdmin();
  const { deleteOpportunity } = useOpportunities();
  const { isSaved, toggleSave } = useSavedItems();
  const [showApplicationDialog, setShowApplicationDialog] = useState(false);
  const [showDetailSheet, setShowDetailSheet] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showVisitorAuthPrompt, setShowVisitorAuthPrompt] = useState(false);
  const [hasAppliedDB, setHasAppliedDB] = useState(false);
  const [posterProfile, setPosterProfile] = useState<{
    display_name: string | null;
    avatar_url: string | null;
    user_id: string;
  } | null>(null);
  
  useDeadlineRefresh([opportunity.deadline]);
  const deadlineDate = parseDeadlineDate(opportunity.deadline);
  const isDeadlinePast = isDeadlinePassed(opportunity.deadline);
  const calendarUrl = opportunity.actionType === 'calendar'
    ? buildOpportunityCalendarUrl(opportunity)
    : null;
  const hasUsableExternalLink = (() => {
    if (!opportunity.linkUrl) return false;

    try {
      const parsed = new URL(opportunity.linkUrl);
      const host = parsed.hostname.toLowerCase();
      return (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        !host.includes('inlight') &&
        host !== 'localhost' &&
        host !== '127.0.0.1'
      );
    } catch {
      return false;
    }
  })();
  const hasApplied = hasAppliedDB;

  // Fetch poster profile
  useEffect(() => {
    const fetchPosterProfile = async () => {
      const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opportunity.postedBy);
      if (!isUUID) return;

      const { data } = await supabase
        .from('profiles_public')
        .select('display_name, avatar_url, user_id')
        .eq('user_id', opportunity.postedBy)
        .maybeSingle();
      
      if (data) setPosterProfile(data);
    };
    fetchPosterProfile();
  }, [opportunity.postedBy]);
  
  // Check if user has applied
  useEffect(() => {
    const checkApplication = async () => {
      if (!user) return;
      const { data } = await supabase
        .from('opportunity_applications')
        .select('id')
        .eq('opportunity_id', opportunity.id)
        .eq('applicant_id', user.id)
        .maybeSingle();
      setHasAppliedDB(!!data);
    };
    checkApplication();
  }, [user, opportunity.id]);
  
  const handleApply = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (opportunity.actionType === 'calendar') {
      handleAddToCalendar(e);
    } else if (opportunity.actionType === 'external' && hasUsableExternalLink) {
      if (isDeadlinePassed(opportunity.deadline)) return;
      window.open(opportunity.linkUrl, '_blank', 'noopener,noreferrer');
    } else {
      if (!user) {
        setShowVisitorAuthPrompt(true);
        return;
      }
      setShowApplicationDialog(true);
    }
  };

  const handleAddToCalendar = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!calendarUrl) return;
    window.open(calendarUrl, '_blank', 'noopener,noreferrer');
  };

  const handleApplicationSubmitted = () => {
    setHasAppliedDB(true);
  };

  if (compact) {
    const compactApplyBy = opportunity.deadline ? parseDeadlineDate(opportunity.deadline) : null;

    return (
      <Card
        className="flex min-h-[140px] cursor-pointer flex-col justify-between border-border bg-card transition-all hover:border-primary/40 hover:shadow-md"
        onClick={handleApply}
      >
        <CardContent className="flex h-full flex-col justify-between gap-2 p-4">
          <div className="space-y-1">
            <h3 className="line-clamp-3 text-sm font-semibold leading-tight text-foreground">{opportunity.title}</h3>
            <p className="truncate text-xs text-muted-foreground">
              {opportunity.company || (opportunity.source === 'post' ? 'External opportunity' : 'Inlight')}
            </p>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex min-w-0 items-center gap-1">
              {compactApplyBy ? (
                <>
                  <CalendarPlus className="h-3 w-3 flex-shrink-0" />
                  <span className="truncate">Apply by {format(compactApplyBy, 'MMM d, yyyy')}</span>
                </>
              ) : (
                <>
                  {opportunity.isRemote ? <Globe className="h-3 w-3 flex-shrink-0" /> : <MapPin className="h-3 w-3 flex-shrink-0" />}
                  <span className="truncate">{opportunity.isRemote ? 'Remote' : opportunity.location}</span>
                </>
              )}
            </div>
            {opportunity.actionType === 'external' && hasUsableExternalLink && (
              <ExternalLink className="h-3.5 w-3.5 flex-shrink-0 text-primary" />
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="relative overflow-hidden hover:shadow-lg transition-all duration-200 border-border/50 hover:border-primary/30 cursor-pointer" onClick={() => setShowDetailSheet(true)}>
      {opportunity.imageUrl && (
        <div className="relative w-full aspect-video bg-muted overflow-hidden">
          <img
            src={opportunity.imageUrl}
            alt={opportunity.title}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        </div>
      )}
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <h3 className="text-xl font-semibold text-foreground mb-2">{opportunity.title}</h3>
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="outline" className={opportunityTypeColors[opportunity.type]}>
                {opportunity.type.charAt(0).toUpperCase() + opportunity.type.slice(1)}
              </Badge>
              {opportunity.status === 'closed' && <Badge variant="destructive">Closed</Badge>}
            </div>
            {opportunity.company && (
              <p className="text-muted-foreground flex items-center gap-1">
                <Building2 className="w-4 h-4" />{opportunity.company}
              </p>
            )}
          </div>
          {posterProfile && (
            <div 
              className={`flex items-center gap-2 ${user ? 'cursor-pointer hover:opacity-80' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                if (user) navigate(`/profile/${posterProfile.user_id}`);
              }}
            >
              <div className="text-right">
                <p className="text-sm font-medium">{posterProfile.display_name}</p>
              </div>
              <Avatar className="h-10 w-10 border-2 border-border">
                <AvatarImage src={posterProfile.avatar_url || undefined} />
                <AvatarFallback>{posterProfile.display_name?.[0] || 'U'}</AvatarFallback>
              </Avatar>
            </div>
          )}
        </div>
      </CardHeader>
      
      <CardContent className="space-y-4">
        <p className="text-muted-foreground line-clamp-3">{opportunity.description}</p>
        
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            {opportunity.isRemote ? <Globe className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
            <span>{opportunity.isRemote ? 'Remote' : opportunity.location}</span>
          </div>
          {opportunity.compensation && (
            <div className="flex items-center gap-2 text-primary font-medium">
              <DollarSign className="w-4 h-4" /><span>{opportunity.compensation}</span>
            </div>
          )}
          <div className="flex items-center gap-2 text-muted-foreground">
            <Briefcase className="w-4 h-4" />
            <span>{experienceLevelLabels[opportunity.experienceLevel] || 'Any Level'}</span>
          </div>
        </div>
        
        {deadlineDate && (
          <div className={`flex items-center gap-2 text-sm ${isDeadlinePast ? 'text-destructive' : 'text-muted-foreground'}`}>
            <Clock className="w-4 h-4" />
            <span>
              {isDeadlinePast 
                ? 'Deadline passed' 
                : (() => {
                    const dl = opportunity.deadline!;
                    const dlDate = deadlineDate!;
                    const hasTime = dl.includes('T');
                    const dateFormatted = format(dlDate, 'MMM d, yyyy');
                    const startDate = opportunity.startDate ? new Date(opportunity.startDate) : null;
                    const startValid = startDate && !isNaN(startDate.getTime());
                    const startFormatted = startValid ? format(startDate!, 'h:mm a') : '';
                    const endFormatted = hasTime ? format(dlDate, 'h:mm a') : '';
                    if (startFormatted && endFormatted) return `${dateFormatted} · ${startFormatted} – ${endFormatted}`;
                    if (startFormatted) return `${dateFormatted} · ${startFormatted}`;
                    if (endFormatted) return `${dateFormatted} · ${endFormatted}`;
                    return `Apply by ${dateFormatted}`;
                  })()}
            </span>
          </div>
        )}
        
        {opportunity.roles.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {opportunity.roles.map((role) => (
              <Badge key={role} variant="secondary" className="text-xs">{role}</Badge>
            ))}
          </div>
        )}
        
        {opportunity.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {opportunity.tags.slice(0, 5).map((tag) => (
              <Badge key={tag} variant="outline" className="text-xs text-muted-foreground">#{tag}</Badge>
            ))}
          </div>
        )}
        
        <div className="flex items-center justify-between pt-2 border-t border-border/50">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              Posted {formatDistanceToNow(new Date(opportunity.createdAt), { addSuffix: true })}
            </span>
            {user && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSave({
                    item_type: 'job',
                    item_id: opportunity.id,
                    item_title: opportunity.title,
                    item_metadata: {
                      company: opportunity.company,
                      type: opportunity.type,
                      location: opportunity.isRemote ? 'Remote' : opportunity.location,
                      description: opportunity.description?.slice(0, 200),
                      compensation: opportunity.compensation,
                      deadline: opportunity.deadline,
                      status: opportunity.status,
                      image_url: opportunity.imageUrl || null,
                      link_url: opportunity.linkUrl || null,
                      link_title: opportunity.linkTitle || null,
                      action_type: opportunity.actionType,
                      created_at: opportunity.createdAt,
                    },
                  });
                }}
                className="p-1 rounded-full hover:bg-accent transition-colors"
              >
                {isSaved('job', opportunity.title) ? (
                  <BookmarkCheck className="w-4 h-4 text-primary" />
                ) : (
                  <Bookmark className="w-4 h-4 text-muted-foreground" />
                )}
              </button>
            )}
            {user && (user.id === opportunity.postedBy || isAdmin) && (
              <button
                onClick={(e) => { e.stopPropagation(); setShowEditDialog(true); }}
                className="p-1 rounded-full hover:bg-accent transition-colors"
                title="Edit opportunity"
              >
                <Pencil className="w-4 h-4 text-muted-foreground" />
              </button>
            )}
            {user && (user.id === opportunity.postedBy || isAdmin) && (
              <button
                onClick={(e) => { e.stopPropagation(); setShowDeleteDialog(true); }}
                className="p-1 rounded-full hover:bg-destructive/20 transition-colors"
                title="Delete opportunity"
              >
                <Trash2 className="w-4 h-4 text-destructive" />
              </button>
            )}
          </div>
          
          <div className="flex items-center gap-2">
            {opportunity.linkUrl && opportunity.actionType !== 'external' && (
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => { e.stopPropagation(); window.open(opportunity.linkUrl, '_blank', 'noopener,noreferrer'); }}
                className="gap-1.5"
              >
                <ExternalLink className="w-4 h-4" />
                {opportunity.linkTitle || 'Visit Link'}
              </Button>
            )}
            {opportunity.actionType === 'calendar' ? (
              <Button 
                size="sm"
                variant="outline"
                disabled={!calendarUrl}
                onClick={handleAddToCalendar}
                className="gap-1.5"
              >
                <CalendarPlus className="w-4 h-4" />
                Add to Calendar
              </Button>
            ) : opportunity.actionType === 'external' ? (
              <Button
                size="sm"
                disabled={isDeadlinePast || opportunity.status !== 'open' || !hasUsableExternalLink}
                onClick={handleApply}
                className="bg-primary text-primary-foreground hover:bg-primary/90 gap-1.5"
              >
                <ExternalLink className="w-4 h-4" />
                {hasUsableExternalLink ? opportunity.linkTitle || 'Apply Externally' : 'Apply link unavailable'}
              </Button>
            ) : hasApplied ? (
              <div className="flex items-center gap-2 text-sm">
                <CheckCircle2 className="w-4 h-4 text-green-500" />
                <span className="text-green-500 font-medium">Applied</span>
              </div>
            ) : (
              <Button 
                size="sm"
                disabled={isDeadlinePast || opportunity.status !== 'open'}
                onClick={handleApply}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                Apply Now
              </Button>
            )}
          </div>
        </div>
      </CardContent>

      {showVisitorAuthPrompt && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-background/45 px-4 py-8 backdrop-blur-md sm:px-6"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute right-4 top-4 rounded-full bg-card/90 text-foreground shadow-lg hover:bg-card"
            onClick={() => setShowVisitorAuthPrompt(false)}
            aria-label="Close sign in prompt"
          >
            <X className="h-4 w-4" />
          </Button>
          <VisitorAuthPrompt
            compact
            title="Apply on Inlight"
            description="Sign in or create an account to apply."
            features={['Internal application', 'Creator profile', 'Application tracking']}
          />
        </div>
      )}

      <ApplicationDialog
        open={showApplicationDialog}
        onOpenChange={setShowApplicationDialog}
        opportunityId={opportunity.id}
        opportunityTitle={opportunity.title}
        onApplicationSubmitted={handleApplicationSubmitted}
      />

      <OpportunityDetailSheet
        opportunity={opportunity}
        open={showDetailSheet}
        onOpenChange={setShowDetailSheet}
        posterProfile={posterProfile}
        hasApplied={hasApplied}
        onApply={() => {
          if (!user) {
            setShowVisitorAuthPrompt(true);
            return;
          }
          setShowDetailSheet(false);
          setShowApplicationDialog(true);
        }}
        onEdit={user && (user.id === opportunity.postedBy || isAdmin) ? () => { setShowDetailSheet(false); setShowEditDialog(true); } : undefined}
        onDelete={user && (user.id === opportunity.postedBy || isAdmin) ? () => { setShowDetailSheet(false); setShowDeleteDialog(true); } : undefined}
      />

      <EditOpportunityDialog
        open={showEditDialog}
        onOpenChange={setShowEditDialog}
        opportunity={opportunity}
      />

      <DeleteConfirmDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        onConfirm={() => deleteOpportunity.mutate(opportunity.id)}
        title="Delete Opportunity"
        description="Are you sure you want to delete this opportunity? This action cannot be undone."
        isPending={deleteOpportunity.isPending}
      />
    </Card>
  );
};

export default OpportunityCard;
