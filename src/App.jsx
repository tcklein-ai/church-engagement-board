import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useParams } from 'react-router-dom';
import { GlobalLayout } from './components/GlobalLayout';
import { SwimlaneBoard } from './components/SwimlaneBoard';
import { SpecificWorkflowBoard } from './components/SpecificWorkflowBoard';
import { useRealtimeBoard } from './hooks/useRealtimeBoard';
import { Attendance } from './pages/Attendance';

// Feature flag: TV mode is shelved for now (flip to true to re-enable /board/:id/tv)
const TV_MODE_ENABLED = false;

function TvLayout() {
  useEffect(() => {
    if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex flex-col transition-colors duration-200">
      <main className="flex-1 overflow-hidden relative">
        <Outlet />
      </main>
    </div>
  );
}

function MasterBoardView({ interactive }) {
  const { workflows, steps, cards, loading, error } = useRealtimeBoard();

  if (loading) return <div className="p-10 text-xl font-bold text-slate-500">Loading board data...</div>;
  if (error) return <div className="p-10 text-xl font-bold text-red-500">Error loading data: {error.message}</div>;

  return (
    <SwimlaneBoard 
      workflows={workflows} 
      steps={steps} 
      cards={cards} 
      interactive={interactive} 
    />
  );
}

function SpecificWorkflowView() {
  const { workflows, steps, cards, loading, error } = useRealtimeBoard();
  const { workflowPcoId } = useParams();

  if (loading) return <div className="p-10 text-xl font-bold text-slate-500">Loading workflow data...</div>;
  if (error) return <div className="p-10 text-xl font-bold text-red-500">Error loading data: {error.message}</div>;

  return (
    <SpecificWorkflowBoard 
      workflows={workflows} 
      steps={steps} 
      cards={cards} 
      workflowPcoId={workflowPcoId} 
    />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {TV_MODE_ENABLED && (
          <Route element={<TvLayout />}>
            <Route path="/board/:id/tv" element={<MasterBoardView interactive={false} />} />
          </Route>
        )}
        <Route element={<GlobalLayout />}>
          {!TV_MODE_ENABLED && (
            <Route path="/board/:id/tv" element={<Navigate to="/board/default/admin" replace />} />
          )}
          <Route path="/board/:id/admin" element={<MasterBoardView interactive={true} />} />
          <Route path="/board/:id/workflow/:workflowPcoId" element={<SpecificWorkflowView />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="*" element={<Navigate to="/board/default/admin" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}