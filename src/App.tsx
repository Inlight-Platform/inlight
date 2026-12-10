import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { BrowserRouter, Routes, Route, Outlet, useLocation, Navigate } from "react-router-dom";
import PageLayout from "@/components/layout/PageLayout";
import RequireAuth from "@/components/layout/RequireAuth";
import { useTrackPageView } from "@/hooks/usePageAnalytics";
import Index from "./pages/Index";
import ProfilePage from "./pages/ProfilePage";
import DirectoryPage from "./pages/DirectoryPage";
import PeoplePage from "./pages/PeoplePage";
import NetworkPage from "./pages/NetworkPage";
import FeedPage from "./pages/FeedPage";
import ResourcesPage from "./pages/ResourcesPage";
import InsightsPage from "./pages/InsightsPage";
import OpportunitiesPage from "./pages/OpportunitiesPage";
import MessagesPage from "./pages/MessagesPage";
import NotificationsPage from "./pages/NotificationsPage";
import AuthPage from "./pages/AuthPage";
import AuthConfirmPage from "./pages/AuthConfirmPage";
import AuthResetContinuePage from "./pages/AuthResetContinuePage";
import ProfileSettingsPage from "./pages/ProfileSettingsPage";
import ProjectsPage from "./pages/ProjectsPage";
import ProjectDetailPage from "./pages/ProjectDetailPage";
import ProjectNewPage from "./pages/ProjectNewPage";
import EventDashboardPage from "./pages/EventDashboardPage";
import GroupMembersPage from "./pages/GroupMembersPage";
import GroupAdminDashboardPage from "./pages/GroupAdminDashboardPage";
import DepartmentAdminPage from "./pages/DepartmentAdminPage";
import GroupPage from "./pages/GroupPage";
import DepartmentInvitationPage from "./pages/DepartmentInvitationPage";
import AdminPage from "./pages/AdminPage";
import CompanyProfilePage from "./pages/CompanyProfilePage";
import MySavesPage from "./pages/MySavesPage";
import NotFound from "./pages/NotFound";
import NetworkPieChartPage from "./pages/NetworkPieChartPage";
import ShowcasePage from "./pages/ShowcasePage";
import ShowcaseProfilePage from "./pages/ShowcaseProfilePage";
import ShowcaseJoinPage from "./pages/ShowcaseJoinPage";
import PlanSelectionPage from "./pages/PlanSelectionPage";
import PreviewPage from "./pages/PreviewPage";
import OnboardingSurveyPage from "./pages/OnboardingSurveyPage";
import OnboardingGate from "@/components/layout/OnboardingGate";
import { TourProvider } from "@/components/tour/TourProvider";
import PublicCompanyPage from "./pages/PublicCompanyPage";
import PublicCompanyProjectPage from "./pages/PublicCompanyProjectPage";
import PublicCompanyStaffPage from "./pages/PublicCompanyStaffPage";
import PublicEventPanelistPage from "./pages/PublicEventPanelistPage";

const RouteAnalytics = () => {
  const location = useLocation();
  useTrackPageView({
    eventName: 'page_view',
    path: location.pathname,
    enabled: location.pathname !== '/admin',
    trackDuration: true,
  });

  return null;
};

const AppShell = () => (
  <OnboardingGate>
    <TourProvider>
      <PageLayout>
        <Outlet />
      </PageLayout>
    </TourProvider>
  </OnboardingGate>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <RouteAnalytics />
        <Routes>
          {/* Public routes - no shell */}
          <Route path="/" element={<Index />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/auth/confirm" element={<AuthConfirmPage />} />
          <Route path="/auth/confirm/auth/confirm" element={<AuthConfirmPage />} />
          <Route path="/auth/reset/continue" element={<AuthResetContinuePage />} />
          <Route path="/department-invitation" element={<DepartmentInvitationPage />} />
          <Route path="/preview" element={<PreviewPage />} />
          <Route path="/showcase/join/:programSlug" element={<ShowcaseJoinPage />} />
          <Route path="/showcase/:programId/:userId" element={<ShowcaseProfilePage />} />
          <Route path="/showcase/:programId" element={<ShowcasePage />} />
          <Route path="/c/:companyId" element={<PublicCompanyPage />} />
          <Route path="/c/:companyId/project/:projectId" element={<PublicCompanyProjectPage />} />
          <Route path="/c/:companyId/staff/:userId" element={<PublicCompanyStaffPage />} />
          <Route path="/company-edit/:token" element={<CompanyProfilePage />} />
          <Route path="/industry-now" element={<Navigate to="/feed" replace />} />
          <Route path="/plan-selection" element={<RequireAuth><PlanSelectionPage /></RequireAuth>} />
          <Route path="/onboarding" element={<RequireAuth><OnboardingSurveyPage /></RequireAuth>} />

          {/* App shell (sidebar on desktop, bottom nav on mobile) */}
          <Route element={<AppShell />}>
            <Route path="/settings" element={<RequireAuth><ProfileSettingsPage /></RequireAuth>} />
            <Route path="/profile/:userId" element={<ProfilePage />} />
            <Route path="/directory/:badgeSlug" element={<DirectoryPage />} />
            <Route path="/feed" element={<FeedPage />} />
            <Route path="/people" element={<PeoplePage />} />
            <Route path="/mutuals" element={<PeoplePage />} />
            <Route path="/insights" element={<RequireAuth><InsightsPage /></RequireAuth>} />
            <Route path="/events" element={<Navigate to="/feed?tab=events" replace />} />
            <Route path="/events/:eventId/dashboard" element={<EventDashboardPage />} />
            <Route path="/events/:eventId/panelists/:panelistSlug" element={<PublicEventPanelistPage />} />
            <Route path="/events/:eventId" element={<FeedPage />} />
            <Route path="/opportunities" element={<OpportunitiesPage />} />
            <Route path="/messages" element={<RequireAuth><MessagesPage /></RequireAuth>} />
            <Route path="/messages/direct/:userId" element={<RequireAuth><MessagesPage /></RequireAuth>} />
            <Route path="/messages/group/:projectId" element={<RequireAuth><MessagesPage /></RequireAuth>} />
            <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
            <Route path="/network" element={<RequireAuth><NetworkPage /></RequireAuth>} />
            <Route path="/tickets" element={<Navigate to="/feed" replace />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/new" element={<RequireAuth><ProjectNewPage /></RequireAuth>} />
            <Route path="/projects/:projectId" element={<RequireAuth><ProjectDetailPage /></RequireAuth>} />
            <Route path="/stage-whisper" element={<Navigate to="/feed" replace />} />
            <Route path="/company/:companyId" element={<CompanyProfilePage />} />
            <Route path="/saves" element={<RequireAuth><MySavesPage /></RequireAuth>} />
            <Route path="/group" element={<GroupMembersPage />} />
            <Route path="/groups/admin" element={<RequireAuth><DepartmentAdminPage /></RequireAuth>} />
            <Route path="/groups/:slug/dashboard" element={<RequireAuth><GroupAdminDashboardPage /></RequireAuth>} />
            <Route path="/groups/:slug/posts/:postIdentifier" element={<GroupPage />} />
            <Route path="/groups/:slug/events/:eventIdentifier" element={<GroupPage />} />
            <Route path="/groups/:slug/projects/:projectIdentifier" element={<GroupPage />} />
            <Route path="/groups/:slug" element={<GroupPage />} />
            <Route path="/pie-chart" element={<NetworkPieChartPage />} />
            <Route path="/admin" element={<RequireAuth><AdminPage /></RequireAuth>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
