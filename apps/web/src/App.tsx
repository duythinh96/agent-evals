import { NavLink, Navigate, Route, Routes } from 'react-router'
import { SettingsPage } from './pages/Settings.tsx'
import { SkillsPage } from './pages/Skills.tsx'
import { TestSuitesPage } from './pages/TestSuites.tsx'
import { TestPage } from './pages/Test.tsx'
import { ReportsPage } from './pages/Reports.tsx'

const NAV = [
  { to: '/settings', label: 'Settings' },
  { to: '/skills', label: 'Skills' },
  { to: '/suites', label: 'Test suites' },
  { to: '/test', label: 'Test' },
  { to: '/reports', label: 'Reports' },
]

export function App() {
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">Agent Evals<span>Pi skill testing</span></div>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'active' : '')}>
              {n.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="content">
        <Routes>
          <Route path="/" element={<Navigate to="/skills" replace />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/skills/*" element={<SkillsPage />} />
          <Route path="/suites" element={<TestSuitesPage />} />
          <Route path="/test" element={<TestPage />} />
          <Route path="/reports/*" element={<ReportsPage />} />
        </Routes>
      </main>
    </div>
  )
}
