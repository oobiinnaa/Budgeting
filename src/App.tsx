/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useMemo, useCallback, memo, type ReactNode } from 'react';
import Papa from 'papaparse';
import { 
  Wallet, 
  Receipt, 
  TrendingDown, 
  TrendingUp, 
  RefreshCcw, 
  Lightbulb, 
  LayoutDashboard,
  PieChart as PieChartIcon,
  Coins,
  Activity,
  History,
  Boxes,
  Settings,
  AlertCircle,
  Banknote,
  Sun,
  Moon,
  Filter,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Menu,
  Check,
  Search,
  X
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  PieChart,
  Pie,
  LineChart,
  Line,
  AreaChart,
  Area
} from 'recharts';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { motion, AnimatePresence } from 'motion/react';
import { BudgetItem, BudgetSummary } from './lib/types';
import { cn, formatCurrency, formatPercent, formatDate } from './lib/utils';
import { getBudgetAnalysis } from './services/geminiService';

const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSVo0JzSyILFKR0_l-4AWJ9lDOJJQunhtGpKpHqWa-GpcB2Ypqa6BOQMqHxyEF3jjX_lBRVbhCmUr50/pub?gid=0&single=true&output=csv';

export default function App() {
  const [data, setData] = useState<BudgetItem[]>([]);
  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aiInsights, setAiInsights] = useState<string[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [allRecords, setAllRecords] = useState<any[]>([]);
  const [allItemOptions, setAllItemOptions] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'transactions' | 'analysis' | 'items'>('dashboard');
  const [isSidebarVisible, setIsSidebarVisible] = useState(false);
  
  // Search and View states (moved to App for stable header)
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllHistory, setShowAllHistory] = useState(true);

  // Filters
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  
  // Options
  const [monthOptions, setMonthOptions] = useState<string[]>([]);
  const [yearOptions, setYearOptions] = useState<string[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);

  const hasFetched = useRef(false);

  const toggleTheme = useCallback(() => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
    if (newTheme === 'light') {
      document.documentElement.classList.add('light');
    } else {
      document.documentElement.classList.remove('light');
    }
  }, [theme]);

  const analysisCallId = useRef(0);
  const lastAnalyzedHash = useRef<string>("");

  // Load cached insights on mount
  useEffect(() => {
    const cached = localStorage.getItem('budget_ai_insights');
    const cachedHash = localStorage.getItem('budget_ai_hash');
    if (cached && cachedHash) {
      setAiInsights(JSON.parse(cached));
      lastAnalyzedHash.current = cachedHash;
    }
  }, []);

  const handleAIAnalysis = useCallback(async (budgetData: BudgetItem[]) => {
    const summaryHash = JSON.stringify(budgetData.map(d => ({ i: d.Item, b: d.Budget, a: d.Actual })));
    if (summaryHash === lastAnalyzedHash.current) return;
    
    // Check local storage for session persistence
    const cached = localStorage.getItem('budget_ai_insights');
    const cachedHash = localStorage.getItem('budget_ai_hash');
    if (summaryHash === cachedHash && cached) {
      setAiInsights(JSON.parse(cached));
      lastAnalyzedHash.current = summaryHash;
      return;
    }

    const currentId = ++analysisCallId.current;
    
    // Add a small delay to prevent rapid-fire requests while filtering
    await new Promise(resolve => setTimeout(resolve, 800));
    if (currentId !== analysisCallId.current) return; 
    
    lastAnalyzedHash.current = summaryHash;
    setAnalyzing(true);
    try {
      const insights = await getBudgetAnalysis(budgetData);
      if (currentId === analysisCallId.current) {
        setAiInsights(insights);
        localStorage.setItem('budget_ai_insights', JSON.stringify(insights));
        localStorage.setItem('budget_ai_hash', summaryHash);
      }
    } finally {
      if (currentId === analysisCallId.current) {
        setAnalyzing(false);
      }
    }
  }, []);

  const processData = useCallback((records: any[], months: string[], years: string[], categories: string[]) => {
    const itemMap: Record<string, BudgetItem> = {};

    records.forEach(rec => {
      // Apply filters
      if (months.length > 0 && !months.includes(rec.Month)) return;
      if (years.length > 0 && !years.includes(rec.Year)) return;
      if (categories.length > 0 && !categories.includes(rec.Category)) return;

      if (!itemMap[rec.Item]) {
        itemMap[rec.Item] = {
          Item: rec.Item,
          Category: rec.Category,
          Budget: 0,
          Actual: 0,
          Variance: 0,
          VariancePercent: 0,
          Month: rec.Month,
          Year: rec.Year
        };
      }

      if (rec.Type === 'budget') {
        itemMap[rec.Item].Budget += rec.Amount;
      } else if (rec.Type === 'spend') {
        itemMap[rec.Item].Actual += rec.Amount;
      }
    });

    const processed: BudgetItem[] = Object.values(itemMap).map(item => {
      const variance = item.Actual - item.Budget;
      return {
        ...item,
        Variance: variance,
        VariancePercent: item.Budget > 0 ? (variance / item.Budget) * 100 : 0
      };
    }).filter(item => item.Budget > 0 || item.Actual > 0);

    const totalBudget = processed.reduce((sum, v) => sum + v.Budget, 0);
    const totalActual = processed.reduce((sum, v) => sum + v.Actual, 0);
    const totalVar = totalActual - totalBudget;
    const avgVar = totalBudget ? (totalVar / totalBudget) * 100 : 0;

    // Calculate Pacing Analysis
    const now = new Date();
    // Use local time for consistency
    const currentYear = now.getFullYear().toString();
    const currentMonth = now.toLocaleString('default', { month: 'long' });
    const currentDay = now.getDate();
    
    // Get total days in current month
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    
    // Determine if we should show pacing for the selected period
    const isSingleMonth = selectedMonths.length === 1 && (selectedYears.length === 1 || selectedYears.length === 0);
    const isSelectedCurrent = isSingleMonth && selectedMonths[0] === currentMonth && (selectedYears.length === 0 || selectedYears[0] === currentYear);
    
    let pacingData = null;
    if (totalBudget > 0) {
      if (isSelectedCurrent) {
        // Find actual spend ONLY up to today for the current month
        const actualTillToday = records.reduce((sum, rec) => {
          if (rec.Type === 'spend' && rec.Month === currentMonth && rec.Year === currentYear) {
            const recDate = new Date(rec.Date);
            if (!isNaN(recDate.getTime()) && recDate.getDate() <= currentDay) {
              return sum + rec.Amount;
            }
          }
          return sum;
        }, 0);

        const dailyBudget = totalBudget / daysInMonth;
        const targetSpend = dailyBudget * currentDay;
        const pacingVariance = actualTillToday - targetSpend;
        const pacingPercent = targetSpend > 0 ? (actualTillToday / targetSpend) * 100 : 0;
        
        pacingData = {
          daysInMonth,
          currentDay,
          dailyBudget,
          targetSpend,
          actualTillToday, // Added this field for clarity in UI
          pacingVariance,
          pacingPercent,
          status: pacingVariance > 0 ? 'Over' : 'Under'
        };
      } else if (isSingleMonth && selectedMonths[0] !== 'Unknown') {
          const monthIndex = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].indexOf(selectedMonths[0]);
          const yearNum = selectedYears.length === 1 ? parseInt(selectedYears[0]) : now.getFullYear();
          const totalDays = new Date(yearNum, monthIndex + 1, 0).getDate();
          const dailyBudget = totalBudget / totalDays;
          
          pacingData = {
            daysInMonth: totalDays,
            currentDay: totalDays,
            dailyBudget,
            targetSpend: totalBudget,
            actualTillToday: totalActual, // Full month actuals
            pacingVariance: totalActual - totalBudget,
            pacingPercent: totalBudget > 0 ? (totalActual / totalBudget) * 100 : 0,
            status: totalActual > totalBudget ? 'Over' : 'Under'
          };
      }
    }

    setData(processed);
    setSummary({
      totalBudget,
      totalActual,
      totalVariance: totalVar,
      averageVariance: avgVar,
      pacing: pacingData
    });
    
    if (processed.length > 0) {
      handleAIAnalysis(processed);
    }
  }, [handleAIAnalysis, selectedMonths, selectedYears]);

  const fetchData = useCallback(() => {
    setLoading(true);
    setError(null);
    
    Papa.parse(CSV_URL, {
      download: true,
      header: false,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const rawData = results.data as string[][];
          const records: any[] = [];
          const categories = new Set<string>();
          const months = new Set<string>();
          const years = new Set<string>();
          const items = new Set<string>();

          rawData.forEach((row, index) => {
            if (index === 0 && (row[1]?.toLowerCase().includes('type') || row[2]?.toLowerCase().includes('item'))) return;
            
            const dateStr = row[0]?.trim();
            const typeValue = row[1]?.trim().toLowerCase();
            const item = row[2]?.trim();
            const category = row[3]?.trim() || 'Uncategorized';
            const amount = Number(String(row[4]).replace(/[^\d.-]/g, '')) || 0;

            if (!item) return;
            items.add(item);

            let month = 'Unknown';
            let year = 'Unknown';

            if (dateStr) {
               const date = new Date(dateStr);
               if (!isNaN(date.getTime())) {
                 month = date.toLocaleString('default', { month: 'long' });
                 year = date.getFullYear().toString();
                 months.add(month);
                 years.add(year);
               }
            }
            categories.add(category);

            records.push({
              Item: item,
              Category: category,
              Type: typeValue,
              Amount: amount,
              Month: month,
              Year: year,
              Date: dateStr
            });
          });

          setAllRecords(records);
          const monthOrder = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
          const sortedMonths = Array.from(months).sort((a, b) => monthOrder.indexOf(a) - monthOrder.indexOf(b));
          const sortedYears = Array.from(years).sort().reverse();
          
          if (records.some(r => r.Month === 'Unknown')) sortedMonths.push('Unknown');
          if (records.some(r => r.Year === 'Unknown')) sortedYears.push('Unknown');

          setMonthOptions(sortedMonths);
          setYearOptions(sortedYears);
          setCategoryOptions(Array.from(categories).sort());
          setAllItemOptions(Array.from(items).sort());
          
          // Use a functional update or temp vars to avoid stale closures in current design
          // but better: just call process directly with what we have
          let initialMonths = selectedMonths;
          let initialYears = selectedYears;

          if (initialYears.length === 0 && initialMonths.length === 0 && sortedYears.length > 0) {
            const latestYear = sortedYears[0];
            const monthsInYear = new Set<string>();
            records.forEach(r => {
              if (r.Year === latestYear && r.Month !== 'Unknown') monthsInYear.add(r.Month);
            });
            const sortedMonthsInYear = Array.from(monthsInYear).sort((a, b) => monthOrder.indexOf(a) - monthOrder.indexOf(b)).reverse();
            const latestMonth = sortedMonthsInYear[0] || sortedMonths[sortedMonths.length - 1];

            initialYears = [latestYear];
            initialMonths = [latestMonth];
            setSelectedYears(initialYears);
            setSelectedMonths(initialMonths);
          }

          processData(records, initialMonths, initialYears, selectedCategories);
          setLastSync(new Date());
          setLoading(false);
        } catch (err) {
          console.error(err);
          setError("Failed to process budget records.");
          setLoading(false);
        }
      },
      error: (err) => {
        console.error(err);
        setError("Network sync failure. Check connection.");
        setLoading(false);
      }
    });
  }, [processData, selectedMonths, selectedYears, selectedCategories]);

  useEffect(() => {
    if (allRecords.length > 0) {
      processData(allRecords, selectedMonths, selectedYears, selectedCategories);
    }
  }, [selectedMonths, selectedYears, selectedCategories, allRecords, processData]);

  useEffect(() => {
    if (!hasFetched.current) {
      fetchData();
      hasFetched.current = true;
    }
  }, [fetchData]);


  // Aggregate data by category for better visualization
  const pieData = useMemo(() => {
    const categoryMap: Record<string, { Category: string, Budget: number, Actual: number }> = {};
    data.forEach(item => {
      const cat = item.Category || 'Uncategorized';
      if (!categoryMap[cat]) {
        categoryMap[cat] = { Category: cat, Budget: 0, Actual: 0 };
      }
      categoryMap[cat].Budget += item.Budget;
      categoryMap[cat].Actual += item.Actual;
    });

    return Object.values(categoryMap)
      .sort((a, b) => b.Budget - a.Budget)
      .map(c => ({
        Item: c.Category,
        Budget: c.Budget,
        Actual: c.Actual,
        Variance: c.Actual - c.Budget,
        VariancePercent: c.Budget > 0 ? ((c.Actual - c.Budget) / c.Budget) * 100 : 0
      }));
  }, [data]);

  const pieColors = useMemo(() => ['#10b981', '#3b82f6', '#8b5cf6', '#f43f5e', '#f59e0b', '#64748b'], []);


  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-bg-deep">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
          className="w-12 h-12 rounded-xl bg-accent-primary/20 flex items-center justify-center border border-accent-primary/30"
        >
          <div className="w-5 h-5 bg-accent-primary rounded-sm shadow-[0_0_15px_rgba(16,185,129,0.5)]"></div>
        </motion.div>
        <p className="mt-8 text-[var(--text-main)] font-mono text-[13px] uppercase tracking-[0.2em] animate-pulse">Syncing Distributed Ledger...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-4 text-center bg-bg-deep">
        <AlertCircle className="w-16 h-16 text-danger mb-4" />
        <h2 className="text-2xl font-semibold mb-2 text-[var(--text-heading)]">Protocol Error</h2>
        <p className="text-[var(--text-main)] max-w-md font-mono text-[15px]">{error}</p>
        <p className="mt-4 text-xs text-[var(--text-main)] max-w-xs leading-relaxed opacity-60">
          Ensure your Google Sheet is set to <strong>"File &gt; Share &gt; Publish to web"</strong> as a <strong>CSV</strong>.
        </p>
        <button 
          onClick={fetchData}
          className="mt-6 px-8 py-3 bg-[var(--text-heading)] text-[var(--bg-deep)] rounded-lg font-bold text-[15px] tracking-tight hover:bg-accent-primary transition-colors hover:text-white"
        >
          RETRY SYNC
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-bg-deep overflow-hidden relative">
      {/* Overlay to catch outside clicks/touches */}
      <AnimatePresence>
        {isSidebarVisible && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsSidebarVisible(false)}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-40"
          />
        )}
      </AnimatePresence>

      {/* Sidebar Toggle Button (Floating when hidden) */}
      {!isSidebarVisible && (
        <motion.button
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          whileHover={{ x: 5 }}
          onClick={() => setIsSidebarVisible(true)}
          className="fixed top-1/2 -translate-y-1/2 left-0 z-50 py-8 px-1.5 bg-bg-surface border border-l-0 border-border-subtle rounded-r-xl shadow-xl text-accent-primary flex items-center justify-center group"
          title="Show Menu"
        >
          <ChevronRight size={16} className="group-hover:scale-125 transition-transform" />
        </motion.button>
      )}

      {/* Navigation Sidebar */}
      <motion.nav 
        initial={false}
        animate={{ 
          x: isSidebarVisible ? 0 : -80
        }}
        transition={{ type: 'spring', damping: 20, stiffness: 100 }}
        className="fixed top-0 left-0 bottom-0 w-20 bg-bg-surface border-r border-border-subtle flex flex-col items-center py-8 gap-10 z-50 shadow-2xl"
      >
        <div className="w-10 h-10 rounded-xl bg-accent-primary/20 flex items-center justify-center border border-accent-primary/30 shadow-lg shadow-accent-primary/10 shrink-0">
          <NairaIcon size={22} className="text-accent-primary" />
        </div>
        
        <div className="flex flex-col gap-6">
          <NavIcon 
            icon={<LayoutDashboard size={20} />} 
            title="Overview"
            active={activeTab === 'dashboard'} 
            onClick={() => {
              setActiveTab('dashboard');
              setIsSidebarVisible(false);
            }} 
          />
          <NavIcon 
            icon={<Boxes size={20} />} 
            title="Items"
            active={activeTab === 'items'} 
            onClick={() => {
              setActiveTab('items');
              setIsSidebarVisible(false);
            }} 
          />
          <NavIcon 
            icon={<PieChartIcon size={20} />} 
            title="Comparison"
            active={activeTab === 'analysis'} 
            onClick={() => {
              setActiveTab('analysis');
              setIsSidebarVisible(false);
            }} 
          />
          <NavIcon 
            icon={<History size={20} />} 
            title="History"
            active={activeTab === 'transactions'} 
            onClick={() => {
              setActiveTab('transactions');
              setIsSidebarVisible(false);
            }} 
          />
        </div>
        
        <div className="mt-auto flex flex-col gap-6 items-center">
           <NavIcon icon={<Settings size={20} />} title="Settings" />
           <button 
             onClick={toggleTheme}
             className="p-3 rounded-xl transition-all duration-300 text-[var(--text-main)] hover:text-accent-primary"
           >
             {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
           </button>
           
           <button 
             onClick={() => setIsSidebarVisible(false)}
             className="p-3 rounded-xl text-[var(--text-main)] opacity-40 hover:opacity-100 hover:text-danger transition-all"
             title="Hide Menu"
           >
             <ChevronLeft size={20} />
           </button>
        </div>
      </motion.nav>

      {/* Main Workspace */}
      <main className="flex-1 min-h-0 flex flex-col overflow-y-auto overflow-x-hidden p-6 md:p-8 lg:p-12 custom-scrollbar focus:outline-none relative">
        {/* Stable Header Integrated in Layout */}
        <header className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-10 gap-6 shrink-0">
          <div className="flex flex-col">
            <h1 className="text-2xl md:text-3xl font-semibold text-[var(--text-heading)] tracking-tight">
              {activeTab === 'dashboard' ? 'Budget Overview' : 
               activeTab === 'analysis' ? 'Trends & Analysis' : 
               activeTab === 'items' ? 'Item Breakdown' :
               'Transaction History'}
            </h1>
            <p className="text-[11px] md:text-[13px] text-[var(--text-main)] uppercase tracking-[0.2em] md:tracking-[0.25em] font-bold mt-1 md:mt-2">
              {activeTab === 'dashboard' ? (
                <>Spending Period: {
                  selectedMonths.length === 1 && selectedYears.length === 1 
                    ? `${selectedMonths[0]} ${selectedYears[0]}`
                    : selectedMonths.length > 0 || selectedYears.length > 0
                      ? `${selectedMonths.length > 0 ? selectedMonths.join(', ') : 'All Months'} ${selectedYears.length > 0 ? selectedYears.join(', ') : ''}`
                      : 'All Time'
                }</>
              ) : activeTab === 'analysis' ? (
                'Historical comparisons and spend velocity'
              ) : (
                'Detailed ledger of all financial activity'
              )}
            </p>
          </div>
          
          <div className="flex flex-col md:flex-row gap-4 w-full xl:w-auto">
            {activeTab === 'transactions' && (
              <div className="relative flex-1 md:w-64">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[var(--text-main)] opacity-40">
                  <Search size={16} />
                </div>
                <input 
                  type="text"
                  placeholder="Search transactions..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-bg-surface border border-border-subtle rounded-xl text-[14px] text-[var(--text-heading)] focus:outline-none focus:ring-2 focus:ring-accent-primary/20 focus:border-accent-primary transition-all"
                />
              </div>
            )}
            <HeaderActions 
              selectedMonths={['analysis', 'items'].includes(activeTab) ? [] : selectedMonths} 
              selectedYears={['analysis', 'items'].includes(activeTab) ? [] : selectedYears} 
              selectedCategories={['analysis', 'items'].includes(activeTab) ? [] : selectedCategories}
              setSelectedMonths={setSelectedMonths}
              setSelectedYears={setSelectedYears}
              setSelectedCategories={setSelectedCategories}
              monthOptions={monthOptions}
              yearOptions={yearOptions}
              categoryOptions={categoryOptions}
              theme={theme}
              toggleTheme={toggleTheme}
              lastSync={lastSync}
              fetchData={fetchData}
              loading={loading}
              analyzing={analyzing}
            />
          </div>
        </header>

        {activeTab === 'dashboard' ? (
          <DashboardContent 
            selectedMonths={selectedMonths}
            selectedYears={selectedYears}
            selectedCategories={selectedCategories}
            setSelectedMonths={setSelectedMonths}
            setSelectedYears={setSelectedYears}
            setSelectedCategories={setSelectedCategories}
            monthOptions={monthOptions}
            yearOptions={yearOptions}
            categoryOptions={categoryOptions}
            theme={theme}
            toggleTheme={toggleTheme}
            lastSync={lastSync}
            fetchData={fetchData}
            loading={loading}
            analyzing={analyzing}
            summary={summary}
            data={data}
            pieData={pieData}
            pieColors={pieColors}
            aiInsights={aiInsights}
            handleAIAnalysis={handleAIAnalysis}
            lastAnalyzedHash={lastAnalyzedHash}
          />
        ) : activeTab === 'analysis' ? (
          <TrendsAnalysis
            records={allRecords}
            monthOptions={monthOptions}
            yearOptions={yearOptions}
            categoryOptions={categoryOptions}
            theme={theme}
            toggleTheme={toggleTheme}
            lastSync={lastSync}
            fetchData={fetchData}
            loading={loading}
            analyzing={analyzing}
          />
        ) : activeTab === 'items' ? (
          <ItemAnalysis
            records={allRecords}
            itemOptions={allItemOptions}
            monthOptions={monthOptions}
            yearOptions={yearOptions}
          />
        ) : (
          <TransactionHistory 
            records={allRecords}
            selectedMonths={selectedMonths}
            selectedYears={selectedYears}
            selectedCategories={selectedCategories}
            setSelectedMonths={setSelectedMonths}
            setSelectedYears={setSelectedYears}
            setSelectedCategories={setSelectedCategories}
            monthOptions={monthOptions}
            yearOptions={yearOptions}
            categoryOptions={categoryOptions}
            theme={theme}
            toggleTheme={toggleTheme}
            lastSync={lastSync}
            fetchData={fetchData}
            loading={loading}
            analyzing={analyzing}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            showAll={showAllHistory}
            setShowAll={setShowAllHistory}
          />
        )}
      </main>
    </div>
  );
}

const DashboardContent = memo(({ ...p }: any) => {
  const {
    summary, data, pieData, pieColors, aiInsights, theme, analyzing,
    handleAIAnalysis, lastAnalyzedHash
  } = p;

  return (
    <>
      {/* Summary Grids */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-10">
          <SummaryCard 
            title="Total Planned Budget" 
            value={formatCurrency(summary?.totalBudget || 0)} 
            icon={<Wallet size={20} className="text-accent-secondary" />}
            accentColor="bg-accent-secondary/10"
          />
          <SummaryCard 
            title="Money Spent" 
            value={formatCurrency(summary?.totalActual || 0)} 
            icon={<Banknote size={20} className="text-[var(--text-heading)]" />}
            progress={summary?.totalBudget ? (summary.totalActual / summary.totalBudget) * 100 : 0}
            accentColor={theme === 'dark' ? 'bg-white/5' : 'bg-bg-elevated'}
          />
          <SummaryCard 
            title="Money Remaining" 
            value={formatCurrency(Math.max(0, (summary?.totalBudget || 0) - (summary?.totalActual || 0)))} 
            icon={<Coins size={20} className="text-accent-primary" />}
            accentColor="bg-accent-primary/10"
            isLiquidity
            surplus={Math.abs(summary?.totalVariance || 0)}
          />
        </div>

        {/* Visual Analytics Grid */}
        <div className="grid grid-cols-12 gap-6 md:gap-8 mb-10">
          {/* Category Bar Chart */}
          <div className="col-span-12 lg:col-span-8 bg-bg-surface p-5 md:p-6 rounded-2xl border border-border-subtle flex flex-col shadow-[var(--card-shadow)] overflow-hidden">
             <h2 className="text-[13px] font-bold text-[var(--text-main)] uppercase tracking-[0.2em] mb-8">Category Expenditure Velocity</h2>
             <div className="h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart 
                    data={pieData.slice(0, 6)}
                    margin={{ left: 10, right: 20, bottom: 60, top: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
                    <XAxis 
                      dataKey="Item" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fill: 'var(--text-main)', fontSize: 12 }}
                      interval={0}
                      angle={-35}
                      textAnchor="end"
                      height={70}
                    />
                    <YAxis 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fill: 'var(--text-main)', fontSize: 12 }}
                      tickFormatter={(v) => `₦${v/1000}k`}
                    />
                    <Tooltip 
                      formatter={(value: number) => formatCurrency(value)}
                      contentStyle={{ 
                        backgroundColor: 'var(--tooltip-bg)', 
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '12px',
                        fontSize: '13px',
                        color: 'var(--text-heading)'
                      }}
                      itemStyle={{ color: 'var(--text-heading)' }}
                      cursor={{ fill: theme === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)' }}
                    />
                    <Bar dataKey="Budget" name="Budget" fill="#3b82f6" fillOpacity={0.3} stroke="#3b82f6" strokeWidth={2} radius={[4, 4, 0, 0]} barSize={30} />
                    <Bar dataKey="Actual" name="Actual" fill="#10b981" radius={[4, 4, 0, 0]} barSize={30} />
                  </BarChart>
                </ResponsiveContainer>
             </div>
          </div>

          {/* Allocation Pie */}
          <div className="col-span-12 lg:col-span-4 bg-bg-surface rounded-2xl border border-border-subtle p-8 flex flex-col shadow-[var(--card-shadow)]">
            <h2 className="text-[13px] font-bold text-[var(--text-main)] uppercase tracking-[0.2em] mb-6">Where Your Money Goes</h2>
            <div className="relative w-48 h-48 mx-auto mb-6">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={2}
                    dataKey="Budget"
                    nameKey="Item"
                    stroke="none"
                  >
                    {pieData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={pieColors[index % pieColors.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    formatter={(value: number) => formatCurrency(value)}
                    contentStyle={{ 
                      backgroundColor: 'var(--tooltip-bg)', 
                      borderColor: 'var(--border-subtle)',
                      borderRadius: '12px',
                      color: 'var(--text-heading)',
                      fontSize: '13px'
                    }} 
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                <span className="text-2xl font-light text-[var(--text-heading)] leading-none">
                  {summary?.totalBudget ? ((summary.totalActual / summary.totalBudget) * 100).toFixed(0) : 0}%
                </span>
                <span className="text-[11px] text-[var(--text-main)] uppercase tracking-widest mt-1">Used</span>
              </div>
            </div>

            <div className="space-y-2 mt-4 flex-1">
              {pieData.slice(0, 4).map((item, i) => (
                <div key={i} className="flex justify-between items-center text-[13px]">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full`} style={{ backgroundColor: pieColors[i] }}></span>
                    <span className="text-[var(--text-main)] truncate max-w-[120px]">{item.Item}</span>
                  </div>
                  <span className="text-[var(--text-heading)] font-mono">{formatPercent((item.Budget / (summary?.totalBudget || 1)) * 100)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Deep Dive & Strategic Analysis */}
        <div className="grid grid-cols-12 gap-6 md:gap-8 mb-8">
          {/* Main Ledger Table */}
          <div className="col-span-12 xl:col-span-8 bg-bg-surface/30 rounded-2xl border border-border-subtle p-5 md:p-8 h-[600px] flex flex-col shadow-[var(--card-shadow)]">
            <div className="flex items-center justify-between mb-8 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-bg-elevated border border-border-subtle flex items-center justify-center">
                  <History size={16} className="text-[var(--text-main)]" />
                </div>
                <h2 className="font-bold text-[15px] text-[var(--text-heading)] uppercase tracking-wider">Spending Breakdown</h2>
              </div>
              <div className="text-[10px] text-[var(--text-main)] font-mono uppercase tracking-[0.2em] font-bold opacity-60 hidden sm:block">
                Allocated vs Realized
              </div>
            </div>

            <div className="overflow-y-auto custom-scrollbar flex-1 pr-1 md:pr-2">
              <div className="space-y-8">
                {pieData
                  .sort((a, b) => b.Actual - a.Actual)
                  .map((cat, i) => {
                    const utilization = cat.Budget > 0 ? (cat.Actual / cat.Budget) * 100 : 0;
                    const isOver = cat.Actual > cat.Budget;
                    
                    return (
                      <motion.div 
                        key={i} 
                        initial={{ opacity: 0, x: -10 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: i * 0.05 }}
                        className="group"
                      >
                        {/* Top Row: Category | Spent/Budget */}
                        <div className="flex justify-between items-baseline mb-4">
                          <h3 className="text-[16px] md:text-[18px] font-bold text-[var(--text-heading)]/80 tracking-tight group-hover:text-accent-primary transition-colors">
                            {cat.Item}
                          </h3>
                          <div className="text-right">
                            <span className="text-[14px] md:text-[16px] font-mono font-bold text-[var(--text-heading)]/80">
                              {formatCurrency(cat.Actual)}
                            </span>
                            <span className="text-[12px] md:text-[14px] text-[var(--text-main)] font-mono opacity-50 ml-2">
                              / {formatCurrency(cat.Budget)}
                            </span>
                          </div>
                        </div>
                        
                        {/* Progress Bar & Divider Logic */}
                        <div className="relative mb-4">
                          <div className="h-[1px] w-full bg-border-subtle absolute top-1/2 -translate-y-1/2 opacity-20" />
                          <div className="h-1 bg-bg-elevated rounded-full overflow-hidden relative z-10">
                            <motion.div 
                              initial={{ width: 0 }}
                              whileInView={{ width: `${Math.min(utilization, 100)}%` }}
                              transition={{ duration: 1, ease: "easeOut" }}
                              className={cn(
                                "h-full rounded-full",
                                isOver ? "bg-danger shadow-[0_0_8px_rgba(244,63,94,0.4)]" : "bg-accent-primary shadow-[0_0_8px_rgba(16,185,129,0.4)]"
                              )}
                            />
                          </div>
                        </div>

                        {/* Bottom Row: % complete or Over | Variance */}
                        <div className="flex justify-between items-center text-[11px] md:text-[12px] uppercase font-bold tracking-[0.1em]">
                          <div className={cn(
                            "flex items-center gap-2",
                            isOver ? "text-danger" : "text-accent-primary"
                          )}>
                            {isOver ? (
                              <TrendingUp size={14} />
                            ) : (
                              <TrendingDown size={14} />
                            )}
                            <span>
                              {utilization.toFixed(1)}% {isOver ? "Over Budget" : "Complete"}
                            </span>
                          </div>
                          
                          <div className="flex items-center gap-3">
                            <span className="text-[var(--text-main)] opacity-40 font-mono tracking-tighter">VARIANCE</span>
                            <span className={cn(
                              "font-mono px-3 py-1 rounded-md border",
                              isOver 
                                ? "text-danger border-danger/20 bg-danger/5" 
                                : "text-accent-primary border-accent-primary/20 bg-accent-primary/5"
                            )}>
                              {isOver ? "+" : ""}{formatCurrency(cat.Variance)}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
              </div>
            </div>
          </div>

          {/* AI Strategic Insights */}
          <div className="col-span-12 xl:col-span-4 flex flex-col gap-8">
            <div className={cn(
              "rounded-2xl border p-5 md:p-8 relative overflow-hidden h-[600px] flex flex-col shadow-[var(--card-shadow)] border-border-subtle",
              theme === 'dark' ? "bg-[#1a1a22]" : "bg-white"
            )}>
               <div className="absolute top-0 right-0 p-6 opacity-[0.03]">
                 <Lightbulb className="w-32 h-32 text-accent-primary" />
               </div>
               <div className="flex items-center gap-3 mb-6 relative shrink-0">
                 <div className="w-8 h-8 rounded-lg bg-accent-primary shadow-[0_0_15px_rgba(16,185,129,0.3)] flex items-center justify-center">
                   <Lightbulb size={16} className="text-white" />
                 </div>
                                   <h2 className="font-bold text-[15px] text-[var(--text-heading)] uppercase tracking-wider">Strategic Recommendations</h2>
                  <button 
                    onClick={() => {
                      lastAnalyzedHash.current = ""; 
                      handleAIAnalysis(data);
                    }}
                    disabled={analyzing}
                    className="ml-auto text-[var(--text-main)] opacity-40 hover:opacity-100 transition-opacity disabled:pointer-events-none group"
                    title="Refresh AI Insights"
                  >
                    <RefreshCcw size={14} className={cn(analyzing && "animate-spin")} />
                  </button>
               </div>
               <div className="space-y-4 relative overflow-y-auto custom-scrollbar flex-1 pr-1 md:pr-2">
                 {analyzing ? (
                   Array(4).fill(0).map((_, i) => (
                     <div key={i} className="animate-pulse space-y-2">
                       <div className="h-2.5 bg-bg-elevated rounded w-full"></div>
                       <div className="h-2.5 bg-bg-elevated rounded w-2/3"></div>
                     </div>
                   ))
                 ) : (
                   aiInsights.map((insight, i) => (
                     <motion.div 
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.1 }}
                        key={i} 
                        className="flex gap-3 leading-relaxed"
                     >
                        <div className="w-1.5 h-1.5 rounded-full bg-accent-primary mt-2 shrink-0"></div>
                        <div className="markdown-body text-[var(--text-main)] flex-1 overflow-hidden">
                           <ReactMarkdown remarkPlugins={[remarkGfm]}>
                             {insight.replace(/^-\s*/, '')}
                           </ReactMarkdown>
                         </div>
                     </motion.div>
                   ))
                 )}
               </div>
            </div>
          </div>
        </div>

        {/* Budget Pacing Analysis */}
        {summary?.pacing && (
          <div className="grid grid-cols-12 gap-6 md:gap-8 mb-10">
            <div className="col-span-12 bg-bg-surface border border-border-subtle rounded-2xl p-6 md:p-8 shadow-[var(--card-shadow)] relative overflow-hidden">
               <div className="absolute top-0 right-0 p-8 opacity-[0.02] pointer-events-none">
                 <Activity size={160} />
               </div>
               
               <div className="flex flex-col lg:flex-row gap-8 items-center lg:items-start relative z-10">
                 <div className="flex-1 w-full">
                    <div className="flex items-center gap-3 mb-6">
                      <div className="w-8 h-8 rounded-lg bg-accent-secondary/20 flex items-center justify-center">
                        <Activity size={16} className="text-accent-secondary" />
                      </div>
                      <h2 className="font-bold text-[15px] text-[var(--text-heading)] uppercase tracking-wider">Burn Rate & Pacing analysis</h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-[var(--text-main)] uppercase font-black tracking-widest opacity-60">Avg. Daily Budget</span>
                        <span className="text-xl font-bold text-[var(--text-heading)]">{formatCurrency(summary.pacing.dailyBudget)}</span>
                        <span className="text-[11px] text-[var(--text-main)] italic">Target for {summary.pacing.daysInMonth} days</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-[var(--text-main)] uppercase font-black tracking-widest opacity-60">Target Spend by Day {summary.pacing.currentDay}</span>
                        <span className="text-xl font-bold text-[var(--text-heading)]">{formatCurrency(summary.pacing.targetSpend)}</span>
                        <span className="text-[11px] text-[var(--text-main)] italic">Ideal linear consumption</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-[var(--text-main)] uppercase font-black tracking-widest opacity-60">Actual Spend (YTD)</span>
                        <span className="text-xl font-bold text-[var(--text-heading)]">{formatCurrency(summary.pacing.actualTillToday)}</span>
                        <span className="text-[11px] text-[var(--text-main)] italic">Total spend up to current date</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-[var(--text-main)] uppercase font-black tracking-widest opacity-60">Pacing Variance</span>
                        <span className={cn(
                          "text-xl font-bold",
                          summary.pacing.status === 'Over' ? "text-danger" : "text-accent-primary"
                        )}>
                          {summary.pacing.pacingVariance > 0 ? "+" : ""}{formatCurrency(summary.pacing.pacingVariance)}
                        </span>
                        <span className="text-[11px] text-[var(--text-main)] italic">
                          {summary.pacing.status === 'Over' ? "Spending too fast" : "Under daily limit"}
                        </span>
                      </div>
                    </div>
                 </div>

                 <div className="w-full lg:w-48 xl:w-64 h-full flex flex-col justify-center">
                    <div className="bg-bg-elevated/50 border border-border-subtle rounded-xl p-5 flex flex-col items-center justify-center text-center">
                       <div className="relative w-24 h-24 mb-4">
                          <svg className="w-full h-full transform -rotate-90">
                            <circle
                              cx="48"
                              cy="48"
                              r="40"
                              stroke="currentColor"
                              strokeWidth="8"
                              fill="transparent"
                              className="text-bg-deep"
                            />
                            <motion.circle
                              cx="48"
                              cy="48"
                              r="40"
                              stroke="currentColor"
                              strokeWidth="8"
                              strokeDasharray={251.2}
                              initial={{ strokeDashoffset: 251.2 }}
                              animate={{ strokeDashoffset: 251.2 - (251.2 * Math.min(summary.pacing.pacingPercent, 200)) / 100 }}
                              fill="transparent"
                              className={cn(
                                summary.pacing.status === 'Over' ? "text-danger" : "text-accent-primary"
                              )}
                            />
                          </svg>
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span className="text-lg font-bold font-mono">{summary.pacing.pacingPercent.toFixed(0)}%</span>
                          </div>
                       </div>
                       <p className="text-[11px] text-[var(--text-main)] uppercase font-black tracking-wider">Consumption Rate</p>
                       <p className={cn(
                         "text-[10px] font-bold mt-1 px-2 py-0.5 rounded-full inline-block",
                         summary.pacing.status === 'Over' ? "bg-danger/10 text-danger" : "bg-accent-primary/10 text-accent-primary"
                       )}>
                         {summary.pacing.status === 'Over' ? "OVER PACING" : "ON TRACK"}
                       </p>
                    </div>
                 </div>
               </div>
            </div>
          </div>
        )}

        {/* Global Forecasting Section */}
        <div className="grid grid-cols-12 gap-6 md:gap-8 mb-12">
          <div className="col-span-12 bg-bg-surface p-6 md:p-8 rounded-2xl border border-border-subtle flex flex-col md:flex-row items-center md:items-start lg:items-center justify-between gap-6 md:gap-8 shadow-[var(--card-shadow)]">
             <div className="flex flex-col sm:flex-row items-center sm:items-start md:items-center gap-6 text-center sm:text-left">
                <div className="w-16 h-16 bg-bg-elevated rounded-full flex items-center justify-center shrink-0">
                    <Activity className="text-[var(--text-main)]" size={32} />
                </div>
                <div>
                   <h3 className="text-lg font-bold text-[var(--text-heading)] mb-2">AI Smart Forecast</h3>
                   <p className="text-[var(--text-main)] text-[15px] max-w-[480px]">Our AI suggests that {summary?.totalVariance && summary.totalVariance > 0 ? "you're spending faster than planned and might go over budget if this continues" : "you're managing your money well and should have a healthy surplus remaining"}.</p>
                </div>
             </div>
             <div className="flex gap-3 md:gap-4 shrink-0 w-full md:w-auto">
                <div className="px-4 md:px-5 py-3 bg-bg-elevated border border-border-subtle rounded-xl text-[10px] md:text-[11px] font-mono flex flex-col gap-1 flex-1 md:flex-none">
                  <span className="text-[var(--text-main)] uppercase font-black tracking-widest">Spending Pace</span>
                  <span className="text-[var(--text-heading)] text-[13px] md:text-[15px] font-bold truncate">STEADY</span>
                </div>
                <div className="px-4 md:px-5 py-3 bg-bg-elevated border border-border-subtle rounded-xl text-[10px] md:text-[11px] font-mono flex flex-col gap-1 flex-1 md:flex-none">
                  <span className="text-[var(--text-main)] uppercase font-black tracking-widest">Health Check</span>
                  <span className={cn(
                    "text-[13px] md:text-[15px] font-bold truncate",
                    summary?.totalVariance && summary.totalVariance > 0 ? "text-danger" : "text-accent-primary"
                  )}>
                    {summary?.totalVariance && summary.totalVariance > 0 ? "OVERSPENDING" : "HEALTHY"}
                  </span>
                </div>
             </div>
          </div>
        </div>
    </>
  );
});

const HeaderActions = memo(({ 
  selectedMonths, selectedYears, selectedCategories,
  setSelectedMonths, setSelectedYears, setSelectedCategories,
  monthOptions, yearOptions, categoryOptions,
  theme, toggleTheme, lastSync, fetchData, loading, analyzing
}: any) => {
  return (
    <div className="flex flex-wrap gap-2 md:gap-3 items-center w-full xl:w-auto mt-4 xl:mt-0">
      {/* Compactive Filters in Header */}
      <div className="flex flex-wrap gap-2 mr-2">
        <MultiSelect 
          label="Years"
          options={yearOptions}
          selected={selectedYears}
          onChange={setSelectedYears}
          compact
        />
        
        <MultiSelect 
          label="Months"
          options={monthOptions}
          selected={selectedMonths}
          onChange={setSelectedMonths}
          compact
        />
        
        <MultiSelect 
          label="Categories"
          options={categoryOptions}
          selected={selectedCategories}
          onChange={setSelectedCategories}
          compact
        />

        {(selectedYears.length > 0 || selectedMonths.length > 0 || selectedCategories.length > 0) && (
          <button 
            onClick={() => {
              setSelectedYears([]);
              setSelectedMonths([]);
              setSelectedCategories([]);
            }}
            className="p-2.5 text-danger hover:bg-danger/10 rounded-xl transition-colors border border-border-subtle bg-bg-elevated"
            title="Clear All Filters"
          >
            <X size={16} />
          </button>
        )}
      </div>

      <div className="h-8 w-[1px] bg-border-subtle mx-1 hidden xl:block"></div>

      <div className="px-3 py-2.5 bg-bg-elevated border border-border-subtle rounded-xl text-[11px] font-bold uppercase tracking-tight flex items-center gap-2 text-[var(--text-main)] shrink-0" title={lastSync ? `Synced at ${lastSync.toLocaleTimeString()}` : 'System Synced'}>
        <History size={16} className="text-accent-primary" />
        <span>{lastSync ? lastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}</span>
      </div>
      <button 
        onClick={fetchData}
        disabled={loading || analyzing}
        className="p-2.5 bg-[var(--text-heading)] text-[var(--bg-deep)] font-bold rounded-xl hover:bg-accent-primary hover:text-white transition-all duration-300 active:scale-95 flex items-center justify-center"
        title="Refresh Data"
      >
        <RefreshCcw size={18} className={(loading || analyzing) ? "animate-spin" : ""} />
      </button>
    </div>
  );
});

const TransactionHistory = memo(({ 
  records, selectedMonths, selectedYears, selectedCategories,
  setSelectedMonths, setSelectedYears, setSelectedCategories,
  monthOptions, yearOptions, categoryOptions,
  searchQuery, setSearchQuery, showAll, setShowAll
}: any) => {
  const [sortConfig, setSortConfig] = useState({ key: 'Date', direction: 'desc' });
  const [typeFilter, setTypeFilter] = useState('all');

  const filteredRecords = useMemo(() => {
    let result = records.filter((rec: any) => {
      // Type filter
      if (typeFilter !== 'all' && rec.Type !== typeFilter) return false;

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchItem = rec.Item?.toLowerCase().includes(query);
        const matchCategory = rec.Category?.toLowerCase().includes(query);
        if (!matchItem && !matchCategory) return false;
      }

      // Global filters (only applied if showAll is false)
      if (!showAll) {
        if (selectedMonths.length > 0 && !selectedMonths.includes(rec.Month)) return false;
        if (selectedYears.length > 0 && !selectedYears.includes(rec.Year)) return false;
        if (selectedCategories.length > 0 && !selectedCategories.includes(rec.Category)) return false;
      }
      
      return true;
    });

    // Sorting
    result.sort((a: any, b: any) => {
      let valA = a[sortConfig.key];
      let valB = b[sortConfig.key];

      if (sortConfig.key === 'Date') {
        valA = new Date(valA).getTime();
        valB = new Date(valB).getTime();
        valA = isNaN(valA) ? 0 : valA;
        valB = isNaN(valB) ? 0 : valB;
      } else if (typeof valA === 'string') {
        valA = (valA || '').toLowerCase();
        valB = (valB || '').toLowerCase();
      }

      if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
      if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    return result;
  }, [records, searchQuery, showAll, selectedMonths, selectedYears, selectedCategories, sortConfig, typeFilter]);

  const stats = useMemo(() => {
    const totalSpend = filteredRecords.filter((r: any) => r.Type === 'spend').reduce((sum: number, r: any) => sum + r.Amount, 0);
    const totalBudget = filteredRecords.filter((r: any) => r.Type === 'budget').reduce((sum: number, r: any) => sum + r.Amount, 0);
    return { totalSpend, totalBudget };
  }, [filteredRecords]);

  const handleSort = (key: string) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const SortIcon = ({ column }: { column: string }) => {
    if (sortConfig.key !== column) return <ArrowUpDown size={12} className="ml-1 opacity-20" />;
    return sortConfig.direction === 'asc' 
      ? <ArrowUp size={12} className="ml-1 text-accent-primary" /> 
      : <ArrowDown size={12} className="ml-1 text-accent-primary" />;
  };

  return (
    <>
      {/* Stats Summary Area */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <div className="bg-bg-surface p-6 rounded-2xl border border-border-subtle shadow-[var(--card-shadow)] flex items-center gap-5">
          <div className="w-12 h-12 rounded-xl bg-danger/10 text-danger flex items-center justify-center">
            <Receipt size={24} />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--text-main)] opacity-50 mb-1">Total Spent in View</p>
            <h3 className="text-2xl font-mono font-bold text-[var(--text-heading)]">{formatCurrency(stats.totalSpend)}</h3>
          </div>
        </div>
        <div className="bg-bg-surface p-6 rounded-2xl border border-border-subtle shadow-[var(--card-shadow)] flex items-center gap-5">
          <div className="w-12 h-12 rounded-xl bg-accent-secondary/10 text-accent-secondary flex items-center justify-center">
            <Banknote size={24} />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--text-main)] opacity-50 mb-1">Total Budget in View</p>
            <h3 className="text-2xl font-mono font-bold text-[var(--text-heading)]">{formatCurrency(stats.totalBudget)}</h3>
          </div>
        </div>
      </div>

      <div className="mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center bg-bg-surface border border-border-subtle rounded-xl p-1 shrink-0">
            <button 
              onClick={() => setShowAll(true)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all",
                showAll 
                  ? "bg-accent-primary text-white shadow-sm" 
                  : "text-[var(--text-main)] opacity-60 hover:opacity-100"
              )}
            >
              All Records
            </button>
            <button 
              onClick={() => setShowAll(false)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all",
                !showAll 
                  ? "bg-accent-primary text-white shadow-sm" 
                  : "text-[var(--text-main)] opacity-60 hover:opacity-100"
              )}
            >
              Filtered
            </button>
          </div>

          {/* Type Filter */}
          <div className="flex items-center bg-bg-surface border border-border-subtle rounded-xl p-1 shrink-0">
            <button 
              onClick={() => setTypeFilter('all')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all",
                typeFilter === 'all'
                  ? "bg-[var(--text-heading)] text-[var(--bg-deep)]" 
                  : "text-[var(--text-main)] opacity-60 hover:opacity-100"
              )}
            >
              All Types
            </button>
            <button 
              onClick={() => setTypeFilter('spend')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all",
                typeFilter === 'spend'
                  ? "bg-danger text-white shadow-sm" 
                  : "text-[var(--text-main)] opacity-60 hover:opacity-100"
              )}
            >
              Spend
            </button>
            <button 
              onClick={() => setTypeFilter('budget')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all",
                typeFilter === 'budget'
                  ? "bg-accent-secondary text-white shadow-sm" 
                  : "text-[var(--text-main)] opacity-60 hover:opacity-100"
              )}
            >
              Budget
            </button>
          </div>

          <div className={cn(
            "flex flex-wrap items-center gap-2 transition-all duration-300",
            showAll ? "opacity-30 pointer-events-none grayscale" : "opacity-100"
          )}>
            <MultiSelect 
              label="Months" 
              options={monthOptions} 
              selected={selectedMonths} 
              onChange={setSelectedMonths}
              compact
            />
            <MultiSelect 
              label="Years" 
              options={yearOptions} 
              selected={selectedYears} 
              onChange={setSelectedYears}
              compact
            />
            <MultiSelect 
              label="Categories" 
              options={categoryOptions} 
              selected={selectedCategories} 
              onChange={setSelectedCategories}
              compact
            />
          </div>
        </div>
        <div className="flex items-center gap-4 justify-between lg:justify-end">
          <div className="text-[11px] font-mono text-[var(--text-main)] opacity-60 bg-bg-surface/50 px-3 py-1.5 rounded-lg border border-border-subtle/30">
            Showing {filteredRecords.length} of {records.length}
          </div>
        </div>
      </div>

      <div className="flex flex-col mb-8">
        <div className="overflow-x-hidden custom-scrollbar">
          {/* Mobile View: Card Stack */}
          <div className="md:hidden divide-y divide-border-subtle/40">
            {filteredRecords.length === 0 ? (
              <div className="px-6 py-12 text-center text-[var(--text-main)] italic opacity-60">
                No records match the current filters
              </div>
            ) : (
              filteredRecords.map((rec: any, i: number) => (
                <div key={i} className="p-5 flex flex-col gap-3 active:bg-bg-elevated/50 transition-colors">
                  <div className="flex justify-between items-center">
                    <span className="text-[11px] font-mono text-[var(--text-main)] opacity-50">
                      {formatDate(rec.Date)}
                    </span>
                    <span className={cn(
                      "px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest",
                      rec.Type === 'budget' ? "bg-accent-secondary/10 text-accent-secondary" : "bg-danger/10 text-danger"
                    )}>
                      {rec.Type}
                    </span>
                  </div>
                  
                  <p className="text-[15px] font-bold text-[var(--text-heading)] leading-tight">
                    {rec.Item}
                  </p>
                  
                  <div className="flex justify-between items-end mt-1">
                    <span className="px-2 py-1 rounded bg-bg-elevated border border-border-subtle text-[10px] uppercase font-bold tracking-tight text-[var(--text-main)]">
                      {rec.Category}
                    </span>
                    <span className={cn(
                      "text-lg font-mono font-bold leading-none",
                      rec.Type === 'spend' ? "text-danger" : "text-accent-secondary"
                    )}>
                      {rec.Type === 'spend' ? "-" : ""}{formatCurrency(rec.Amount)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop View: Regular Table */}
          <div className="hidden md:block overflow-auto max-h-[700px] border border-border-subtle rounded-2xl bg-bg-surface/5 custom-scrollbar relative">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-30">
                <tr className="border-b border-border-subtle bg-bg-deep shadow-sm">
                  <th 
                    onClick={() => handleSort('Date')}
                    className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-60 cursor-pointer hover:text-accent-primary hover:opacity-100 transition-all group"
                  >
                    <div className="flex items-center">
                      Date <SortIcon column="Date" />
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('Item')}
                    className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-60 cursor-pointer hover:text-accent-primary hover:opacity-100 transition-all"
                  >
                    <div className="flex items-center">
                      Description <SortIcon column="Item" />
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('Category')}
                    className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-60 cursor-pointer hover:text-accent-primary hover:opacity-100 transition-all"
                  >
                    <div className="flex items-center">
                      Category <SortIcon column="Category" />
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('Type')}
                    className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-60 cursor-pointer hover:text-accent-primary hover:opacity-100 transition-all"
                  >
                    <div className="flex items-center">
                      Type <SortIcon column="Type" />
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('Amount')}
                    className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-60 text-right cursor-pointer hover:text-accent-primary hover:opacity-100 transition-all"
                  >
                    <div className="flex items-center justify-end">
                      Amount <SortIcon column="Amount" />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/40">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-[var(--text-main)] italic opacity-60">
                      No records match the current filters
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((rec: any, i: number) => (
                    <tr key={i} className="hover:bg-bg-elevated/30 transition-colors">
                      <td className="px-6 py-4 text-[13px] font-mono text-[var(--text-main)]">
                        {formatDate(rec.Date)}
                      </td>
                      <td className="px-6 py-4 text-[14px] font-bold text-[var(--text-heading)]">
                        {rec.Item}
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2.5 py-1 rounded-md bg-bg-elevated border border-border-subtle text-[11px] uppercase font-bold tracking-tight text-[var(--text-main)]">
                          {rec.Category}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={cn(
                          "px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-widest",
                          rec.Type === 'budget' ? "bg-accent-secondary/10 text-accent-secondary" : "bg-danger/10 text-danger"
                        )}>
                          {rec.Type}
                        </span>
                      </td>
                      <td className={cn(
                        "px-6 py-4 text-right font-mono font-bold text-[14px]",
                        rec.Type === 'spend' ? "text-danger" : "text-accent-secondary"
                      )}>
                        {rec.Type === 'spend' ? "-" : ""}{formatCurrency(rec.Amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
});

const ItemAnalysis = memo(({ 
  records, itemOptions, monthOptions, yearOptions
}: any) => {
  const [selectedItem, setSelectedItem] = useState(itemOptions[0] || '');
  const monthOrder = useMemo(() => ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], []);

  const itemTrendData = useMemo(() => {
    if (!selectedItem) return [];
    
    // Get all records for this item, sorted by date
    const itemRecords = records.filter((r: any) => r.Item === selectedItem);
    
    // Create a time series by finding all unique Year-Month combinations in the records
    const timePoints: {month: string, year: string}[] = [];
    yearOptions.forEach((y: string) => {
      monthOrder.forEach((m: string) => {
        if (records.some((r: any) => r.Month === m && r.Year === y)) {
          timePoints.push({ month: m, year: y });
        }
      });
    });

    return timePoints.map(({month, year}) => {
      const pointRecords = itemRecords.filter((r: any) => r.Month === month && r.Year === year);
      const budget = pointRecords.filter((r: any) => r.Type === 'budget').reduce((s: number, r: any) => s + r.Amount, 0);
      const actual = pointRecords.filter((r: any) => r.Type === 'spend').reduce((s: number, r: any) => s + r.Amount, 0);
      return {
        name: `${month.substring(0, 3)} ${year.substring(2)}`,
        budget,
        actual,
        variance: actual - budget,
        month,
        year
      };
    }).filter(d => d.budget > 0 || d.actual > 0);
  }, [records, selectedItem, itemOptions, monthOrder, yearOptions]);

  const stats = useMemo(() => {
    if (itemTrendData.length === 0) return null;
    const totalActual = itemTrendData.reduce((s, d) => s + d.actual, 0);
    const totalBudget = itemTrendData.reduce((s, d) => s + d.budget, 0);
    const maxActual = Math.max(...itemTrendData.map(d => d.actual));
    const avgActual = totalActual / itemTrendData.length;
    
    return { totalActual, totalBudget, maxActual, avgActual };
  }, [itemTrendData]);

  const allItemsSummary = useMemo(() => {
    const summary: Record<string, number> = {};
    let globalTotal = 0;
    
    records.forEach((r: any) => {
      if (r.Type === 'spend') {
        summary[r.Item] = (summary[r.Item] || 0) + r.Amount;
        globalTotal += r.Amount;
      }
    });

    return Object.entries(summary)
      .map(([name, amount]) => ({
        name,
        amount,
        percentage: (amount / (globalTotal || 1)) * 100
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [records]);

  return (
    <div className="space-y-8 pb-20">
      {/* Item Selector & Overview */}
      <div className="bg-bg-surface p-8 rounded-2xl border border-border-subtle shadow-[var(--card-shadow)]">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-10">
          <div className="flex-1 w-full md:w-auto">
            <label className="text-[10px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-60 mb-2 block">Analyze Individual Expense Tracking</label>
            <div className="relative group max-w-md">
              <select 
                value={selectedItem} 
                onChange={(e) => setSelectedItem(e.target.value)}
                className="w-full bg-bg-elevated border border-border-subtle rounded-xl px-4 py-4 text-[15px] font-bold text-[var(--text-heading)] focus:ring-2 focus:ring-accent-primary/20 appearance-none transition-all cursor-pointer group-hover:border-accent-primary/40"
              >
                {itemOptions.map((item: string) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--text-main)]">
                <ChevronDown size={18} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 w-full md:w-auto">
             <div className="p-4 bg-bg-elevated rounded-xl border border-border-subtle">
                <p className="text-[9px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-50 mb-1">Total Spent</p>
                <p className="text-lg font-bold text-[var(--text-heading)]">{formatCurrency(stats?.totalActual || 0)}</p>
             </div>
             <div className="p-4 bg-bg-elevated rounded-xl border border-border-subtle">
                <p className="text-[9px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-50 mb-1">Avg. Monthly</p>
                <p className="text-lg font-bold text-[var(--text-heading)]">{formatCurrency(stats?.avgActual || 0)}</p>
             </div>
             <div className="hidden md:block p-4 bg-accent-primary/5 rounded-xl border border-accent-primary/20">
                <p className="text-[9px] font-black uppercase tracking-widest text-accent-primary mb-1">Overall Variance</p>
                <p className={cn(
                  "text-lg font-bold",
                  (stats?.totalActual || 0) > (stats?.totalBudget || 0) ? "text-danger" : "text-accent-primary"
                )}>
                  {formatCurrency((stats?.totalActual || 0) - (stats?.totalBudget || 0))}
                </p>
             </div>
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 h-auto lg:h-[500px]">
          <div className="lg:col-span-2 bg-bg-elevated/20 p-6 rounded-xl border border-border-subtle/50 flex flex-col h-[500px] lg:h-full">
            <h3 className="text-[11px] font-bold text-[var(--text-main)] uppercase tracking-[0.2em] mb-6">Historical Trajectory</h3>
            <div className="flex-1 w-full min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={itemTrendData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" opacity={0.3} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--text-main)', fontSize: 10 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--text-main)', fontSize: 10 }} tickFormatter={(v) => `\u20A6${v/1000}k`} />
                  <Tooltip 
                    cursor={{fill: 'var(--bg-elevated)', opacity: 0.4}}
                    formatter={(value: number) => formatCurrency(value)}
                    contentStyle={{ backgroundColor: 'var(--tooltip-bg)', borderRadius: '12px', border: '1px solid var(--border-subtle)', color: 'var(--text-heading)' }}
                  />
                  <Bar dataKey="actual" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="budget" fill="#3b82f6" radius={[4, 4, 0, 0]} opacity={0.4} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex justify-center gap-6 mt-6 pt-2 border-t border-border-subtle/20">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-[#10b981]" />
                <span className="text-[11px] font-bold text-[var(--text-main)]">Actual Spend</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-[#3b82f6] opacity-40" />
                <span className="text-[11px] font-bold text-[var(--text-main)]">Budget Target</span>
              </div>
            </div>
          </div>

          <div className="bg-bg-elevated/20 p-6 rounded-xl border border-border-subtle/50 flex flex-col h-[500px] lg:h-full overflow-hidden">
            <h3 className="text-[11px] font-bold text-[var(--text-main)] uppercase tracking-[0.2em] mb-6">Monthly Breakdown</h3>
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 -mr-2">
              <div className="space-y-4">
                {itemTrendData.map((d, i) => (
                  <div key={i} className="flex justify-between items-center p-3 rounded-lg bg-bg-surface/50 border border-border-subtle hover:border-accent-primary/30 transition-all group">
                    <div>
                      <p className="text-[13px] font-bold text-[var(--text-heading)]">{d.month} {d.year}</p>
                      <p className="text-[11px] text-[var(--text-main)] opacity-50 mt-0.5">Budget: {formatCurrency(d.budget)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[14px] font-mono font-bold text-[var(--text-heading)]">{formatCurrency(d.actual)}</p>
                      <p className={cn(
                        "text-[10px] font-bold px-1.5 py-0.5 rounded ml-auto w-fit mt-1",
                        d.variance > 0 ? "bg-danger/10 text-danger" : "bg-accent-primary/10 text-accent-primary"
                      )}>
                        {d.variance > 0 ? "+" : ""}{formatPercent((d.variance / (d.budget || 1)) * 100)}
                      </p>
                    </div>
                  </div>
                )).reverse()}
                {itemTrendData.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center py-10 opacity-40">
                    <AlertCircle size={32} className="mb-2" />
                    <p className="text-[12px] font-bold text-center">No historical data found for this item.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Items Masterlist */}
      <div className="bg-bg-surface p-8 rounded-2xl border border-border-subtle shadow-[var(--card-shadow)]">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <h3 className="text-xl font-bold text-[var(--text-heading)]">Itemized Expenditure Masterlist</h3>
            <p className="text-[13px] text-[var(--text-main)] opacity-60">Comparative audit of all identified spending items across recorded history.</p>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 bg-bg-elevated rounded-lg border border-border-subtle">
            <Activity size={12} className="text-accent-primary" />
            <span className="text-[10px] font-black uppercase text-[var(--text-main)] tracking-widest">{allItemsSummary.length} Total Items</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {allItemsSummary.map((item, idx) => (
            <button 
              key={idx}
              onClick={() => setSelectedItem(item.name)}
              className={cn(
                "flex justify-between items-center p-4 rounded-xl border transition-all text-left group",
                selectedItem === item.name 
                  ? "bg-accent-primary/5 border-accent-primary ring-1 ring-accent-primary/20" 
                  : "bg-bg-elevated/40 border-border-subtle hover:border-accent-primary/40"
              )}
            >
              <div className="flex-1 min-w-0 pr-4">
                <p className={cn(
                  "text-[14px] font-bold truncate",
                  selectedItem === item.name ? "text-accent-primary" : "text-[var(--text-heading)]"
                )}>{item.name}</p>
                <p className="text-[10px] font-medium text-[var(--text-main)] opacity-50 mt-0.5">{formatPercent(item.percentage)} of total wallet</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[15px] font-mono font-bold text-[var(--text-heading)]">{formatCurrency(item.amount)}</p>
                <div className="w-16 h-1 bg-bg-surface rounded-full mt-2 overflow-hidden">
                   <div 
                     className="h-full bg-accent-primary transition-all duration-500 ease-out" 
                     style={{ width: `${Math.min(item.percentage * 5, 100)}%` }} 
                   />
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Comparative Insight Card */}
      <div className="bg-gradient-to-br from-accent-primary/10 to-transparent p-8 rounded-2xl border border-accent-primary/10 shadow-lg">
         <div className="flex flex-col md:flex-row items-center gap-8">
            <div className="w-16 h-16 rounded-2xl bg-accent-primary text-white flex items-center justify-center shadow-2xl shadow-accent-primary/30 shrink-0">
               <TrendingUp size={32} />
            </div>
            <div>
               <h3 className="text-xl font-bold text-[var(--text-heading)] mb-2">Item Performance Outlook</h3>
               <p className="text-[14px] text-[var(--text-main)] leading-relaxed max-w-3xl">
                 Based on the last {itemTrendData.length} records, you spend an average of 
                 <span className="font-bold text-accent-primary mx-1">{formatCurrency(stats?.avgActual || 0)}</span> 
                 per month on {selectedItem}. Your most expensive period was 
                 <span className="font-bold text-danger mx-1">{itemTrendData.sort((a,b) => b.actual - a.actual)[0]?.month || 'N/A'}</span>.
                 { (stats?.totalActual || 0) > (stats?.totalBudget || 0) ? 
                   " You are currently trending OVER planned allocations for this specific item. Consider adjusting your monthly baseline." : 
                   " You are managing this expense effectively within regulated limits."
                 }
               </p>
            </div>
         </div>
      </div>
    </div>
  );
});

function MultiSelect({ label, options, selected, onChange, compact = false }: { 
  label: string, 
  options: string[], 
  selected: string[], 
  onChange: (val: string[]) => void,
  compact?: boolean
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleOption = (option: string) => {
    if (selected.includes(option)) {
      onChange(selected.filter(i => i !== option));
    } else {
      onChange([...selected, option]);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "flex items-center gap-2 px-3 py-2 bg-bg-elevated border rounded-xl transition-all duration-300 text-left shrink-0",
          isOpen ? "border-accent-primary ring-2 ring-accent-primary/10" : "border-border-subtle",
          selected.length > 0 ? "bg-accent-primary/5" : "",
          compact ? "min-w-[100px]" : "min-w-[140px]"
        )}
      >
        <div className="flex-1 overflow-hidden">
          <p className="text-[8px] text-[var(--text-main)] uppercase font-black tracking-widest mb-0.5">{label}</p>
          <p className="text-[12px] font-bold text-[var(--text-heading)] truncate">
            {selected.length === 0 ? `All` : selected.length === 1 ? selected[0] : `${selected.length}`}
          </p>
        </div>
        <ChevronDown size={12} className={cn("text-[var(--text-main)] transition-transform shrink-0", isOpen && "rotate-180")} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="absolute top-full left-0 mt-2 w-[240px] bg-bg-elevated border border-border-subtle rounded-xl shadow-2xl z-50 py-2 max-h-[300px] overflow-y-auto custom-scrollbar"
          >
            {options.length === 0 ? (
              <div className="px-4 py-3 text-[12px] text-[var(--text-main)] italic">No options available</div>
            ) : (
              <>
                <button
                  onClick={() => {
                    if (selected.length === options.length) {
                      onChange([]);
                    } else {
                      onChange([...options]);
                    }
                  }}
                  className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-bg-surface transition-colors group border-b border-border-subtle/30"
                >
                  <span className="text-[13px] font-black uppercase tracking-widest text-accent-primary">
                    {selected.length === options.length ? 'Deselect All' : 'Select All'}
                  </span>
                  <div className={cn(
                    "w-4 h-4 rounded border flex items-center justify-center transition-all",
                    selected.length === options.length ? "bg-accent-primary border-accent-primary" : "border-border-subtle group-hover:border-accent-primary/50"
                  )}>
                    {selected.length === options.length && <Check size={10} className="text-white" />}
                  </div>
                </button>
                {options.map((option) => (
                  <button
                    key={option}
                    onClick={() => toggleOption(option)}
                    className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-bg-surface transition-colors group"
                  >
                    <span className={cn(
                      "text-[13px] transition-colors",
                      selected.includes(option) ? "text-accent-primary font-bold" : "text-[var(--text-main)] group-hover:text-[var(--text-heading)]"
                    )}>
                      {option}
                    </span>
                    {selected.includes(option) && <Check size={14} className="text-accent-primary" />}
                  </button>
                ))}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const NairaIcon = ({ size = 20, className = "" }: { size?: number, className?: string }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round" 
    className={className}
  >
    <path d="M6 19L6 5L18 19L18 5" />
    <path d="M4 11H20" />
    <path d="M4 15H20" />
  </svg>
);

const NavIcon = memo(({ icon, title, active = false, onClick }: { icon: ReactNode, title?: string, active?: boolean, onClick?: () => void }) => {
  return (
    <div 
      className={cn(
        "p-3 rounded-xl transition-all duration-300 cursor-pointer hover:bg-bg-elevated hover:text-accent-primary",
        active ? "bg-accent-primary/10 text-accent-primary" : "text-[var(--text-main)]"
      )} 
      onClick={onClick}
      title={title}
    >
      {icon}
    </div>
  );
});

const SummaryCard = memo(({ title, value, icon, accentColor, progress, isLiquidity, surplus }: { 
  title: string, 
  value: string, 
  icon: ReactNode, 
  accentColor: string,
  progress?: number,
  isLiquidity?: boolean,
  surplus?: number
}) => {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4, borderColor: 'rgba(255,255,255,0.1)' }}
      className="bg-bg-surface border border-border-subtle rounded-2xl p-7 relative overflow-hidden group transition-all duration-300 flex flex-col h-full shadow-[var(--card-shadow)]"
    >
      <div className={cn(
        "absolute -top-4 -right-4 w-24 h-24 rounded-full blur-3xl opacity-0 group-hover:opacity-10 transition-opacity",
        accentColor
      )}></div>
      
      <div className="flex justify-between items-start mb-6 shrink-0">
        <div className={cn("p-3 rounded-xl", accentColor)}>
          {icon}
        </div>
      </div>
      
      <div className="shrink-0 mb-6">
        <p className="text-[11px] text-[var(--text-main)] uppercase font-black tracking-[0.2em] mb-2">{title}</p>
        <p className={cn(
          "text-3xl font-light",
          isLiquidity ? "text-accent-primary" : "text-[var(--text-heading)]"
        )}>{value}</p>
      </div>

      <div className="flex-1" />

      {progress !== undefined && (
        <div className="mt-2 shrink-0">
          <div className="w-full bg-bg-elevated h-1 rounded-full overflow-hidden">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(progress, 100)}%` }}
              transition={{ duration: 1, ease: "easeOut" }}
              className="bg-accent-primary h-full rounded-full"
            ></motion.div>
          </div>
          <div className="flex justify-between mt-2">
             <span className="text-[11px] text-[var(--text-main)] font-bold uppercase tracking-tight">Utilized</span>
             <span className="text-[11px] text-[var(--text-heading)] font-mono tracking-tight opacity-60">{progress.toFixed(1)}%</span>
          </div>
        </div>
      )}

      {isLiquidity && (
        <div className="mt-2 shrink-0">
           <p className="text-[11px] text-[var(--text-main)] font-bold uppercase tracking-widest flex items-center gap-1.5 pt-2">
             Dynamic Surplus: <span className="text-[var(--text-heading)] font-mono">{formatCurrency(surplus || 0)}</span>
           </p>
        </div>
      )}
    </motion.div>
  );
});

const TrendsAnalysis = memo(({ 
  records, monthOptions, yearOptions, categoryOptions
}: any) => {
  const [selectedYear, setSelectedYear] = useState(yearOptions[0] || '');
  const [compareMode, setCompareMode] = useState<'monthly' | 'yearly'>('monthly');
  const [p1Month, setP1Month] = useState(monthOptions[0] || '');
  const [p2Month, setP2Month] = useState(monthOptions[1] || '');
  const [p1Year, setP1Year] = useState(yearOptions[0] || '');
  const [p2Year, setP2Year] = useState(yearOptions[1] || '');

  // Trend Data Calculation (Monthly for selected year)
  const monthOrder = useMemo(() => ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], []);
  
  const trendsData = useMemo(() => {
    return monthOrder.map((m: string) => {
      const monthRecords = records.filter((r: any) => r.Month === m && r.Year === selectedYear);
      const budget = monthRecords.filter((r: any) => r.Type === 'budget').reduce((s: number, r: any) => s + r.Amount, 0);
      const spend = monthRecords.filter((r: any) => r.Type === 'spend').reduce((s: number, r: any) => s + r.Amount, 0);
      return { name: m.substring(0, 3), budget, spend, fullMonth: m };
    }).filter(d => d.budget > 0 || d.spend > 0);
  }, [records, selectedYear, monthOrder]);

  // Comparison Logic
  const getPeriodData = useCallback((month: string, year: string) => {
    const periodRecords = records.filter((r: any) => 
      (compareMode === 'monthly' ? r.Month === month : true) && 
      r.Year === year
    );
    const budget = periodRecords.filter((r: any) => r.Type === 'budget').reduce((s: number, r: any) => s + r.Amount, 0);
    const spend = periodRecords.filter((r: any) => r.Type === 'spend').reduce((s: number, r: any) => s + r.Amount, 0);
    
    // Group by category
    const catMap: Record<string, number> = {};
    periodRecords.forEach((r: any) => {
      if (r.Type === 'spend') {
        catMap[r.Category] = (catMap[r.Category] || 0) + r.Amount;
      }
    });

    return { budget, spend, catMap };
  }, [records, compareMode]);

  const p1 = useMemo(() => getPeriodData(p1Month, p1Year), [getPeriodData, p1Month, p1Year]);
  const p2 = useMemo(() => getPeriodData(p2Month, p2Year), [getPeriodData, p2Month, p2Year]);

  const diffSpend = p1.spend - p2.spend;
  const diffPercent = p2.spend > 0 ? (diffSpend / p2.spend) * 100 : 0;

  return (
    <>
      {/* Main Trends View */}
      <div className="grid grid-cols-12 gap-8 mb-10">
        <div className="col-span-12 lg:col-span-8 bg-bg-surface p-8 rounded-2xl border border-border-subtle shadow-[var(--card-shadow)]">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
            <h2 className="text-[13px] font-bold text-[var(--text-main)] uppercase tracking-[0.2em]">Spend Velocity - {selectedYear}</h2>
            <div className="flex gap-2">
              {yearOptions.map((y: string) => (
                <button 
                  key={y}
                  onClick={() => setSelectedYear(y)}
                  className={cn(
                    "px-3 py-1 rounded-lg text-[11px] font-bold transition-all border",
                    selectedYear === y ? "bg-accent-primary text-white border-accent-primary" : "bg-bg-elevated text-[var(--text-main)] border-border-subtle"
                  )}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>
          <div className="h-[350px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendsData}>
                <defs>
                  <linearGradient id="colorSpend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" opacity={0.5} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--text-main)', fontSize: 11 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--text-main)', fontSize: 11 }} tickFormatter={(v) => `\u20A6${v/1000}k`} />
                <Tooltip 
                  formatter={(value: number) => formatCurrency(value)}
                  contentStyle={{ backgroundColor: 'var(--tooltip-bg)', borderRadius: '12px', border: '1px solid var(--border-subtle)', color: 'var(--text-heading)' }}
                />
                <Area type="monotone" dataKey="spend" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorSpend)" />
                <Line type="monotone" dataKey="budget" stroke="#3b82f6" strokeWidth={2} strokeDasharray="5 5" dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="col-span-12 lg:col-span-4 bg-bg-surface p-8 rounded-2xl border border-border-subtle shadow-[var(--card-shadow)] flex flex-col">
          <h2 className="text-[13px] font-bold text-[var(--text-main)] uppercase tracking-[0.2em] mb-8 text-center sm:text-left">Key Highlights</h2>
          <div className="space-y-6 flex-1">
            <div className="p-5 rounded-xl bg-bg-elevated border border-border-subtle">
              <p className="text-[10px] text-[var(--text-main)] uppercase font-black tracking-widest mb-1 opacity-60">Peak Spending Month</p>
              {(() => {
                const max = [...trendsData].sort((a,b) => b.spend - a.spend)[0];
                return (
                  <div>
                    <p className="text-xl font-bold text-[var(--text-heading)]">{max?.fullMonth} {selectedYear}</p>
                    <p className="text-[13px] text-danger font-mono font-bold mt-1">{formatCurrency(max?.spend || 0)}</p>
                  </div>
                );
              })()}
            </div>
            <div className="p-5 rounded-xl bg-bg-elevated border border-border-subtle">
              <p className="text-[10px] text-[var(--text-main)] uppercase font-black tracking-widest mb-1 opacity-60">Annual Total Spend</p>
              <p className="text-xl font-bold text-[var(--text-heading)]">{formatCurrency(trendsData.reduce((s,m) => s + m.spend, 0))}</p>
              <p className="text-[12px] text-accent-primary font-bold mt-1">Budget: {formatCurrency(trendsData.reduce((s,m) => s + m.budget, 0))}</p>
            </div>
            <div className="p-5 rounded-xl bg-accent-primary/5 border border-accent-primary/20">
               <div className="flex items-center gap-2 mb-2">
                 <Activity size={14} className="text-accent-primary" />
                 <span className="text-[10px] font-black uppercase tracking-widest text-accent-primary">Trend Outlook</span>
               </div>
               <p className="text-[13px] leading-relaxed text-[var(--text-main)]">
                 Your spending in {selectedYear} shows a {trendsData[trendsData.length-1]?.spend > trendsData[0]?.spend ? 'upward' : 'downward'} trajectory relative to initial months.
               </p>
            </div>
          </div>
        </div>
      </div>

      {/* Period Comparison Section */}
      <div className="bg-bg-surface/30 p-8 rounded-2xl border border-border-subtle shadow-[var(--card-shadow)] mb-12">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 gap-6">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-heading)] mb-1">Comparative Analytics</h2>
            <p className="text-[13px] text-[var(--text-main)]">Evaluate financial delta between different engagement cycles</p>
          </div>
          <div className="flex bg-bg-elevated p-1 rounded-xl border border-border-subtle overflow-hidden">
             <button 
               onClick={() => setCompareMode('monthly')}
               className={cn("px-4 py-2 text-[11px] font-bold uppercase tracking-wider rounded-lg transition-all", compareMode === 'monthly' ? "bg-accent-primary text-white shadow-lg shadow-accent-primary/20" : "text-[var(--text-main)] hover:bg-white/5")}
             >Monthly</button>
             <button 
               onClick={() => setCompareMode('yearly')}
               className={cn("px-4 py-2 text-[11px] font-bold uppercase tracking-wider rounded-lg transition-all", compareMode === 'yearly' ? "bg-accent-primary text-white shadow-lg shadow-accent-primary/20" : "text-[var(--text-main)] hover:bg-white/5")}
             >Yearly</button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          {/* Comparison Controls */}
          <div className="space-y-10">
            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-4">
                <label className="text-[10px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-60">Primary Period</label>
                <div className="space-y-2">
                  {compareMode === 'monthly' && (
                    <select value={p1Month} onChange={(e) => setP1Month(e.target.value)} className="w-full bg-bg-elevated border border-border-subtle rounded-xl px-4 py-3 text-[14px] font-bold focus:ring-2 focus:ring-accent-primary/20 focus:outline-none">
                      {monthOptions.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  )}
                  <select value={p1Year} onChange={(e) => setP1Year(e.target.value)} className="w-full bg-bg-elevated border border-border-subtle rounded-xl px-4 py-3 text-[14px] font-bold focus:ring-2 focus:ring-accent-primary/20 focus:outline-none">
                    {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </div>
              <div className="space-y-4">
                <label className="text-[10px] font-black uppercase tracking-widest text-[var(--text-main)] opacity-60">Baseline Period</label>
                <div className="space-y-2">
                  {compareMode === 'monthly' && (
                    <select value={p2Month} onChange={(e) => setP2Month(e.target.value)} className="w-full bg-bg-elevated border border-border-subtle rounded-xl px-4 py-3 text-[14px] font-bold focus:ring-2 focus:ring-accent-primary/20 focus:outline-none">
                      {monthOptions.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  )}
                  <select value={p2Year} onChange={(e) => setP2Year(e.target.value)} className="w-full bg-bg-elevated border border-border-subtle rounded-xl px-4 py-3 text-[14px] font-bold focus:ring-2 focus:ring-accent-primary/20 focus:outline-none">
                    {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </div>
            </div>

            <div className="bg-bg-elevated p-8 rounded-2xl border border-border-subtle">
              <div className="flex justify-between items-center mb-6">
                <span className="text-[13px] font-bold text-[var(--text-heading)]">Expenditure Delta</span>
                <span className={cn(
                  "px-3 py-1 rounded-lg text-[11px] font-black uppercase tracking-widest",
                  diffSpend > 0 ? "bg-danger/10 text-danger" : "bg-accent-primary/10 text-accent-primary"
                )}>
                  {diffSpend > 0 ? "Increase" : "Savings"}
                </span>
              </div>
              <div className="flex flex-col items-center py-4">
                <span className={cn(
                  "text-5xl font-mono font-bold tracking-tighter mb-2",
                  diffSpend > 0 ? "text-danger" : "text-accent-primary"
                )}>
                  {diffPercent > 0 ? "+" : ""}{diffPercent.toFixed(1)}%
                </span>
                <span className="text-[var(--text-main)] text-[14px] opacity-60 font-medium">
                  {formatCurrency(Math.abs(diffSpend))} {diffSpend > 0 ? "more" : "less"} than baseline
                </span>
              </div>
            </div>
          </div>

          {/* Comparison Table/List */}
          <div className="bg-bg-elevated/30 rounded-2xl border border-border-subtle overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-border-subtle bg-bg-elevated/50 flex justify-between">
               <span className="text-[11px] font-black uppercase tracking-widest text-[var(--text-main)]">Category Comparison</span>
               <span className="text-[11px] font-black uppercase tracking-widest text-[var(--text-main)]">Delta</span>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar p-6">
              <div className="space-y-6">
                {categoryOptions.map(cat => {
                  const s1 = p1.catMap[cat] || 0;
                  const s2 = p2.catMap[cat] || 0;
                  const diff = s1 - s2;
                  if (s1 === 0 && s2 === 0) return null;
                  
                  return (
                    <div key={cat} className="flex justify-between items-center group">
                      <div className="min-w-0 flex-1 pr-4">
                        <p className="text-[14px] font-bold text-[var(--text-heading)] group-hover:text-accent-primary transition-colors truncate">{cat}</p>
                        <p className="text-[11px] text-[var(--text-main)] opacity-50 mt-0.5">
                          {formatCurrency(s1)} vs {formatCurrency(s2)}
                        </p>
                      </div>
                      <span className={cn(
                        "text-[13px] font-mono font-bold shrink-0",
                        diff > 0 ? "text-danger" : diff < 0 ? "text-accent-primary" : "text-[var(--text-main)]"
                      )}>
                        {diff > 0 ? "+" : ""}{formatCurrency(diff)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
});