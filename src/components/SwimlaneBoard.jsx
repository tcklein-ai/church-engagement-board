import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { SettingsModal } from './SettingsModal';

const COLUMNS = [
  { key: 'new', label: 'New / Triggered' },
  { key: 'action_required', label: 'Action Required' },
  { key: 'waiting', label: 'Waiting / Snoozed' },
];

export function getCardStatus(card) {
  const now = new Date();
  
  if (card.is_overdue || card.flagged) return { isOverdue: true, isSnoozed: false };

  if (card.snoozed_until) {
    if (new Date(card.snoozed_until) < now) return { isOverdue: true, isSnoozed: false };
    return { isOverdue: false, isSnoozed: true }; 
  }

  return { isOverdue: false, isSnoozed: false };
}

export function formatCardAge(isoDate) {
  if (!isoDate) return null;
  const created = new Date(isoDate);
  if (isNaN(created.getTime())) return null;
  const diffDays = Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Today';
  if (diffDays < 30) return `${diffDays}d`;
  const months = Math.floor(diffDays / 30);
  return `${months}mo`;
}

export function SwimlaneBoard({ workflows, steps, cards, interactive = false }) {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isGlobalDrawerOpen, setIsGlobalDrawerOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);

  const [hideEmpty, setHideEmpty] = useState(() => {
    try {
      const saved = localStorage.getItem('pco_kanban_hideEmpty');
      return saved !== null ? JSON.parse(saved) : !interactive;
    } catch {
      return !interactive;
    }
  }); 

  // New state for explicitly sorting cards
  const [cardSort, setCardSort] = useState(() => {
    return localStorage.getItem('pco_kanban_cardSort') || 'oldest';
  });

  // Track collapsed/folded workflow swimlanes
  const [collapsedWorkflows, setCollapsedWorkflows] = useState(() => {
    if (!interactive) return {};
    try {
      const saved = localStorage.getItem('pco_kanban_collapsedWorkflows');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  
  useEffect(() => localStorage.setItem('pco_kanban_hideEmpty', JSON.stringify(hideEmpty)), [hideEmpty]);
  useEffect(() => localStorage.setItem('pco_kanban_cardSort', cardSort), [cardSort]);
  useEffect(() => {
    if (interactive) {
      localStorage.setItem('pco_kanban_collapsedWorkflows', JSON.stringify(collapsedWorkflows));
    }
  }, [collapsedWorkflows, interactive]);

  const toggleWorkflowCollapse = (workflowId) => {
    setCollapsedWorkflows(prev => ({
      ...prev,
      [workflowId]: !prev[workflowId],
    }));
  };

  const availableAssignees = useMemo(() => {
    const set = new Set();
    for (const card of cards) {
      if (card.board_column !== 'completed' && card.assignee_name) {
        set.add(card.assignee_name);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cards]);

  const hasActiveFilters = Boolean(searchQuery.trim() || assigneeFilter !== 'all' || overdueOnly);

  const filteredCards = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return cards.filter(card => {
      if (card.board_column === 'completed') return true;
      if (query) {
        const nameMatch = (card.person_name || '').toLowerCase().includes(query);
        const assigneeMatch = (card.assignee_name || '').toLowerCase().includes(query);
        if (!nameMatch && !assigneeMatch) return false;
      }
      if (assigneeFilter === 'unassigned') {
        if (card.assignee_name) return false;
      } else if (assigneeFilter !== 'all') {
        if (card.assignee_name !== assigneeFilter) return false;
      }
      if (overdueOnly && !getCardStatus(card).isOverdue) {
        return false;
      }
      return true;
    });
  }, [cards, searchQuery, assigneeFilter, overdueOnly]);

  const cardsByWorkflowAndColumn = useMemo(() => {
    const map = {};
    for (const card of filteredCards) {
      const key = `${card.workflow_id}:${card.board_column}`;
      (map[key] ??= []).push(card);
    }
    return map;
  }, [filteredCards]);

  const globalCompletedCards = useMemo(() => {
    return cards
      .filter(c => c.board_column === 'completed')
      .sort((a, b) => new Date(b.pco_updated_at || 0) - new Date(a.pco_updated_at || 0));
  }, [cards]);

  const sortedWorkflows = useMemo(() => {
    let wfs = workflows;
    // We removed the confusing column sorting logic here so workflows stay strictly in PCO order
    if (hideEmpty || hasActiveFilters) {
      wfs = wfs.filter(wf => filteredCards.some(c => c.workflow_id === wf.id && c.board_column !== 'completed'));
    }
    return wfs;
  }, [workflows, filteredCards, hideEmpty, hasActiveFilters]);

  const allCollapsed = sortedWorkflows.length > 0 && sortedWorkflows.every(wf => collapsedWorkflows[wf.id]);

  const toggleCollapseAll = () => {
    if (allCollapsed) {
      setCollapsedWorkflows({});
    } else {
      const next = {};
      for (const wf of sortedWorkflows) {
        next[wf.id] = true;
      }
      setCollapsedWorkflows(next);
    }
  };

  const handleForceSync = async () => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      const res = await fetch(`${import.meta.env.VITE_BACKEND_URL}/api/sync`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setSyncError(data.error || 'Sync failed. Please try again.');
      } else {
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
      }
    } catch (err) {
      console.error(err);
      setSyncError('Network error while syncing.');
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="w-full h-full min-h-screen overflow-y-auto bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-gray-100 transition-colors duration-200">
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />

      {/* Global Completed Drawer */}
      {isGlobalDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm transition-opacity" onClick={() => setIsGlobalDrawerOpen(false)}></div>
          <div className="relative w-[400px] h-full shadow-2xl flex flex-col transform transition-transform duration-300 bg-gray-50 dark:bg-slate-900 border-l border-gray-300 dark:border-slate-700">
            <div className="p-5 border-b flex items-center justify-between bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700">
              <h2 className="text-lg font-bold flex items-center gap-2 text-gray-800 dark:text-slate-200">
                <svg className="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path></svg>
                Global Archive
              </h2>
              <button onClick={() => setIsGlobalDrawerOpen(false)} className="text-gray-400 hover:text-red-500 transition-colors">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-5 custom-scrollbar">
              {globalCompletedCards.length === 0 ? (
                <div className="text-center text-gray-500 mt-10">No completed cards in the history timeframe.</div>
              ) : (
                globalCompletedCards.map(card => {
                  const wf = workflows.find(w => w.id === card.workflow_id);
                  return (
                    <div key={card.id} className="relative">
                      <div className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-widest mb-1.5 flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: wf?.color ?? '#6366f1' }}></div>
                        {wf?.name}
                      </div>
                      <KanbanCard card={card} steps={steps} interactive={interactive} workflowPcoId={wf?.pco_id} />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {interactive && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b shadow-sm transition-colors bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700 text-gray-800 dark:text-slate-200">
          <div className="flex flex-wrap items-center gap-4">
            {/* Search Input */}
            <div className="relative w-48 sm:w-56">
              <svg className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search person..."
                className="w-full pl-8 pr-7 py-1.5 text-sm rounded-md border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-gray-800 dark:text-slate-200 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-slate-200"
                  aria-label="Clear search"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              )}
            </div>

            {/* Assignee Filter */}
            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="text-sm border border-gray-300 rounded-md focus:ring-indigo-500 py-1.5 pl-2.5 pr-7 bg-white dark:bg-slate-800 dark:border-slate-600 dark:text-slate-200"
              aria-label="Filter by assignee"
            >
              <option value="all">All Assignees</option>
              <option value="unassigned">Unassigned</option>
              {availableAssignees.map(name => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>

            {/* Overdue Only Toggle */}
            <button
              type="button"
              onClick={() => setOverdueOnly(prev => !prev)}
              className={`px-3 py-1.5 text-xs font-bold rounded-md border transition-colors ${
                overdueOnly
                  ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700 border-gray-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-600'
              }`}
            >
              Overdue Only
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => { setSearchQuery(''); setAssigneeFilter('all'); setOverdueOnly(false); }}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 underline"
              >
                Clear
              </button>
            )}

            <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold select-none hover:text-indigo-500 transition-colors border-l border-gray-300 dark:border-slate-700 pl-4">
              <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} className="rounded w-4 h-4 text-indigo-600 focus:ring-indigo-500 bg-transparent border-gray-400" />
              Hide Empty
            </label>

            <div className="flex items-center gap-2 border-l border-gray-300 dark:border-slate-700 pl-4">
              <span className="text-sm font-semibold text-gray-500 dark:text-slate-400">Sort:</span>
              <select 
                value={cardSort} 
                onChange={(e) => setCardSort(e.target.value)} 
                className="text-sm border border-gray-300 rounded-md focus:ring-indigo-500 py-1.5 pl-2 pr-7 bg-white dark:bg-slate-800 dark:border-slate-600 dark:text-slate-200"
              >
                <option value="oldest">Oldest First</option>
                <option value="newest">Newest First</option>
                <option value="alphabetical">A-Z Name</option>
              </select>
            </div>

            {sortedWorkflows.length > 0 && (
              <button
                onClick={toggleCollapseAll}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md border border-gray-300 dark:border-slate-600 bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 transition-colors"
                title={allCollapsed ? 'Expand all workflow rows' : 'Collapse all workflow rows'}
              >
                <svg className={`w-4 h-4 transition-transform duration-200 ${allCollapsed ? '-rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                </svg>
                {allCollapsed ? 'Expand All' : 'Collapse All'}
              </button>
            )}
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            {syncError && (
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">{syncError}</span>
            )}
            {!syncError && lastSyncedAt && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" /></svg>
                Synced {lastSyncedAt}
              </span>
            )}
            <button onClick={() => setIsGlobalDrawerOpen(true)} className="flex items-center gap-2 px-4 py-1.5 bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-400 dark:hover:bg-emerald-900/70 border border-emerald-200 dark:border-emerald-800 rounded-full text-sm font-bold shadow-sm transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path></svg>
              {globalCompletedCards.length} Completed
            </button>

            <button onClick={() => setIsSettingsOpen(true)} className="text-gray-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-400 transition-colors border-l border-gray-300 dark:border-slate-700 pl-3" title="Board Settings">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
            </button>

            <button
              onClick={handleForceSync}
              disabled={isSyncing}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold rounded shadow transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              {isSyncing ? 'Syncing...' : 'Force PCO Sync'}
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto custom-scrollbar">
        <div className="min-w-[900px]">
          <div className="grid sticky top-0 z-20 shadow-sm" style={{ gridTemplateColumns: `250px repeat(${COLUMNS.length}, 1fr)` }}>
            <div className="px-4 py-3 font-bold text-sm uppercase tracking-wide border-b-2 border-r flex items-center sticky left-0 z-30 shadow-[4px_0_10px_-5px_rgba(0,0,0,0.1)] bg-gray-200 dark:bg-slate-900 border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-300">
              Workflows
            </div>
            {COLUMNS.map((col) => (
              <div
                key={col.key}
                className="px-4 py-3 font-bold text-sm uppercase tracking-wide border-b-2 border-gray-300 dark:border-slate-700 bg-gray-200 dark:bg-slate-900 text-gray-700 dark:text-slate-300"
              >
                {col.label}
              </div>
            ))}
          </div>

          <div className="pb-20">
            {sortedWorkflows.length === 0 ? (
              <div className="p-12 text-center text-gray-500 dark:text-slate-400 font-semibold">
                {hasActiveFilters ? 'No cards match your current filters.' : 'No active workflows to display.'}
              </div>
            ) : sortedWorkflows.map((workflow, index) => {
              const isEven = index % 2 === 0;
              const rowBg = isEven ? 'bg-white dark:bg-slate-800/40' : 'bg-gray-100/50 dark:bg-slate-900/40';
              const completedForThisWf = cardsByWorkflowAndColumn[`${workflow.id}:completed`] || [];
              const isCollapsed = interactive && !!collapsedWorkflows[workflow.id];
              
              return (
                <div key={workflow.id} className="grid items-stretch border-b border-gray-200 dark:border-slate-700" style={{ gridTemplateColumns: `250px repeat(${COLUMNS.length}, 1fr)` }}>
                  <div className={`px-4 ${isCollapsed ? 'py-2.5' : 'py-4'} flex flex-col justify-center border-r border-gray-200 dark:border-slate-700 sticky left-0 z-10 transition-colors shadow-[4px_0_10px_-5px_rgba(0,0,0,0.05)] bg-gray-100 dark:bg-slate-950 hover:bg-indigo-50 dark:hover:bg-indigo-950`} style={{ borderLeft: `6px solid ${workflow.color ?? '#6366f1'}` }}>
                    <div className="flex items-start gap-2">
                      {interactive && (
                        <button
                          onClick={() => toggleWorkflowCollapse(workflow.id)}
                          className="mt-0.5 p-1 -ml-1 rounded text-gray-500 hover:text-indigo-600 hover:bg-indigo-100/70 dark:text-slate-400 dark:hover:text-indigo-300 dark:hover:bg-slate-800 transition-colors shrink-0"
                          aria-label={isCollapsed ? `Expand ${workflow.name}` : `Collapse ${workflow.name}`}
                          title={isCollapsed ? 'Expand workflow row' : 'Collapse workflow row'}
                        >
                          <svg className={`w-4 h-4 transition-transform duration-200 ${isCollapsed ? '-rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                          </svg>
                        </button>
                      )}
                      <div className="min-w-0 flex-1">
                        {interactive ? (
                          <Link to={`/board/default/workflow/${workflow.pco_id}`} className="font-semibold hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline cursor-pointer block w-full leading-snug">
                            {workflow.name}
                          </Link>
                        ) : (
                          <span className="font-semibold leading-snug">{workflow.name}</span>
                        )}
                        
                        {!isCollapsed && completedForThisWf.length > 0 && (
                          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-500">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path></svg>
                            {completedForThisWf.length} Completed
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  {COLUMNS.map((col) => {
                    const cellCards = cardsByWorkflowAndColumn[`${workflow.id}:${col.key}`] ?? [];
                    if (isCollapsed) {
                      const overdueCount = cellCards.filter(c => getCardStatus(c).isOverdue).length;
                      return (
                        <button
                          key={col.key}
                          type="button"
                          onClick={() => toggleWorkflowCollapse(workflow.id)}
                          className={`px-3 py-2.5 border-r border-gray-200 dark:border-slate-700 flex items-center gap-2 text-left hover:bg-indigo-50/60 dark:hover:bg-slate-800/70 transition-colors ${rowBg}`}
                          title={`Expand ${workflow.name}`}
                        >
                          {cellCards.length === 0 ? (
                            <span className="text-xs text-gray-400 dark:text-slate-600">—</span>
                          ) : (
                            <>
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300">
                                {cellCards.length} {cellCards.length === 1 ? 'card' : 'cards'}
                              </span>
                              {overdueCount > 0 && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300">
                                  {overdueCount} overdue
                                </span>
                              )}
                            </>
                          )}
                        </button>
                      );
                    }

                    return (
                      <SwimlaneCell key={col.key} cardsList={cellCards} interactive={interactive} rowBg={rowBg} steps={steps} workflowPcoId={workflow.pco_id} cardSort={cardSort} />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function SwimlaneCell({ cardsList, interactive, rowBg, steps, workflowPcoId, cardSort }) {
  const sortedCards = useMemo(() => {
    return [...cardsList].sort((a, b) => {
      const aStatus = getCardStatus(a);
      const bStatus = getCardStatus(b);
      
      // Always bubble overdue cards to the top
      if (aStatus.isOverdue !== bStatus.isOverdue) return bStatus.isOverdue ? 1 : -1; 
      
      // Apply user's chosen sort order
      if (cardSort === 'alphabetical') {
        return (a.person_name || '').localeCompare(b.person_name || '');
      } else if (cardSort === 'newest') {
        const aTime = a.pco_created_at ? new Date(a.pco_created_at).getTime() : 0;
        const bTime = b.pco_created_at ? new Date(b.pco_created_at).getTime() : 0;
        return bTime - aTime;
      } else {
        // Default to oldest
        const aTime = a.pco_created_at ? new Date(a.pco_created_at).getTime() : 0;
        const bTime = b.pco_created_at ? new Date(b.pco_created_at).getTime() : 0;
        return aTime - bTime; 
      }
    });
  }, [cardsList, cardSort]);

  return (
    <div className={`px-3 py-4 border-r border-gray-200 dark:border-slate-700 flex flex-col gap-4 ${rowBg}`}>
      {sortedCards.map((card) => (
        <KanbanCard key={card.id} card={card} steps={steps} interactive={interactive} workflowPcoId={workflowPcoId} />
      ))}
    </div>
  );
}

function KanbanCard({ card, steps, interactive, workflowPcoId }) {
  const stepName = steps.find((s) => s.id === card.step_id)?.name;
  const charCode = card.id.charCodeAt(0) + card.id.charCodeAt(card.id.length - 1);
  const tilt = charCode % 3 === 0 ? '-rotate-1' : charCode % 3 === 1 ? 'rotate-2' : 'rotate-1';
  
  const { isOverdue, isSnoozed } = getCardStatus(card);
  const ageLabel = formatCardAge(card.pco_created_at);

  let colorClasses = "bg-[#fefce8] text-gray-800 border-[#fde047]/60 dark:bg-yellow-900/20 dark:text-yellow-100 dark:border-yellow-700/50"; 
  if (card.board_column === 'completed') colorClasses = "bg-emerald-50 text-emerald-950 border-emerald-300/80 dark:bg-emerald-900/30 dark:text-emerald-100 dark:border-emerald-800/50"; 
  else if (isOverdue) colorClasses = "bg-rose-50 text-rose-950 border-rose-300/80 dark:bg-rose-900/30 dark:text-rose-100 dark:border-rose-800/50"; 
  else if (isSnoozed) colorClasses = "bg-slate-100 text-slate-600 border-slate-300/80 opacity-80 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"; 

  const baseClasses = `relative rounded-sm px-4 py-3 shadow-md ${tilt} transition-all duration-200 border-t border-l border-white/60 dark:border-white/10 border-b border-r`;
  const hoverClasses = interactive ? "hover:scale-105 hover:shadow-xl hover:z-10 cursor-pointer" : "";
  const flaggedClasses = card.flagged ? "ring-2 ring-red-500 ring-offset-2 ring-offset-transparent" : "";
  const pcoUrl = `https://people.planningcenteronline.com/workflows/${workflowPcoId}/cards/${card.pco_id}`;

  const CardContent = (
    <div className={`${baseClasses} ${colorClasses} ${hoverClasses} ${flaggedClasses}`}>
      <div className="flex items-start justify-between gap-2">
        <div className={`font-bold text-[15px] leading-tight pt-1 ${isOverdue && card.board_column !== 'completed' ? 'text-rose-950 dark:text-rose-100' : isSnoozed && card.board_column !== 'completed' ? 'text-slate-700 dark:text-slate-300' : 'text-gray-900 dark:text-gray-100'}`}>
          {card.person_name}
        </div>
        {card.person_avatar_url && (
          <img src={card.person_avatar_url} alt={card.person_name} className={`w-9 h-9 rounded-full border shadow-sm shrink-0 object-cover ${isOverdue && card.board_column !== 'completed' ? 'border-rose-200 dark:border-rose-700' : isSnoozed && card.board_column !== 'completed' ? 'border-slate-300 dark:border-slate-600 grayscale opacity-70' : 'border-gray-300 dark:border-slate-600'}`} />
        )}
      </div>
      
      {stepName && (
        <div className={`text-[11px] font-bold mt-1 uppercase tracking-wider ${isOverdue && card.board_column !== 'completed' ? 'text-rose-700/80 dark:text-rose-400' : isSnoozed && card.board_column !== 'completed' ? 'text-slate-500 dark:text-slate-400' : card.board_column === 'completed' ? 'text-emerald-700/80 dark:text-emerald-400' : 'text-indigo-700/80 dark:text-indigo-400'}`}>
          {stepName}
        </div>
      )}

      <div className="mt-3 flex items-end justify-between gap-2">
        <div className={`flex-1 flex items-center gap-1.5 text-xs font-semibold ${isOverdue && card.board_column !== 'completed' ? 'text-rose-800/70 dark:text-rose-300' : isSnoozed && card.board_column !== 'completed' ? 'text-slate-500 dark:text-slate-400' : 'text-gray-600 dark:text-gray-400'}`}>
          {card.assignee_name && (
            <>
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>
              <span className="truncate">{card.assignee_name}</span>
            </>
          )}
        </div>
        
        <div className="flex items-center gap-1.5 shrink-0">
          {ageLabel && card.board_column !== 'completed' && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-gray-600 dark:text-slate-300" title={`Created ${new Date(card.pco_created_at).toLocaleDateString()}`}>
              {ageLabel}
            </span>
          )}
          {((isOverdue || isSnoozed) && card.board_column !== 'completed') && (
            <div className={`text-[10px] font-black tracking-widest uppercase px-2 py-1 rounded shadow-sm ${
              isOverdue ? 'text-rose-100 bg-rose-600 dark:bg-rose-700' : 'text-slate-500 bg-slate-200/80 dark:text-slate-300 dark:bg-slate-700/80'
            }`}>
              {isOverdue ? 'OVERDUE' : 'SNOOZED'}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (interactive) return <a href={pcoUrl} target="_blank" rel="noopener noreferrer" className="block focus:outline-none outline-none">{CardContent}</a>;
  return CardContent;
}