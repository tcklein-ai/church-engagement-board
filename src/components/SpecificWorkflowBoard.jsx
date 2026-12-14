import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getCardStatus, formatCardAge } from './SwimlaneBoard'; 
import { SettingsModal } from './SettingsModal';

export function SpecificWorkflowBoard({ workflows, steps, cards, workflowPcoId }) {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  
  const [cardSort, setCardSort] = useState(() => {
    return localStorage.getItem('pco_kanban_cardSort') || 'oldest';
  });
  const [collapsedSteps, setCollapsedSteps] = useState(() => {
    try {
      const saved = localStorage.getItem('pco_kanban_collapsedSteps');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => localStorage.setItem('pco_kanban_cardSort', cardSort), [cardSort]);
  useEffect(() => localStorage.setItem('pco_kanban_collapsedSteps', JSON.stringify(collapsedSteps)), [collapsedSteps]);

  const toggleStepCollapse = (stepId) => {
    setCollapsedSteps(prev => ({
      ...prev,
      [stepId]: !prev[stepId],
    }));
  };

  const workflow = useMemo(() => workflows.find((w) => String(w.pco_id) === String(workflowPcoId)), [workflows, workflowPcoId]);

  const activeSteps = useMemo(() => {
    if (!workflow) return [];
    return steps.filter((s) => s.workflow_id === workflow.id).sort((a, b) => a.position - b.position);
  }, [steps, workflow]);

  const availableAssignees = useMemo(() => {
    if (!workflow) return [];
    const set = new Set();
    for (const card of cards) {
      if (card.workflow_id === workflow.id && card.board_column !== 'completed' && card.assignee_name) {
        set.add(card.assignee_name);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cards, workflow]);

  const hasActiveFilters = Boolean(searchQuery.trim() || assigneeFilter !== 'all' || overdueOnly);

  const { activeCardsByStep, completedCards } = useMemo(() => {
    const activeMap = {};
    const completedList = [];
    if (!workflow) return { activeCardsByStep: activeMap, completedCards: completedList };
    
    const query = searchQuery.trim().toLowerCase();
    const wfCards = cards.filter((c) => c.workflow_id === workflow.id);
    for (const card of wfCards) {
      if (card.board_column === 'completed') {
        completedList.push(card);
      } else {
        if (query) {
          const nameMatch = (card.person_name || '').toLowerCase().includes(query);
          const assigneeMatch = (card.assignee_name || '').toLowerCase().includes(query);
          if (!nameMatch && !assigneeMatch) continue;
        }
        if (assigneeFilter === 'unassigned') {
          if (card.assignee_name) continue;
        } else if (assigneeFilter !== 'all') {
          if (card.assignee_name !== assigneeFilter) continue;
        }
        if (overdueOnly && !getCardStatus(card).isOverdue) continue;

        const key = card.step_id || 'unassigned';
        (activeMap[key] ??= []).push(card);
      }
    }
    
    completedList.sort((a, b) => new Date(b.pco_updated_at || 0) - new Date(a.pco_updated_at || 0));
    
    return { activeCardsByStep: activeMap, completedCards: completedList };
  }, [cards, workflow, searchQuery, assigneeFilter, overdueOnly]);

  if (!workflow) {
    return (
      <div className="p-10 text-xl font-bold text-slate-500 dark:text-slate-400">
        Workflow not found. <Link to="/board/default/admin" className="text-indigo-500 dark:text-indigo-400 underline">Return to Dashboard</Link>
      </div>
    );
  }

  return (
    <div className="w-full h-full min-h-screen flex flex-col overflow-hidden bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-gray-100 transition-colors duration-200">
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />

      {/* Drawer Overlay */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm transition-opacity" onClick={() => setIsDrawerOpen(false)}></div>
          <div className="relative w-[400px] h-full shadow-2xl flex flex-col transform transition-transform duration-300 bg-gray-50 dark:bg-slate-900 border-l border-gray-300 dark:border-slate-700">
            <div className="p-5 border-b flex items-center justify-between bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700">
              <h2 className="text-lg font-bold flex items-center gap-2 text-gray-800 dark:text-slate-200">
                <svg className="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path></svg>
                Completed Archive
              </h2>
              <button onClick={() => setIsDrawerOpen(false)} className="text-gray-400 hover:text-red-500 transition-colors">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4 custom-scrollbar">
              {completedCards.length === 0 ? (
                <div className="text-center text-gray-500 mt-10">No completed cards in the history timeframe.</div>
              ) : (
                completedCards.map(card => <SpecificKanbanCard key={card.id} card={card} steps={steps} workflowPcoId={workflowPcoId} />)
              )}
            </div>
          </div>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-wrap flex-shrink-0 items-center justify-between gap-3 p-4 border-b shadow-sm transition-colors bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700 text-gray-800 dark:text-slate-200">
        <div className="flex items-center gap-4">
          <Link to="/board/default/admin" className="flex items-center gap-2 font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg>
            Master Board
          </Link>
          <div className="h-6 w-px bg-gray-300 dark:bg-slate-700"></div>
          <h1 className="text-lg font-black uppercase tracking-wider flex items-center gap-3">
            <div className="w-3 h-3 rounded-full shadow-sm" style={{ backgroundColor: workflow.color ?? '#6366f1' }}></div>
            {workflow.name}
          </h1>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          {/* Search Input */}
          <div className="relative w-44 sm:w-52">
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

          <div className="flex items-center gap-2 border-l border-r border-gray-300 dark:border-slate-700 px-3">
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

          <button onClick={() => setIsDrawerOpen(true)} className="flex items-center gap-2 px-4 py-1.5 bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-400 dark:hover:bg-emerald-900/70 border border-emerald-200 dark:border-emerald-800 rounded-full text-sm font-bold shadow-sm transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path></svg>
            {completedCards.length} Completed
          </button>
          
          <button onClick={() => setIsSettingsOpen(true)} className="text-gray-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-400 transition-colors border-l border-gray-300 dark:border-slate-700 pl-3" title="Board Settings">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-x-auto overflow-y-hidden">
        <div className="flex h-full min-w-max">
          {activeSteps.map((step) => {
            const stepCards = activeCardsByStep[step.id] ?? [];
            const isCollapsed = !!collapsedSteps[step.id];
            const overdueCount = stepCards.filter(c => getCardStatus(c).isOverdue).length;

            if (isCollapsed) {
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => toggleStepCollapse(step.id)}
                  className="flex flex-col items-center w-[56px] flex-shrink-0 border-r border-gray-200 dark:border-slate-700 bg-gray-100 hover:bg-indigo-50 dark:bg-slate-900 dark:hover:bg-slate-800 transition-colors py-3 gap-3"
                  title={`Expand ${step.name}`}
                >
                  <svg className="w-4 h-4 text-gray-500 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
                  </svg>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${overdueCount > 0 ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300' : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300'}`}>
                    {stepCards.length}
                  </span>
                  <span
                    className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-300 whitespace-nowrap"
                    style={{ writingMode: 'vertical-rl' }}
                  >
                    {step.name}
                  </span>
                </button>
              );
            }

            return (
              <div key={step.id} className="flex flex-col w-[320px] flex-shrink-0 border-r border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/40">
                <div className="px-4 py-3 font-bold text-sm uppercase tracking-wide border-b-2 border-gray-300 dark:border-slate-700 shadow-sm bg-gray-200 dark:bg-slate-900 text-gray-700 dark:text-slate-300 flex items-center justify-between gap-2">
                  <span className="truncate">{step.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-gray-300/80 dark:bg-slate-800 text-gray-700 dark:text-slate-300">
                      {stepCards.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleStepCollapse(step.id)}
                      className="p-1 rounded text-gray-500 hover:text-indigo-600 hover:bg-gray-300/60 dark:text-slate-400 dark:hover:text-indigo-300 dark:hover:bg-slate-800 transition-colors"
                      aria-label={`Collapse ${step.name}`}
                      title="Collapse column"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-4 custom-scrollbar">
                  <SpecificBoardCell cardsList={stepCards} workflowPcoId={workflow.pco_id} steps={steps} cardSort={cardSort} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SpecificBoardCell({ cardsList, workflowPcoId, steps, cardSort }) {
  const sortedCards = useMemo(() => {
    return [...cardsList].sort((a, b) => {
      const aStatus = getCardStatus(a);
      const bStatus = getCardStatus(b);
      
      if (aStatus.isOverdue !== bStatus.isOverdue) return bStatus.isOverdue ? 1 : -1; 
      
      if (cardSort === 'alphabetical') {
        return (a.person_name || '').localeCompare(b.person_name || '');
      } else if (cardSort === 'newest') {
        const aTime = a.pco_created_at ? new Date(a.pco_created_at).getTime() : 0;
        const bTime = b.pco_created_at ? new Date(b.pco_created_at).getTime() : 0;
        return bTime - aTime;
      } else {
        const aTime = a.pco_created_at ? new Date(a.pco_created_at).getTime() : 0;
        const bTime = b.pco_created_at ? new Date(b.pco_created_at).getTime() : 0;
        return aTime - bTime; 
      }
    });
  }, [cardsList, cardSort]);

  if (sortedCards.length === 0) return <div className="h-full w-full flex items-center justify-center p-6 border-2 border-dashed border-gray-300 dark:border-slate-700 rounded-lg text-gray-400 dark:text-slate-500 text-sm font-semibold text-center opacity-50">No active cards</div>;

  return sortedCards.map((card) => <SpecificKanbanCard key={card.id} card={card} steps={steps} workflowPcoId={workflowPcoId} />);
}

function SpecificKanbanCard({ card, steps, workflowPcoId }) {
  const charCode = card.id.charCodeAt(0) + card.id.charCodeAt(card.id.length - 1);
  const tilt = charCode % 3 === 0 ? '-rotate-1' : charCode % 3 === 1 ? 'rotate-2' : 'rotate-1';
  
  const { isOverdue, isSnoozed } = getCardStatus(card);
  const ageLabel = formatCardAge(card.pco_created_at);

  let colorClasses = "bg-[#fefce8] text-gray-800 border-[#fde047]/60 dark:bg-yellow-900/20 dark:text-yellow-100 dark:border-yellow-700/50"; 
  if (card.board_column === 'completed') colorClasses = "bg-emerald-50 text-emerald-950 border-emerald-300/80 dark:bg-emerald-900/30 dark:text-emerald-100 dark:border-emerald-800/50"; 
  else if (isOverdue) colorClasses = "bg-rose-50 text-rose-950 border-rose-300/80 dark:bg-rose-900/30 dark:text-rose-100 dark:border-rose-800/50"; 
  else if (isSnoozed) colorClasses = "bg-slate-100 text-slate-600 border-slate-300/80 opacity-80 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"; 

  const baseClasses = `relative rounded-sm px-4 py-3 shadow-md ${tilt} transition-all duration-200 border-t border-l border-white/60 dark:border-white/10 border-b border-r block focus:outline-none outline-none`;
  const hoverClasses = "hover:scale-105 hover:shadow-xl hover:z-10 cursor-pointer";
  const flaggedClasses = card.flagged ? "ring-2 ring-red-500 ring-offset-2 ring-offset-transparent" : "";
  const pcoUrl = `https://people.planningcenteronline.com/workflows/${workflowPcoId}/cards/${card.pco_id}`;

  return (
    <a href={pcoUrl} target="_blank" rel="noopener noreferrer" className={`${baseClasses} ${colorClasses} ${hoverClasses} ${flaggedClasses}`}>
      <div className="flex items-start justify-between gap-2">
        <div className={`font-bold text-[15px] leading-tight pt-1 ${isOverdue && card.board_column !== 'completed' ? 'text-rose-950 dark:text-rose-100' : isSnoozed && card.board_column !== 'completed' ? 'text-slate-700 dark:text-slate-300' : 'text-gray-900 dark:text-gray-100'}`}>
          {card.person_name}
        </div>
        {card.person_avatar_url && (
          <img src={card.person_avatar_url} alt={card.person_name} className={`w-9 h-9 rounded-full border shadow-sm shrink-0 object-cover ${isOverdue && card.board_column !== 'completed' ? 'border-rose-200 dark:border-rose-700' : isSnoozed && card.board_column !== 'completed' ? 'border-slate-300 dark:border-slate-600 grayscale opacity-70' : 'border-gray-300 dark:border-slate-600'}`} />
        )}
      </div>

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
    </a>
  );
}