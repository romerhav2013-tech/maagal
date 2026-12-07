import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { isConfigured } from './lib/supabase';
import { AuthProvider, useAuth } from './state/auth';
import { CircleProvider, useCircle } from './state/circle';
import { Spinner, ToastHost } from './components/ui';
import Layout from './components/Layout';
import { LoginPage, ResetRequestPage, NewPasswordPage } from './pages/Auth';
import { JoinPage, NewCirclePage } from './pages/Onboarding';
import HomePage from './pages/Home';
import VisitsPage from './pages/Visits';
import TasksPage from './pages/Tasks';
import HealthPage from './pages/Health';
import MedicationPage from './pages/Medication';
import DoctorVisitPage from './pages/DoctorVisit';
import ExpensesPage from './pages/Expenses';
import LoadPage from './pages/Load';
import SettingsPage from './pages/Settings';

export default function App() {
  if (!isConfigured) return <NotConfigured />;
  return (
    <AuthProvider>
      <Gate />
      <ToastHost />
    </AuthProvider>
  );
}

function Gate() {
  const { session, loading, recovering } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (recovering) return <NewPasswordPage />;
  if (!session) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/reset" element={<ResetRequestPage />} />
        <Route path="*" element={<Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />} />
      </Routes>
    );
  }
  return (
    <CircleProvider>
      <SignedIn />
    </CircleProvider>
  );
}

function SignedIn() {
  const { loading, circles } = useCircle();
  if (loading) return <Spinner />;
  return (
    <Routes>
      <Route path="/join/:token" element={<JoinPage />} />
      <Route path="/new-circle" element={<NewCirclePage />} />
      <Route path="/login" element={<AfterLogin />} />
      {circles.length === 0 ? (
        <Route path="*" element={<NewCirclePage first />} />
      ) : (
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="visits" element={<VisitsPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="health" element={<HealthPage />} />
          <Route path="health/med/:id" element={<MedicationPage />} />
          <Route path="health/doctor/:id" element={<DoctorVisitPage />} />
          <Route path="expenses" element={<ExpensesPage />} />
          <Route path="load" element={<LoadPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      )}
    </Routes>
  );
}

/** אחרי כניסה – חוזרים לאן שהתכוונו (למשל לינק הזמנה) */
function AfterLogin() {
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  return <Navigate to={next.startsWith('/') && !next.startsWith('//') ? next : '/'} replace />;
}

function NotConfigured() {
  return (
    <div className="auth-wrap">
      <div className="card stack">
        <h1>כמעט מוכן</h1>
        <p>חסרים משתני הסביבה של Supabase:</p>
        <p dir="ltr" style={{ textAlign: 'left' }}><code>VITE_SUPABASE_URL</code><br /><code>VITE_SUPABASE_ANON_KEY</code></p>
        <p className="muted">מוסיפים אותם ב-Vercel ← Settings ← Environment Variables, ואז עושים Redeploy. ההסבר המלא ב-README.</p>
      </div>
    </div>
  );
}
