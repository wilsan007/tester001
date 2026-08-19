import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout.js';
import { useSession } from './store/session.js';
import { LoginPage } from './pages/LoginPage.js';
import { ActionsPage } from './pages/ActionsPage.js';
import { ActionRunnerPage } from './pages/ActionRunnerPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { QualityPage } from './pages/QualityPage.js';
import { AuditReadinessPage } from './pages/AuditReadinessPage.js';
import { WorkflowsPage } from './pages/WorkflowsPage.js';
import { ProgrammePage } from './pages/ProgrammePage.js';

export function App(): JSX.Element {
  const token = useSession((state) => state.token);

  if (!token) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/actions" element={<ActionsPage />} />
        <Route path="/actions/:actionId" element={<ActionRunnerPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/quality" element={<QualityPage />} />
        <Route path="/audit-readiness" element={<AuditReadinessPage />} />
        <Route path="/programme" element={<ProgrammePage />} />
        <Route path="/workflows" element={<WorkflowsPage />} />
        <Route path="*" element={<Navigate to="/actions" replace />} />
      </Route>
    </Routes>
  );
}
