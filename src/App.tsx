import { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { TrendingUp, TrendingDown, Wallet, Calendar, Zap, ShieldCheck, History, ArrowRight, DollarSign, Coins, X, Maximize2 } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Types ---
type MarketPhase = 'Bull' | 'Bear' | 'Sideways' | 'Crash' | 'Recovery';
type Volatility = 'Low' | 'Medium' | 'High' | 'Extreme';
type Asset = 'BTC' | 'ETH';
type InvestmentType = 'Buy Low' | 'Sell High' | null;

interface ActiveInvestment {
  type: InvestmentType;
  asset: Asset | null;
  amount: number;
  target: number;
  apr: number;
  offset?: number;
}

interface AutoTemplate {
  type: 'Buy Low' | 'Sell High';
  asset: Asset;
  offset: number;
}

interface PricePoint {
  day: number;
  BTC: number;
  ETH: number;
}

interface MarketState {
  day: number;
  phase: MarketPhase;
  phaseDaysRemaining: number;
  prices: { BTC: number; ETH: number };
  volatility: Volatility;
  priceHistory: PricePoint[];
}

interface WalletState {
  USDT: number;
  BTC: number;
  ETH: number;
  totalCostBTC: number;
  totalCostETH: number;
  totalCapitalGains: number;
  totalAprEarnings: number;
}

interface SettlementResult {
  type: InvestmentType;
  asset: Asset | null;
  amount: number;
  target: number;
  apr: number;
  isHit: boolean;
  principalReturn: number;
  interestReturn: number;
  currency: string;
}

interface LogEntry {
  day: number;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

// --- Constants ---
const STARTING_BTC = 65000;
const STARTING_ETH = 3500;
const DAILY_USDT_INCOME = 0.10;
const AUTO_EARN_USDT_APR = 0.10;
const AUTO_EARN_BTC_APR = 0.01;
const AUTO_EARN_ETH_APR = 0.02;

// --- Helper Functions ---
const formatCurrency = (val: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(val);
const formatCrypto = (val: number) => val.toFixed(8);

const getNextPhase = (current: MarketPhase): MarketPhase => {
  const roll = Math.random();
  switch (current) {
    case 'Bull':
      return roll < 0.8 ? 'Bear' : 'Sideways';
    case 'Bear':
      return roll < 0.7 ? 'Recovery' : (roll < 0.9 ? 'Crash' : 'Sideways');
    case 'Crash':
      return roll < 0.9 ? 'Recovery' : 'Sideways';
    case 'Recovery':
      return roll < 0.6 ? 'Bull' : (roll < 0.9 ? 'Sideways' : 'Bear');
    case 'Sideways':
      const phases: MarketPhase[] = ['Bull', 'Bear', 'Crash', 'Recovery'];
      return phases[Math.floor(Math.random() * phases.length)];
    default:
      return 'Sideways';
  }
};

const calculateNextPrice = (currentPrice: number, phase: MarketPhase, asset: Asset): { price: number; vol: Volatility } => {
  let changePercent = 0;
  let vol: Volatility = 'Low';

  // Realistic Target ranges for BTC and ETH
  const targets: Record<Asset, Record<MarketPhase, [number, number]>> = {
    BTC: {
      Bull: [80000, 320000],
      Bear: [25000, 55000],
      Crash: [15000, 30000],
      Recovery: [45000, 85000],
      Sideways: [currentPrice * 0.95, currentPrice * 1.05]
    },
    ETH: {
      Bull: [5000, 15000],
      Bear: [1200, 2800],
      Crash: [800, 1500],
      Recovery: [2500, 4500],
      Sideways: [currentPrice * 0.95, currentPrice * 1.05]
    }
  };

  const [minTarget, maxTarget] = targets[asset][phase];

  // Asset-specific base volatility (ETH is ~40% more volatile than BTC)
  // These values represent the range of the daily random noise
  const assetBaseVol = asset === 'BTC' ? 0.05 : 0.08; 
  const noise = (Math.random() - 0.5) * assetBaseVol;

  switch (phase) {
    case 'Bull':
      const bullRoll = Math.random();
      if (bullRoll < 0.15) {
        changePercent = -(Math.random() * 0.08) - 0.02; 
        vol = 'High';
      } else if (bullRoll < 0.35) {
        changePercent = -(Math.random() * 0.03); 
        vol = 'Medium';
      } else {
        changePercent = (Math.random() * 0.06) + 0.005;
        vol = 'High';
      }
      break;
    case 'Bear':
      const bearRoll = Math.random();
      if (bearRoll < 0.20) {
        changePercent = (Math.random() * 0.07) + 0.01;
        vol = 'High';
      } else {
        changePercent = -(Math.random() * 0.05) - 0.005;
        vol = 'Medium';
      }
      break;
    case 'Crash':
      changePercent = -(Math.random() * 0.15) - 0.05;
      vol = 'Extreme';
      break;
    case 'Recovery':
      changePercent = (Math.random() * 0.05) - 0.01;
      vol = 'Medium';
      break;
    case 'Sideways':
      changePercent = (Math.random() * 0.02) - 0.01;
      vol = 'Low';
      break;
  }

  // Add noise
  changePercent += noise;

  // Mean Reversion / Gravity
  if (currentPrice > maxTarget) {
    const deviation = (currentPrice - maxTarget) / maxTarget;
    const pull = Math.pow(deviation, 1.2) * 0.15;
    changePercent -= Math.min(0.12, pull); 
  } else if (currentPrice < minTarget) {
    const deviation = (minTarget - currentPrice) / minTarget;
    const pull = Math.pow(deviation, 1.2) * 0.1;
    changePercent += Math.min(0.08, pull);
  }

  changePercent += 0.0001;

  let nextPrice = currentPrice * (1 + changePercent);

  const floor = asset === 'BTC' ? 15000 : 800;
  if (nextPrice < floor) {
    nextPrice = floor * (1 + (Math.random() * 0.01));
  }

  return { price: nextPrice, vol };
};

const generateOptions = (asset: Asset, currentPrice: number, vol: Volatility) => {
  const assetMultiplier = asset === 'BTC' ? 1 : 1.4;
  const volMultiplier = vol === 'Low' ? 0.6 : vol === 'Medium' ? 1.0 : vol === 'High' ? 1.8 : 2.6;
  
  // Offsets: 0.5%, 1%, 2%
  const offsets = [0.005, 0.01, 0.02];
  // Base APRs tweaked to hit ~100 naturally, ~250-300 on spikes
  const baseAPRs = [110, 65, 28]; 
  
  // Generate random multipliers ONCE per call to completely preserve hierarchy
  const dailyNoise = 0.8 + Math.random() * 0.4;
  let spikeMultiplier = 1;
  if (Math.random() < 0.15) {
    spikeMultiplier = 1.5 + Math.random() * 1.2; 
  }

  // Calculate raw APRs keeping their strict mathematical ratios intact
  let finalAprs = baseAPRs.map(base => base * volMultiplier * assetMultiplier * dailyNoise * spikeMultiplier);
  
  // Cap strictly at 300% max. If the highest one exceeds, scale them ALL proportionately down
  const topApr = finalAprs[0];
  if (topApr > 300) {
    const scale = (297 + Math.random() * 3) / topApr;
    finalAprs = finalAprs.map(apr => apr * scale);
  }

  // Apply real-world minimums (Binance usually offers around 4-7% at the bare minimum)
  finalAprs = finalAprs.map(apr => Math.max(apr, 4.0));

  return {
    buyLow: offsets.map((off, i) => ({
      target: currentPrice * (1 - off),
      apr: finalAprs[i],
      offset: -off
    })),
    sellHigh: offsets.map((off, i) => ({
      target: currentPrice * (1 + off),
      apr: finalAprs[i],
      offset: off
    }))
  };
};

export default function App() {
  // --- State ---
  const [market, setMarket] = useState<MarketState>({
    day: 1,
    phase: 'Sideways',
    phaseDaysRemaining: 20,
    prices: { BTC: STARTING_BTC, ETH: STARTING_ETH },
    volatility: 'Low',
    priceHistory: [{ day: 1, BTC: STARTING_BTC, ETH: STARTING_ETH }],
  });

  const [wallet, setWallet] = useState<WalletState>({
    USDT: 0.10, // Day 1 income
    BTC: 0,
    ETH: 0,
    totalCostBTC: 0,
    totalCostETH: 0,
    totalCapitalGains: 0,
    totalAprEarnings: 0,
  });

  const [activeInvestment, setActiveInvestment] = useState<ActiveInvestment | null>(null);
  const [customAmount, setCustomAmount] = useState<string>('0.10');
  const [isMaxMode, setIsMaxMode] = useState<boolean>(false);
  const [isAutoMode, setIsAutoMode] = useState<boolean>(false);
  const [isAutoNextDay, setIsAutoNextDay] = useState<boolean>(false);
  const [autoTemplate, setAutoTemplate] = useState<AutoTemplate | null>(null);
  const [settlementResult, setSettlementResult] = useState<SettlementResult | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([
    { day: 1, message: "Welcome to Laliguras Crypto Simulator. You received $0.10 USDT income.", type: 'info' }
  ]);
  const [showChart, setShowChart] = useState<{ open: boolean; asset: Asset | 'Both' }>({ open: false, asset: 'BTC' });
  const scrollRef = useRef<HTMLDivElement>(null);

  // --- Game Actions ---
  const resetGame = () => {
    setMarket({
      day: 1,
      phase: 'Sideways',
      phaseDaysRemaining: 20,
      prices: { BTC: STARTING_BTC, ETH: STARTING_ETH },
      volatility: 'Low',
      priceHistory: [{ day: 1, BTC: STARTING_BTC, ETH: STARTING_ETH }],
    });
    setWallet({
      USDT: 0.10,
      BTC: 0,
      ETH: 0,
        totalCostBTC: 0,
      totalCostETH: 0,
      totalCapitalGains: 0,
      totalAprEarnings: 0,
    });
    setActiveInvestment(null);
    setSettlementResult(null);
    setIsMaxMode(false);
    setIsAutoMode(false);
    setIsAutoNextDay(false);
    setAutoTemplate(null);
    setLogs([{ day: 1, message: "Game reset. Welcome back to Day 1.", type: 'info' }]);
    setCustomAmount('0.10');
    setShowChart({ open: false, asset: 'BTC' });
  };

  const nextDay = () => {
    const nextDayNum = market.day + 1;
    let nextPhase = market.phase;
    let nextPhaseDays = market.phaseDaysRemaining - 1;
    let phaseShiftLog = "";

    if (nextPhaseDays <= 0) {
      nextPhase = getNextPhase(market.phase);
      // Longer phases for Bull/Bear (60-180 days), shorter for others (20-60 days)
      const minDays = (nextPhase === 'Bull' || nextPhase === 'Bear') ? 60 : 20;
      const maxDays = (nextPhase === 'Bull' || nextPhase === 'Bear') ? 180 : 60;
      nextPhaseDays = Math.floor(Math.random() * (maxDays - minDays) + minDays);
      phaseShiftLog = `Market shifted to ${nextPhase} phase!`;
    }

    const btcRes = calculateNextPrice(market.prices.BTC, nextPhase, 'BTC');
    const ethRes = calculateNextPrice(market.prices.ETH, nextPhase, 'ETH');

    const newPrices = { BTC: btcRes.price, ETH: ethRes.price };
    const newHistory = [...market.priceHistory, { day: nextDayNum, BTC: btcRes.price, ETH: ethRes.price }];
    const historyToKeep = newHistory.slice(-2000);

    // 1. Calculate Settlement
    let settlement: SettlementResult | null = null;
    if (activeInvestment) {
      const { type, asset, amount, target, apr } = activeInvestment;
      const dailyApr = apr / 100 / 365;
      const currentPrice = asset ? newPrices[asset] : 0;
      
      let isHit = false;
      if (type === 'Buy Low') isHit = currentPrice <= target;
      if (type === 'Sell High') isHit = currentPrice >= target;

      const principal = amount;
      const interest = amount * dailyApr;

      if (type === 'Buy Low') {
        if (isHit) {
          settlement = {
            type, asset, amount, target, apr, isHit,
            principalReturn: principal / target,
            interestReturn: interest / target,
            currency: asset as string
          };
        } else {
          settlement = {
            type, asset, amount, target, apr, isHit,
            principalReturn: principal,
            interestReturn: interest,
            currency: 'USDT'
          };
        }
      } else if (type === 'Sell High') {
        if (isHit) {
          settlement = {
            type, asset, amount, target, apr, isHit,
            principalReturn: principal * target,
            interestReturn: interest * target,
            currency: 'USDT'
          };
        } else {
          settlement = {
            type, asset, amount, target, apr, isHit,
            principalReturn: principal,
            interestReturn: interest,
            currency: asset as string
          };
        }
      }
    }

    // 2. Update Market
    setMarket({
      day: nextDayNum,
      phase: nextPhase,
      phaseDaysRemaining: nextPhaseDays,
      prices: newPrices,
      volatility: btcRes.vol,
      priceHistory: historyToKeep,
    });

    if (phaseShiftLog) addLog(phaseShiftLog, 'warning', nextDayNum);

    // 3. Update Wallet and Handle Auto-Invest in a single pass
    setWallet(prev => {
      let updated = { ...prev, USDT: prev.USDT + DAILY_USDT_INCOME };
      
      // Auto Earn Interest on IDLE balances
      const usdtInterest = updated.USDT * (AUTO_EARN_USDT_APR / 365);
      updated.USDT += usdtInterest;
      
      const btcInterest = updated.BTC * (AUTO_EARN_BTC_APR / 365);
      updated.BTC += btcInterest;
      
      const ethInterest = updated.ETH * (AUTO_EARN_ETH_APR / 365);
      updated.ETH += ethInterest;
      
      updated.totalAprEarnings += usdtInterest + (btcInterest * newPrices.BTC) + (ethInterest * newPrices.ETH);

      // Apply Settlement
      if (settlement) {
        const principal = settlement.principalReturn;
        const interest = settlement.interestReturn;
        const totalReturn = principal + interest;

        // Track APR Earnings
        updated.totalAprEarnings += interest;

        if (settlement.currency === 'USDT') {
          updated.USDT += totalReturn;
          
          // If we sold BTC/ETH for USDT (Sell High HIT)
          if (settlement.type === 'Sell High' && settlement.isHit) {
            const asset = settlement.asset as Asset;
            const assetKey = asset === 'BTC' ? 'totalCostBTC' : 'totalCostETH';
            const totalHeldBefore = updated[asset] + settlement.amount;
            
            if (totalHeldBefore > 0) {
              const avgCost = updated[assetKey] / totalHeldBefore;
              const costOfSold = avgCost * settlement.amount;
              const capitalGain = principal - costOfSold;
              
              updated.totalCapitalGains += capitalGain;
              updated[assetKey] -= costOfSold;
              updated[assetKey] = Math.max(0, updated[assetKey]);
            }
          }
        } else {
          const asset = settlement.currency as Asset;
          updated[asset] += totalReturn;
          // If we bought BTC/ETH with USDT (Buy Low HIT)
          if (settlement.type === 'Buy Low' && settlement.isHit) {
            const assetKey = asset === 'BTC' ? 'totalCostBTC' : 'totalCostETH';
            updated[assetKey] += settlement.amount;
          }
        }
      }

    // 4. Auto Re-invest Logic (using the 'updated' state)
    if (isAutoMode && autoTemplate) {
      const { type, asset, offset } = autoTemplate;
      const options = generateOptions(asset as Asset, asset === 'BTC' ? btcRes.price : ethRes.price, btcRes.vol);
      const pool = type === 'Buy Low' ? options.buyLow : options.sellHigh;
      const match = pool.find(o => Math.abs(o.offset - offset) < 0.0001);
      
      if (match) {
        const target = match.target;
        const apr = match.apr;
        let amount = isMaxMode 
          ? (type === 'Sell High' && asset ? updated[asset as Asset] : updated.USDT) 
          : parseFloat(customAmount);

        if (!isNaN(amount) && amount > 0) {
          if (type === 'Buy Low' && updated.USDT >= amount) {
            updated.USDT -= amount;
            setActiveInvestment({ type, asset, amount, target, apr, offset });
            addLog(`Auto-reinvested ${formatCurrency(amount)} into ${type} ${asset} at $${target.toLocaleString()} (${Math.abs(offset * 100).toFixed(1)}% offset).`, 'info', nextDayNum);
          } else if (type === 'Sell High' && asset && updated[asset as Asset] >= amount) {
            updated[asset as Asset] -= amount;
            setActiveInvestment({ type, asset, amount, target, apr, offset });
            addLog(`Auto-reinvested ${formatCrypto(amount)} into ${type} ${asset} at $${target.toLocaleString()} (${Math.abs(offset * 100).toFixed(1)}% offset).`, 'info', nextDayNum);
          }
        }
      }
    }

      return updated;
    });

    if (settlement) {
      if (!isAutoMode) setActiveInvestment(null); 
      const msg = settlement.isHit 
        ? `${settlement.type} HIT! Received ${formatCrypto(settlement.principalReturn + settlement.interestReturn)} ${settlement.currency}.`
        : `${settlement.type} MISSED. Returned ${settlement.currency === 'USDT' ? formatCurrency(settlement.principalReturn + settlement.interestReturn) : formatCrypto(settlement.principalReturn + settlement.interestReturn)} ${settlement.currency}.`;
      addLog(msg, settlement.isHit ? 'success' : 'info', nextDayNum);
    }

    addLog(`Received daily income of $0.10 USDT.`, 'info', nextDayNum);
  };

  const addLog = (message: string, type: LogEntry['type'], day: number) => {
    setLogs(prev => [...prev, { day, message, type }]);
  };

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isAutoNextDay) {
      interval = setInterval(() => {
        nextDay();
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isAutoNextDay, market.day]); // Depend on market.day to ensure nextDay has fresh state if needed, though state updates handle it.

  const handleInvest = (type: InvestmentType, asset: Asset | null, target: number, apr: number, offset?: number) => {
    let amount = isMaxMode ? (type === 'Sell High' && asset ? wallet[asset] : wallet.USDT) : parseFloat(customAmount);
    
    if (isNaN(amount) || amount <= 0) return addLog("Invalid investment amount.", 'error', market.day);

    if (type === 'Buy Low') {
      if (wallet.USDT < amount) return addLog("Insufficient USDT for Buy Low.", 'error', market.day);
      setWallet(prev => ({ ...prev, USDT: prev.USDT - amount }));
    } else if (type === 'Sell High' && asset) {
      if (wallet[asset] < amount) return addLog(`Insufficient ${asset} for Sell High.`, 'error', market.day);
      setWallet(prev => ({ ...prev, [asset]: prev[asset] - amount }));
    }
    setActiveInvestment({ type, asset, amount, target, apr, offset });
    // Always update the template if it's a Buy Low or Sell High investment
    if (type && asset && offset !== undefined) {
      setAutoTemplate({ type: type as 'Buy Low' | 'Sell High', asset, offset });
    }
    addLog(`Active ${type} on ${asset} at ${target.toLocaleString()} (${apr.toFixed(1)}% APR).`, 'info', market.day);
  };

  const activeValue = activeInvestment 
    ? (activeInvestment.type === 'Buy Low' 
        ? activeInvestment.amount 
        : activeInvestment.amount * (activeInvestment.asset === 'BTC' ? market.prices.BTC : market.prices.ETH))
    : 0;

  // Unrealized Gains calculation
  const btcUnrealized = wallet.BTC > 0 ? (wallet.BTC * market.prices.BTC) - wallet.totalCostBTC : 0;
  const ethUnrealized = wallet.ETH > 0 ? (wallet.ETH * market.prices.ETH) - wallet.totalCostETH : 0;
  
  // If we have an active Sell High, we should also consider its unrealized gain/loss relative to cost
  let activeUnrealized = 0;
  if (activeInvestment && activeInvestment.type === 'Sell High' && activeInvestment.asset) {
    const asset = activeInvestment.asset;
    const avgCost = asset === 'BTC' ? (wallet.totalCostBTC / (wallet.BTC + activeInvestment.amount)) : (wallet.totalCostETH / (wallet.ETH + activeInvestment.amount));
    activeUnrealized = (market.prices[asset] - avgCost) * activeInvestment.amount;
  }

  const totalCapitalGains = wallet.totalCapitalGains + btcUnrealized + ethUnrealized + activeUnrealized;
  const totalIncome = market.day * DAILY_USDT_INCOME;
  
  // Actual real-time calculation of Net Worth from all liquid balances and active investments
  const netWorth = wallet.USDT + (wallet.BTC * market.prices.BTC) + (wallet.ETH * market.prices.ETH) + activeValue;

  const chartData = useMemo(() => {
    return market.priceHistory.map(p => ({
      day: p.day,
      BTC: p.BTC,
      ETH: p.ETH,
    }));
  }, [market.priceHistory]);

  const btcOptions = generateOptions('BTC', market.prices.BTC, market.volatility);
  const ethOptions = generateOptions('ETH', market.prices.ETH, market.volatility);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="h-screen overflow-hidden bg-[#E4E3E0] text-[#141414] font-sans selection:bg-[#141414] selection:text-[#E4E3E0] flex flex-col">
      {/* Chart Modal */}
      <AnimatePresence>
        {showChart.open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 md:p-8"
            onClick={() => setShowChart({ ...showChart, open: false })}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-[#E4E3E0] w-full max-w-5xl h-[80vh] rounded-xl overflow-hidden flex flex-col shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="p-6 border-b border-[#141414]/10 flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight uppercase">
                    {showChart.asset === 'Both' ? 'Market Overview' : `${showChart.asset} Price History`}
                  </h2>
                  <p className="text-xs opacity-50 font-mono">Day 1 to Day {market.day}</p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex bg-white/50 p-1 rounded-lg border border-[#141414]/10">
                    {(['BTC', 'ETH', 'Both'] as const).map((a) => (
                      <button
                        key={a}
                        onClick={() => setShowChart({ ...showChart, asset: a })}
                        className={cn(
                          "px-3 py-1 text-xs font-bold rounded-md transition-all",
                          showChart.asset === a ? "bg-[#141414] text-white" : "hover:bg-black/5"
                        )}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => setShowChart({ ...showChart, open: false })}
                    className="p-2 hover:bg-black/5 rounded-full transition-colors"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="flex-1 p-6 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="colorBTC" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#F7931A" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#F7931A" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorETH" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#627EEA" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#627EEA" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#141414" vertical={false} opacity={0.1} />
                    <XAxis 
                      dataKey="day" 
                      stroke="#141414" 
                      fontSize={10} 
                      tickLine={false} 
                      axisLine={false}
                      tickFormatter={(val) => `D${val}`}
                    />
                    <YAxis 
                      stroke="#141414" 
                      fontSize={10} 
                      tickLine={false} 
                      axisLine={false}
                      tickFormatter={(val) => `$${val > 1000 ? (val/1000).toFixed(0) + 'k' : val}`}
                      orientation="right"
                    />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#E4E3E0', border: '1px solid #141414', borderRadius: '8px', fontSize: '12px' }}
                      labelStyle={{ fontWeight: 'bold', marginBottom: '4px' }}
                      labelFormatter={(val) => `Day ${val}`}
                    />
                    {(showChart.asset === 'BTC' || showChart.asset === 'Both') && (
                      <Area 
                        type="monotone" 
                        dataKey="BTC" 
                        stroke="#F7931A" 
                        strokeWidth={2}
                        fillOpacity={1} 
                        fill="url(#colorBTC)" 
                        animationDuration={1000}
                      />
                    )}
                    {(showChart.asset === 'ETH' || showChart.asset === 'Both') && (
                      <Area 
                        type="monotone" 
                        dataKey="ETH" 
                        stroke="#627EEA" 
                        strokeWidth={2}
                        fillOpacity={1} 
                        fill="url(#colorETH)" 
                        animationDuration={1000}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header / Market Status */}
      <header className="border-b border-[#141414] p-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="bg-[#141414] text-[#E4E3E0] p-1.5 rounded-sm">
            <Zap size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold uppercase tracking-tighter leading-none">Laliguras Simulator</h1>
            <p className="text-[10px] font-mono opacity-60">v1.1.0 | 40% HIT PROBABILITY</p>
          </div>
        </div>

        <div className="flex gap-6">
          <div className="flex flex-col">
            <span className="text-[9px] uppercase font-bold opacity-50">Day</span>
            <span className="text-xl font-bold font-mono tracking-tighter leading-none">{market.day}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-[9px] uppercase font-bold opacity-50">Phase</span>
            <span className={cn(
              "text-xl font-bold italic font-serif tracking-tighter leading-none",
              market.phase === 'Bull' || market.phase === 'Recovery' ? "text-green-700" : 
              market.phase === 'Bear' || market.phase === 'Crash' ? "text-red-700" : ""
            )}>
              {market.phase}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[9px] uppercase font-bold opacity-50">Volatility</span>
            <span className="text-xl font-bold font-mono tracking-tighter uppercase leading-none">{market.volatility}</span>
          </div>
        </div>

        <div className="flex gap-2">
          <button 
            onClick={() => setIsAutoNextDay(!isAutoNextDay)}
            className={cn(
              "text-[10px] font-bold uppercase px-3 py-1.5 rounded-sm transition-colors border",
              isAutoNextDay 
                ? "bg-orange-100 text-orange-700 border-orange-200" 
                : "bg-white text-[#141414] border-[#141414]/20 hover:bg-[#141414]/5"
            )}
          >
            {isAutoNextDay ? "Stop Auto" : "Auto Next Day"}
          </button>
          <button 
            onClick={resetGame}
            className="bg-red-100 text-red-700 border border-red-200 text-[10px] font-bold uppercase px-3 py-1.5 rounded-sm hover:bg-red-200 transition-colors"
          >
            Reset
          </button>
          <button 
            onClick={nextDay}
            className="bg-[#141414] text-[#E4E3E0] text-[10px] font-bold uppercase px-4 py-1.5 rounded-sm hover:bg-[#141414]/80 transition-colors flex items-center gap-1"
          >
            Next Day <ArrowRight size={12} />
          </button>
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-0 overflow-hidden">
        {/* Left Column: Wallet & Prices */}
        <div className="lg:col-span-3 border-r border-[#141414] flex flex-col overflow-y-auto">
          {/* Market Cycle Info */}
          <section className="p-4 border-b border-[#141414] bg-blue-50/30">
            <h2 className="text-[10px] uppercase font-bold opacity-50 mb-2 flex items-center gap-1">
              <History size={10} /> Market Cycle Info
            </h2>
            <div className="text-[10px] space-y-2 leading-tight">
              <p>
                <span className="font-bold">Bull Cycle:</span> BTC can reach <span className="text-green-700 font-bold">$150k - $320k</span>. Usually lasts 12-24 months.
              </p>
              <p>
                <span className="font-bold">Bear Cycle:</span> BTC often drops <span className="text-red-700 font-bold">60-75%</span> from peak, but rarely below $15k.
              </p>
              <p className="opacity-60 italic">
                Current phase ends in {market.phaseDaysRemaining} days.
              </p>
            </div>
          </section>

          {/* Prices */}
          <section className="p-4 border-b border-[#141414]">
            <h2 className="text-[10px] uppercase font-bold opacity-50 mb-3">Market Prices</h2>
            <div className="space-y-4">
              <div 
                className="flex justify-between items-end border-b border-[#141414]/10 pb-1 group cursor-pointer hover:bg-black/5 transition-colors p-1 rounded"
                onClick={() => setShowChart({ open: true, asset: 'BTC' })}
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">BTC</span>
                  <Maximize2 size={10} className="opacity-0 group-hover:opacity-40 transition-opacity" />
                </div>
                <span className="font-mono text-base">{formatCurrency(market.prices.BTC)}</span>
              </div>
              <div 
                className="flex justify-between items-end border-b border-[#141414]/10 pb-1 group cursor-pointer hover:bg-black/5 transition-colors p-1 rounded"
                onClick={() => setShowChart({ open: true, asset: 'ETH' })}
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">ETH</span>
                  <Maximize2 size={10} className="opacity-0 group-hover:opacity-40 transition-opacity" />
                </div>
                <span className="font-mono text-base">{formatCurrency(market.prices.ETH)}</span>
              </div>
            </div>
          </section>

          {/* Wallet */}
          <section className="p-4 flex-1">
            <h2 className="text-[10px] uppercase font-bold opacity-50 mb-3">Your Wallet</h2>
            <div className="space-y-4">
              <div className="bg-[#141414] text-[#E4E3E0] p-3 rounded-sm">
                <span className="text-[9px] uppercase font-bold opacity-50">Net Worth</span>
                <div className="text-2xl font-bold font-mono tracking-tighter">{formatCurrency(netWorth)}</div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="border border-[#141414] p-2 bg-green-50/50">
                  <span className="text-[9px] uppercase font-bold opacity-50 block">Capital Gains</span>
                  <span className={cn(
                    "font-mono font-bold text-xs",
                    totalCapitalGains >= 0 ? "text-green-700" : "text-red-700"
                  )}>
                    {formatCurrency(totalCapitalGains)}
                  </span>
                </div>
                <div className="border border-[#141414] p-2 bg-blue-50/50">
                  <span className="text-[9px] uppercase font-bold opacity-50 block">APR Earnings</span>
                  <span className="font-mono font-bold text-xs text-blue-700">
                    {formatCurrency(wallet.totalAprEarnings)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <div className="border border-[#141414] p-2 bg-white/50">
                  <span className="text-[9px] uppercase font-bold opacity-50 block">USDT</span>
                  <span className="font-mono font-bold text-sm">{formatCurrency(wallet.USDT)}</span>
                </div>
                
                <div className="border border-[#141414] p-2 bg-white/50">
                  <span className="text-[9px] uppercase font-bold opacity-50 block">BTC</span>
                  <span className="font-mono font-bold text-sm">{formatCrypto(wallet.BTC)}</span>
                  <div className="flex justify-between items-center mt-1">
                    <span className="text-[9px] opacity-50">{formatCurrency(wallet.BTC * market.prices.BTC)}</span>
                    { (wallet.BTC > 0 || (activeInvestment?.asset === 'BTC' && activeInvestment.type === 'Sell High')) && (
                      <span className="text-[8px] font-mono font-bold text-blue-700 bg-blue-50 px-1 rounded-sm border border-blue-100">
                        Avg: ${Math.round(wallet.totalCostBTC / (wallet.BTC + (activeInvestment?.asset === 'BTC' && activeInvestment.type === 'Sell High' ? activeInvestment.amount : 0))).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
                <div className="border border-[#141414] p-2 bg-white/50">
                  <span className="text-[9px] uppercase font-bold opacity-50 block">ETH</span>
                  <span className="font-mono font-bold text-sm">{formatCrypto(wallet.ETH)}</span>
                  <div className="flex justify-between items-center mt-1">
                    <span className="text-[9px] opacity-50">{formatCurrency(wallet.ETH * market.prices.ETH)}</span>
                    { (wallet.ETH > 0 || (activeInvestment?.asset === 'ETH' && activeInvestment.type === 'Sell High')) && (
                      <span className="text-[8px] font-mono font-bold text-blue-700 bg-blue-50 px-1 rounded-sm border border-blue-100">
                        Avg: ${Math.round(wallet.totalCostETH / (wallet.ETH + (activeInvestment?.asset === 'ETH' && activeInvestment.type === 'Sell High' ? activeInvestment.amount : 0))).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Active Investment */}
          <section className="p-4 border-t border-[#141414] bg-[#141414]/5">
            <h2 className="text-[10px] uppercase font-bold opacity-50 mb-2">Active Investment</h2>
            {activeInvestment ? (
              <div className="space-y-1">
                <div className="flex justify-between font-bold text-xs">
                  <span>{activeInvestment.type} {activeInvestment.asset}</span>
                  <span className="text-green-700">{activeInvestment.apr.toFixed(1)}%</span>
                </div>
                <div className="text-[10px] font-mono flex justify-between">
                  <span className="opacity-60">Target:</span>
                  <span>${activeInvestment.target.toLocaleString()}</span>
                </div>
                <div className="text-[10px] font-mono flex justify-between">
                  <span className="opacity-60">Amt:</span>
                  <span>{activeInvestment.type === 'Buy Low' ? formatCurrency(activeInvestment.amount) : `${formatCrypto(activeInvestment.amount)} ${activeInvestment.asset}`}</span>
                </div>
              </div>
            ) : (
              <div className="text-[10px] italic opacity-50">None active.</div>
            )}
          </section>
        </div>

        {/* Middle Column: Investment Options */}
        <div className="lg:col-span-6 border-r border-[#141414] flex flex-col overflow-hidden">
          <div className="p-4 border-b border-[#141414] bg-white/30 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <label className="text-[10px] uppercase font-bold opacity-50">Amount:</label>
              <input 
                type={isMaxMode ? "text" : "number"}
                value={isMaxMode ? "MAX ACTIVE" : customAmount}
                onChange={(e) => {
                  if (!isMaxMode) {
                    setCustomAmount(e.target.value);
                  }
                }}
                onFocus={(e) => {
                  if (isMaxMode) {
                    setIsMaxMode(false);
                    setCustomAmount('0.10');
                  }
                }}
                step="0.01"
                className={cn(
                  "bg-white border border-[#141414] px-2 py-1 text-xs font-mono w-28 focus:outline-none focus:ring-1 focus:ring-[#141414]",
                  isMaxMode && "font-bold text-center bg-yellow-50"
                )}
              />
            </div>
            <div className="flex gap-2">
              
              <button 
                onClick={() => setIsMaxMode(!isMaxMode)}
                className={cn(
                  "text-[9px] uppercase font-bold border border-[#141414] px-2 py-1 transition-colors",
                  isMaxMode ? "bg-[#141414] text-[#E4E3E0]" : "hover:bg-[#141414] hover:text-[#E4E3E0]"
                )}
              >
                {isMaxMode ? "MAX ACTIVE" : "MAX USDT"}
              </button>
              <button 
                onClick={() => {
                  const nextState = !isAutoMode;
                  setIsAutoMode(nextState);
                  if (nextState && activeInvestment && activeInvestment.type !== 'Safe Earn' && activeInvestment.offset !== undefined) {
                    setAutoTemplate({ 
                      type: activeInvestment.type as 'Buy Low' | 'Sell High', 
                      asset: activeInvestment.asset as Asset, 
                      offset: activeInvestment.offset 
                    });
                  }
                }}
                className={cn(
                  "text-[9px] uppercase font-bold border border-[#141414] px-2 py-1 transition-colors",
                  isAutoMode ? "bg-[#141414] text-[#E4E3E0]" : "hover:bg-[#141414] hover:text-[#E4E3E0]"
                )}
              >
                {isAutoMode ? "AUTO ACTIVE" : "AUTO REINVEST"}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {/* BTC Section */}
            <div className="border-b border-[#141414]">
              <div className="bg-[#141414] text-[#E4E3E0] px-4 py-1.5 text-[9px] uppercase font-bold tracking-widest">Bitcoin (BTC)</div>
              <div className="grid grid-cols-2 divide-x divide-[#141414]/10">
                <div className="divide-y divide-[#141414]/10">
                  {btcOptions.buyLow.map((opt, i) => {
                    const isAuto = isAutoMode && autoTemplate?.type === 'Buy Low' && autoTemplate?.asset === 'BTC' && Math.abs(autoTemplate.offset - opt.offset) < 0.0001;
                    return (
                      <div 
                        key={i} 
                        className={cn(
                          "p-3 transition-colors group cursor-pointer flex justify-between items-center border-l-4",
                          isAuto ? "bg-[#141414] text-[#E4E3E0] border-yellow-400" : "hover:bg-[#141414] hover:text-[#E4E3E0] border-transparent"
                        )} 
                        onClick={() => handleInvest('Buy Low', 'BTC', opt.target, opt.apr, opt.offset)}
                      >
                        <div>
                          <div className="text-[8px] uppercase font-bold opacity-50 group-hover:opacity-100">Buy Low</div>
                          <div className="text-xs font-bold font-mono">${opt.target.toLocaleString()}</div>
                          <div className="text-[7px] opacity-50 uppercase">{Math.abs(opt.offset * 100).toFixed(1)}% below</div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold italic font-serif leading-none">{opt.apr.toFixed(0)}%</div>
                          <div className="text-[8px] uppercase font-bold opacity-50">APR</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="divide-y divide-[#141414]/10">
                  {btcOptions.sellHigh.map((opt, i) => {
                    const isAuto = isAutoMode && autoTemplate?.type === 'Sell High' && autoTemplate?.asset === 'BTC' && Math.abs(autoTemplate.offset - opt.offset) < 0.0001;
                    return (
                      <div 
                        key={i} 
                        className={cn(
                          "p-3 transition-colors group cursor-pointer flex justify-between items-center border-l-4",
                          isAuto ? "bg-[#141414] text-[#E4E3E0] border-yellow-400" : "hover:bg-[#141414] hover:text-[#E4E3E0] border-transparent"
                        )} 
                        onClick={() => handleInvest('Sell High', 'BTC', opt.target, opt.apr, opt.offset)}
                      >
                        <div>
                          <div className="text-[8px] uppercase font-bold opacity-50 group-hover:opacity-100">Sell High</div>
                          <div className="text-xs font-bold font-mono">${opt.target.toLocaleString()}</div>
                          <div className="text-[7px] opacity-50 uppercase">{Math.abs(opt.offset * 100).toFixed(1)}% above</div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold italic font-serif leading-none">{opt.apr.toFixed(0)}%</div>
                          <div className="text-[8px] uppercase font-bold opacity-50">APR</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* ETH Section */}
            <div>
              <div className="bg-[#141414] text-[#E4E3E0] px-4 py-1.5 text-[9px] uppercase font-bold tracking-widest">Ethereum (ETH)</div>
              <div className="grid grid-cols-2 divide-x divide-[#141414]/10">
                <div className="divide-y divide-[#141414]/10">
                  {ethOptions.buyLow.map((opt, i) => {
                    const isAuto = isAutoMode && autoTemplate?.type === 'Buy Low' && autoTemplate?.asset === 'ETH' && Math.abs(autoTemplate.offset - opt.offset) < 0.0001;
                    return (
                      <div 
                        key={i} 
                        className={cn(
                          "p-3 transition-colors group cursor-pointer flex justify-between items-center border-l-4",
                          isAuto ? "bg-[#141414] text-[#E4E3E0] border-yellow-400" : "hover:bg-[#141414] hover:text-[#E4E3E0] border-transparent"
                        )} 
                        onClick={() => handleInvest('Buy Low', 'ETH', opt.target, opt.apr, opt.offset)}
                      >
                        <div>
                          <div className="text-[8px] uppercase font-bold opacity-50 group-hover:opacity-100">Buy Low</div>
                          <div className="text-xs font-bold font-mono">${opt.target.toLocaleString()}</div>
                          <div className="text-[7px] opacity-50 uppercase">{Math.abs(opt.offset * 100).toFixed(1)}% below</div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold italic font-serif leading-none">{opt.apr.toFixed(0)}%</div>
                          <div className="text-[8px] uppercase font-bold opacity-50">APR</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="divide-y divide-[#141414]/10">
                  {ethOptions.sellHigh.map((opt, i) => {
                    const isAuto = isAutoMode && autoTemplate?.type === 'Sell High' && autoTemplate?.asset === 'ETH' && Math.abs(autoTemplate.offset - opt.offset) < 0.0001;
                    return (
                      <div 
                        key={i} 
                        className={cn(
                          "p-3 transition-colors group cursor-pointer flex justify-between items-center border-l-4",
                          isAuto ? "bg-[#141414] text-[#E4E3E0] border-yellow-400" : "hover:bg-[#141414] hover:text-[#E4E3E0] border-transparent"
                        )} 
                        onClick={() => handleInvest('Sell High', 'ETH', opt.target, opt.apr, opt.offset)}
                      >
                        <div>
                          <div className="text-[8px] uppercase font-bold opacity-50 group-hover:opacity-100">Sell High</div>
                          <div className="text-xs font-bold font-mono">${opt.target.toLocaleString()}</div>
                          <div className="text-[7px] opacity-50 uppercase">{Math.abs(opt.offset * 100).toFixed(1)}% above</div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold italic font-serif leading-none">{opt.apr.toFixed(0)}%</div>
                          <div className="text-[8px] uppercase font-bold opacity-50">APR</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Logs */}
        <div className="lg:col-span-3 flex flex-col overflow-hidden">
          <div className="p-4 border-b border-[#141414] shrink-0">
            <h2 className="text-[10px] uppercase font-bold opacity-50">Activity Log</h2>
          </div>
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-2 font-mono text-[10px]">
            <AnimatePresence mode="popLayout">
              {logs.map((log, i) => (
                <motion.div 
                  initial={{ opacity: 0, x: 5 }}
                  animate={{ opacity: 1, x: 0 }}
                  key={i} 
                  className={cn(
                    "p-1.5 border-l-2",
                    log.type === 'success' ? "border-green-600 bg-green-50/50" :
                    log.type === 'warning' ? "border-orange-600 bg-orange-50/50" :
                    log.type === 'error' ? "border-red-600 bg-red-50/50" : "border-[#141414] bg-white/30"
                  )}
                >
                  <span className="opacity-40 mr-1">D{log.day}</span>
                  {log.message}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#141414] p-2 text-[9px] font-mono opacity-40 flex justify-between shrink-0">
        <span>&copy; 2026 LALIGURAS SIMULATION SYSTEMS</span>
        <span className="flex gap-4">
          <span>USDT: $0.10/day</span>
          <span>HIT: 40%</span>
        </span>
      </footer>

      {/* Settlement Modal Removed */}
      <AnimatePresence>
        {/* Modal removed as per user request */}
      </AnimatePresence>
    </div>
  );
}
