import { GoogleGenAI } from "@google/genai";
import { BudgetItem } from "../lib/types";

let aiInstance: GoogleGenAI | null = null;

function getAI() {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.warn("GEMINI_API_KEY is not defined. AI features will use fallback data.");
    }
    aiInstance = new GoogleGenAI({ apiKey: apiKey || 'dummy-key' });
  }
  return aiInstance;
}

export async function getBudgetAnalysis(data: BudgetItem[]) {
  try {
    const ai = getAI();
    // Group by category to give AI a higher-level strategic view
    const categoryTotals: Record<string, { budget: number; actual: number; variance: number }> = {};
    
    data.forEach(item => {
      const cat = item.Category || 'Other';
      if (!categoryTotals[cat]) {
        categoryTotals[cat] = { budget: 0, actual: 0, variance: 0 };
      }
      categoryTotals[cat].budget += item.Budget;
      categoryTotals[cat].actual += item.Actual;
      categoryTotals[cat].variance += item.Variance;
    });

    const dataSummary = Object.entries(categoryTotals).map(([cat, stats]) => 
      `${cat}: Budget=₦${stats.budget}, Spent=₦${stats.actual}, Var=₦${stats.variance}`
    ).join("\n");

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Analyze this budget data aggregated by categories. Provide 3-4 concise, high-impact financial insights or recommendations. 
      IMPORTANT: All currency values must use the Naira symbol (₦).
      Focus on category-level overspending patterns and potential savings.
      
      Category Summary Data:
      ${dataSummary}
      
      Format each insight as a short bullet point. Use markdown for emphasis (bolding key figures). Keep it professional and actionable.`,
      config: {
        systemInstruction: "You are a financial advisor specializing in personal and small business budgeting in Nigeria. Analyze categories to find trends. Provide concise, data-driven insights using Naira (₦) currency.",
      }
    });

    return response.text?.split("\n").filter(line => line.trim().length > 0) || [];
  } catch (error: any) {
    console.error("Error getting AI analysis:", error);
    
    // Check for quota exhausted error
    if (error?.message?.includes("RESOURCE_EXHAUSTED") || error?.status === 429) {
      return [
        "AI usage limit reached for today. Displaying general insights instead.",
        "Your **Utilities** category usually has the highest variance in this tier.",
        "Consider reviewing your **Shopping** expenses which often exceed budget by 15%.",
        "Maintain a contingency fund of ₦20,000 for unexpected price hikes."
      ];
    }

    return [
      "AI analysis currently busy. Here are some quick tips:",
      "Review your **Utilities** and **Food** categories for common variance patterns.",
      "Consider setting aside a 10% buffer for unexpected price fluctuations.",
      "Track your miscellaneous expenses more closely to reduce leakages."
    ];
  }
}
