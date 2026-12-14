//frontend
import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';

function getLocalDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function Attendance() {
  const { user } = useOutletContext();
  const [attendees, setAttendees] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [toast, setToast] = useState(null);
  const [activeTab, setActiveTab] = useState('active'); // 'active' or 'completed'
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingCells, setPendingCells] = useState({});

  // Fetch live Connect Track attendees
  const fetchAttendees = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`${import.meta.env.VITE_BACKEND_URL}/api/attendance`, { credentials: 'include' });
      if (res.status === 401) {
        window.location.href = `${import.meta.env.VITE_BACKEND_URL}/auth/login`;
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(data.error || 'Failed to load Connect Track attendance.');
        setAttendees([]);
      } else {
        setAttendees(data.attendees || []);
      }
    } catch (err) {
      console.error('Failed to fetch attendance:', err);
      setLoadError('Network error while loading Connect Track data.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAttendees();
  }, [fetchAttendees]);

  const showToast = (message, type, duration = 4000) => {
    if (window.toastTimeout) clearTimeout(window.toastTimeout);
    setToast({ message, type });
    if (type !== 'loading') {
      window.toastTimeout = setTimeout(() => setToast(null), duration);
    }
  };

  const handleCheck = async (personId, classNumber, isChecked) => {
    const cellKey = `${personId}:${classNumber}`;
    if (pendingCells[cellKey]) return;

    const previousAttendees = [...attendees];
    const today = getLocalDateString();

    setPendingCells(prev => ({ ...prev, [cellKey]: true }));

    // Optimistic UI update: convert to local date string if checked, or null if unchecked
    setAttendees(prev => prev.map(p => {
      if (p.id === personId) {
        return { ...p, [`connect${classNumber}`]: isChecked ? today : null };
      }
      return p;
    }));

    showToast('Syncing with Planning Center...', 'loading');

    try {
      const res = await fetch(`${import.meta.env.VITE_BACKEND_URL}/api/attendance/mark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ personId, classNumber, isChecked, date: today })
      });

      if (res.status === 401) {
        setAttendees(previousAttendees);
        showToast('Session expired. Redirecting to login...', 'warning');
        setTimeout(() => {
          window.location.href = `${import.meta.env.VITE_BACKEND_URL}/auth/login`;
        }, 800);
        return;
      }
      
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        if (data.cardStatus?.attempted && !data.cardStatus?.success) {
          showToast('Class saved, but failed to auto-complete workflow card.', 'warning', 6000);
        } else if (data.cardStatus?.attempted && data.cardStatus?.success) {
          showToast('Class saved & workflow card completed!', 'success');
          // Move them to the completed tab visually
          setAttendees(prev => prev.map(p => p.id === personId ? { ...p, stage: 'completed' } : p));
        } else {
          showToast('Attendance saved.', 'success', 2500);
        }
      } else {
        setAttendees(previousAttendees);
        showToast(data.error || 'Failed to save attendance.', 'error');
      }
    } catch (err) {
      console.error('Failed to save checkmark:', err);
      setAttendees(previousAttendees);
      showToast('Network error. Please try again.', 'error');
    } finally {
      setPendingCells(prev => {
        const next = { ...prev };
        delete next[cellKey];
        return next;
      });
    }
  };

  // Date formatter for both views
  const formatDate = (dateString) => {
    if (!dateString) return <span className="text-slate-400 dark:text-slate-500">-</span>;
    
    let date;
    
    // Check if it is a standard ISO date with dashes (e.g., 2026-10-04)
    if (dateString.includes('-')) {
      // Fix timezone shifting by manually parsing the parts
      const [year, month, day] = dateString.split('-');
      date = new Date(year, month - 1, day);
    } else {
      // Fallback for PCO UI entered dates (e.g., 09/27/2026)
      date = new Date(dateString);
    }

    // Safety check just in case PCO passes total gibberish
    if (isNaN(date.getTime())) {
      return <span className="text-rose-500 dark:text-rose-400 font-normal">Invalid Format</span>;
    }

    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  // Filter lists based on workflow stage and search query
  const activeAttendees = attendees.filter(a => a.stage !== 'completed' && a.stage !== 'removed');
  const completedAttendees = attendees.filter(a => a.stage === 'completed');

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const baseAttendees = activeTab === 'active' ? activeAttendees : completedAttendees;
  const displayedAttendees = normalizedQuery
    ? baseAttendees.filter(person => (person.name || '').toLowerCase().includes(normalizedQuery))
    : baseAttendees;

  if (isLoading) {
    return <div className="flex h-full items-center justify-center font-bold text-slate-500 dark:text-slate-400">Loading Connect Track data...</div>;
  }

  return (
    <div className="p-4 sm:p-8 h-full overflow-y-auto bg-slate-50 dark:bg-slate-900 transition-colors duration-200 relative">
      
      {/* Header & Tabs */}
      <div className="max-w-6xl mx-auto mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Connect Track Attendance</h1>
        
        <div className="flex flex-wrap items-center gap-3">
          {/* Quick Name Search */}
          <div className="relative flex-1 sm:flex-none sm:w-64">
            <svg className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search attendee..."
              className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Clear search"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            )}
          </div>

          <div className="flex bg-slate-200 dark:bg-slate-800 p-1 rounded-lg shadow-inner w-fit">
            <button 
              onClick={() => setActiveTab('active')}
              className={`px-4 py-2 rounded-md text-sm font-semibold transition-all duration-200 ${
                activeTab === 'active' 
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm' 
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              In Progress ({activeAttendees.length})
            </button>
            <button 
              onClick={() => setActiveTab('completed')}
              className={`px-4 py-2 rounded-md text-sm font-semibold transition-all duration-200 ${
                activeTab === 'completed' 
                  ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm' 
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Completed ({completedAttendees.length})
            </button>
          </div>
        </div>
      </div>

      {loadError && (
        <div className="max-w-6xl mx-auto mb-6 p-4 rounded-xl bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-4 text-rose-800 dark:text-rose-200">
          <span className="text-sm font-semibold">{loadError}</span>
          <button
            type="button"
            onClick={fetchAttendees}
            className="px-3 py-1.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-md shadow-sm transition-colors shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      <div className="max-w-6xl mx-auto bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden transition-colors duration-200">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700 text-sm uppercase tracking-wider text-slate-600 dark:text-slate-400 font-bold transition-colors duration-200">
                <th className="p-4 min-w-[200px] sticky left-0 z-20 bg-slate-100 dark:bg-slate-900 shadow-[2px_0_6px_-3px_rgba(0,0,0,0.12)]">Name</th>
                {[1, 2, 3, 4, 5, 6, 7, 8].map(num => (
                  <th key={`header-${num}`} className="p-4 text-center whitespace-nowrap">Connect {num}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
              
              {displayedAttendees.length === 0 ? (
                <tr>
                  <td colSpan="9" className="p-8 text-center text-slate-500 dark:text-slate-400 font-medium">
                    {normalizedQuery
                      ? `No attendees matching "${searchQuery}".`
                      : activeTab === 'active'
                        ? 'No attendees currently in progress.'
                        : 'No completed attendees found.'}
                  </td>
                </tr>
              ) : (
                displayedAttendees.map(person => (
                  <tr key={person.id} className="group hover:bg-indigo-50/50 dark:hover:bg-slate-700/30 transition-colors duration-150">
                    <td className="p-4 font-semibold text-slate-800 dark:text-slate-200 min-w-[200px] sticky left-0 z-10 bg-white dark:bg-slate-800 group-hover:bg-indigo-50 dark:group-hover:bg-slate-700 shadow-[2px_0_6px_-3px_rgba(0,0,0,0.12)] transition-colors duration-150">
                      <div className="flex items-center gap-3">
                        {person.avatar ? (
                          <img src={person.avatar} alt={person.name} className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-600 shrink-0" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 shrink-0 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                            {person.name.charAt(0)}
                          </div>
                        )}
                        <span className="truncate">{person.name}</span>
                      </div>
                    </td>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map(num => {
                      const isCellPending = !!pendingCells[`${person.id}:${num}`];
                      return (
                        <td key={`check-${num}`} className="p-4 text-center text-sm text-slate-600 dark:text-slate-300">
                          {activeTab === 'active' ? (
                            <div className="flex flex-col items-center justify-center gap-1.5 h-[48px]">
                              <input 
                                type="checkbox" 
                                checked={!!person[`connect${num}`]}
                                disabled={isCellPending}
                                onChange={(e) => handleCheck(person.id, num, e.target.checked)}
                                className="w-6 h-6 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-indigo-600 focus:ring-indigo-500 dark:focus:ring-indigo-500 dark:ring-offset-slate-800 cursor-pointer disabled:opacity-50 disabled:cursor-wait shadow-sm transition-all"
                              />
                              {person[`connect${num}`] && (
                                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap leading-none">
                                  {formatDate(person[`connect${num}`])}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="whitespace-nowrap font-medium text-xs">
                              {formatDate(person[`connect${num}`])}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}

            </tbody>
          </table>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className={`fixed bottom-0 left-0 w-full md:bottom-6 md:left-auto md:right-6 md:w-auto md:min-w-[300px] md:rounded-lg shadow-[0_-4px_10px_rgba(0,0,0,0.1)] md:shadow-xl p-4 z-50 flex items-center gap-3 transition-colors duration-300 ${
          toast.type === 'loading' ? 'bg-indigo-600 text-white' :
          toast.type === 'success' ? 'bg-emerald-600 text-white' :
          toast.type === 'warning' ? 'bg-amber-500 text-white' :
          'bg-rose-600 text-white'
        }`}>
          {toast.type === 'loading' && (
            <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
          )}
          {toast.type === 'success' && (
            <svg className="h-5 w-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path></svg>
          )}
          {toast.type === 'warning' && (
            <svg className="h-5 w-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>
          )}
          {toast.type === 'error' && (
            <svg className="h-5 w-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
          )}
          <span className="font-bold text-sm tracking-wide">{toast.message}</span>
        </div>
      )}
    </div>
  );
}