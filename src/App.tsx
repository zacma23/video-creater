import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  CreditCard,
  Film,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  Sliders,
  Upload,
  X,
} from 'lucide-react';
import { AdminConsole } from './components/AdminConsole';
import { ComplianceCenter } from './components/ComplianceCenter';
import { DashboardOverview } from './components/DashboardOverview';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingView } from './components/LandingView';
import { LibraryView } from './components/LibraryView';
import { PlansCreditsView } from './components/PlansCreditsView';
import { ProjectStudio } from './components/ProjectStudio';
import { UploadWorkspace } from './components/UploadWorkspace';
import { ZacmaLogo } from './components/ZacmaLogo';
import { apiFetch } from './lib/api';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  deleteVideoProject,
  ensureUserProfile,
  listComplianceReports,
  listDownloadLogs,
  listPayments,
  listPlanConfigs,
  listProcessingJobs,
  listUserProjects,
} from './lib/firestoreService';
import {
  ADMIN_EMAIL,
  DEFAULT_PLANS,
  type ComplianceReport,
  type DownloadLog,
  type PaymentRecord,
  type PlanConfig,
  type ProcessingJob,
  type UserProfile,
  type VideoProject,
} from './types/studio';

type AppRoute = 'overview' | 'upload' | 'studio' | 'library' | 'compliance' | 'plans' | 'admin';

function StudioShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [route, setRoute] = useState<AppRoute>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeProject, setActiveProject] = useState<VideoProject | null>(null);

  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [reports, setReports] = useState<ComplianceReport[]>([]);
  const [downloads, setDownloads] = useState<DownloadLog[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [plans, setPlans] = useState<PlanConfig[]>(DEFAULT_PLANS);
  const [dataLoading, setDataLoading] = useState(false);

  const loadWorkspaceData = useCallback(async (user: User, userProfile: UserProfile) => {
    setDataLoading(true);
    try {
      const [projList, jobList, repList, dlList, payList, planList] = await Promise.all([
        listUserProjects(user.uid),
        listProcessingJobs(user.uid, userProfile.role === 'admin'),
        listComplianceReports(user.uid, userProfile.role === 'admin'),
        listDownloadLogs(user.uid, userProfile.role === 'admin'),
        listPayments(user.uid, userProfile.role === 'admin'),
        listPlanConfigs(),
      ]);
      setProjects(projList);
      setJobs(jobList);
      setReports(repList);
      setDownloads(dlList);
      setPayments(payList);
      setPlans(planList);
    } catch (err) {
      console.error('Failed to load workspace data:', err);
    } finally {
      setDataLoading(false);
    }
  }, []);

  const refreshProfileAndData = useCallback(async () => {
    if (!firebaseUser) return;
    const p = await ensureUserProfile({
      uid: firebaseUser.uid,
      displayName: firebaseUser.displayName,
      email: firebaseUser.email,
      photoURL: firebaseUser.photoURL,
      emailVerified: firebaseUser.emailVerified,
    });
    setProfile(p);
    await loadWorkspaceData(firebaseUser, p);
  }, [firebaseUser, loadWorkspaceData]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const p = await ensureUserProfile({
            uid: user.uid,
            displayName: user.displayName,
            email: user.email,
            photoURL: user.photoURL,
            emailVerified: user.emailVerified,
          });
          setProfile(p);
          await loadWorkspaceData(user, p);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to initialize your account profile.');
        }
      } else {
        setProfile(null);
        setProjects([]);
        setJobs([]);
        setReports([]);
        setDownloads([]);
        setPayments([]);
        setActiveProject(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadWorkspaceData]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setRoute('overview');
  };

  const handleOpenProject = (project: VideoProject) => {
    setActiveProject(project);
    setRoute('studio');
    setMobileMenuOpen(false);
  };

  const handleDeleteProject = async (project: VideoProject) => {
    try {
      await deleteVideoProject(project.id);
      await apiFetch(`/api/projects/${project.id}/files`, { method: 'DELETE' }).catch(() => {});
      setProjects((prev) => prev.filter((p) => p.id !== project.id));
      if (activeProject?.id === project.id) {
        setActiveProject(null);
        setRoute('overview');
      }
    } catch (err) {
      console.error('Delete project failed:', err);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center space-y-3">
          <ZacmaLogo />
          <p className="text-sm text-slate-500">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return (
      <LandingView
        onSignIn={() => void handleSignIn()}
        signingIn={signingIn}
        authError={authError}
      />
    );
  }

  const isAdmin = profile.role === 'admin' || (firebaseUser.emailVerified && firebaseUser.email === ADMIN_EMAIL);

  const navItems: Array<{ id: AppRoute; label: string; icon: typeof LayoutDashboard; show?: boolean }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'upload', label: 'Upload Video', icon: Upload },
    { id: 'library', label: 'Library', icon: Film },
    { id: 'compliance', label: 'Compliance', icon: ShieldCheck },
    { id: 'plans', label: 'Plans & Credits', icon: CreditCard },
    { id: 'admin', label: 'Admin Console', icon: Sliders, show: isAdmin },
  ];

  const routeLabel =
    route === 'studio'
      ? activeProject?.title || 'Project Studio'
      : navItems.find((i) => i.id === route)?.label || 'Overview';

  const navigate = (next: AppRoute) => {
    setRoute(next);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-5 flex items-center border-b border-slate-200">
          <button type="button" onClick={() => navigate('overview')} className="focus-visible:outline-none">
            <ZacmaLogo />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems
            .filter((item) => item.show !== false)
            .map((item) => {
              const Icon = item.icon;
              const active = route === item.id || (route === 'studio' && item.id === 'library');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs text-slate-600">
            <p className="font-semibold text-slate-900 truncate">{profile.displayName}</p>
            <p className="text-slate-500 capitalize">
              {profile.plan} · <span className="font-mono tabular-nums">{profile.credits.toLocaleString()}</span> credits
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/40" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <ZacmaLogo compact />
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems
                .filter((item) => item.show !== false)
                .map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                        active ? 'bg-blue-50 text-blue-800' : 'text-slate-600'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Zacma Studio</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">{routeLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('upload')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Video
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto">
          {route === 'overview' && (
            <DashboardOverview
              profile={profile}
              projects={projects}
              jobs={jobs}
              loading={dataLoading}
              onNewUpload={() => navigate('upload')}
              onOpenProject={handleOpenProject}
              onDeleteProject={(p) => void handleDeleteProject(p)}
            />
          )}

          {route === 'upload' && (
            <UploadWorkspace
              profile={profile}
              onProfileRefresh={() => void refreshProfileAndData()}
              onProjectReady={(p) => {
                setProjects((prev) => [p, ...prev.filter((x) => x.id !== p.id)]);
                setActiveProject(p);
                setRoute('studio');
              }}
            />
          )}

          {route === 'studio' && activeProject && (
            <ProjectStudio
              profile={profile}
              project={activeProject}
              onBack={() => navigate('overview')}
              onProfileRefresh={() => void refreshProfileAndData()}
              onProjectUpdated={(updated) => {
                setActiveProject(updated);
                setProjects((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
              }}
            />
          )}

          {route === 'library' && (
            <LibraryView
              projects={projects}
              downloads={downloads}
              onOpenProject={handleOpenProject}
              onDeleteProject={(p) => void handleDeleteProject(p)}
              onNewUpload={() => navigate('upload')}
            />
          )}

          {route === 'compliance' && (
            <ComplianceCenter
              profile={profile}
              projects={projects}
              reports={reports}
              onRefresh={() => void refreshProfileAndData()}
            />
          )}

          {route === 'plans' && (
            <PlansCreditsView
              profile={profile}
              plans={plans}
              payments={payments}
            />
          )}

          {route === 'admin' && isAdmin && (
            <AdminConsole
              adminProfile={profile}
              plans={plans}
              onPlansUpdated={() => void refreshProfileAndData()}
            />
          )}
        </main>

        <footer className="px-4 sm:px-8 py-4 border-t border-slate-200 bg-white text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>Zacma Technology Group · video.zacmaa.net</span>
          <span>Empowering Businesses Through Technology</span>
        </footer>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioShell />
    </ErrorBoundary>
  );
}
