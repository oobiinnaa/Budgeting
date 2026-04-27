# Budget Tracker

A sophisticated budget tracking dashboard with real-time insights, automated projections, and AI-powered financial summaries.

## Features

- **Dashboard Overview**: Financial health summary at a glance.
- **Item Management**: Detailed tracking of budget items.
- **Comparison & History**: Historical trajectories and trend analysis.
- **AI Financial Advisor**: Get insights from your spending patterns using Gemini AI.
- **Multi-currency Support**: Configured for Nigerian Naira (₦).
- **Responsive Design**: Works on Desktop and Mobile.

## Setup & Local Development

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Environment Variables**:
   Copy `.env.example` to `.env` and provide your `GEMINI_API_KEY`.
   ```bash
   cp .env.example .env
   ```

3. **Start Development Server**:
   ```bash
   npm run dev
   ```

4. **Build for Production**:
   ```bash
   npm run build
   ```

## Tech Stack

- **Framework**: React 18+ with Vite
- **Styling**: Tailwind CSS
- **Animations**: motion
- **Charts**: Recharts
- **Icons**: Lucide React
- **AI**: Google Gemini API (@google/genai)
