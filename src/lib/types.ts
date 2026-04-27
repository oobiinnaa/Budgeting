export interface BudgetItem {
  Item: string;
  Category?: string;
  Budget: number;
  Actual: number;
  Variance: number;
  VariancePercent: number;
  Month?: string;
  Year?: string;
  Date?: string;
}

export interface BudgetSummary {
  totalBudget: number;
  totalActual: number;
  totalVariance: number;
  averageVariance: number;
  pacing?: {
    daysInMonth: number;
    currentDay: number;
    dailyBudget: number;
    targetSpend: number;
    actualTillToday: number;
    pacingVariance: number;
    pacingPercent: number;
    status: 'Over' | 'Under';
  } | null;
}
