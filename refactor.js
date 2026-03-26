import fs from 'fs';

let code = fs.readFileSync('src/App.tsx', 'utf-8');

// 1. InvestmentType
code = code.replace("type InvestmentType = 'Buy Low' | 'Sell High' | 'Safe Earn' | null;", "type InvestmentType = 'Buy Low' | 'Sell High' | null;");

// 2. WalletState
code = code.replace("  SafeEarn: number;\n", "");

// 3. Constant
code = code.replace("const SAFE_EARN_APR = 0.05;\n", 
`const AUTO_EARN_USDT_APR = 0.10;
const AUTO_EARN_BTC_APR = 0.01;
const AUTO_EARN_ETH_APR = 0.02;
`);

// 4. Initial state
code = code.replace(/    SafeEarn: 0,\n/g, "");

// 5. Settlement isHit logic
code = code.replace("      if (type === 'Safe Earn') isHit = true;\n", "");

// 6. Settlement block
const safeEarnBlock = `      } else if (type === 'Safe Earn') {
        settlement = {
          type, asset: null, amount, target: 0, apr, isHit: true,
          principalReturn: principal,
          interestReturn: interest,
          currency: 'USDT'
        };
      }`;
code = code.replace(safeEarnBlock, "      }");

// 7. Auto earn interest injection
const oldInterest = `      // Safe Earn Interest
      if (updated.SafeEarn > 0) {
        const interest = updated.SafeEarn * (SAFE_EARN_APR / 365);
        updated.SafeEarn += interest;
        updated.totalAprEarnings += interest;
      }`;
const newInterest = `      // Auto Earn Interest on IDLE balances
      const usdtInterest = updated.USDT * (AUTO_EARN_USDT_APR / 365);
      updated.USDT += usdtInterest;
      
      const btcInterest = updated.BTC * (AUTO_EARN_BTC_APR / 365);
      updated.BTC += btcInterest;
      
      const ethInterest = updated.ETH * (AUTO_EARN_ETH_APR / 365);
      updated.ETH += ethInterest;
      
      updated.totalAprEarnings += usdtInterest + (btcInterest * newPrices.BTC) + (ethInterest * newPrices.ETH);`;
code = code.replace(oldInterest, newInterest);

// 8. handleInvest removal
const oldHandleInvest = `    if (type === 'Safe Earn') {
      if (wallet.USDT < amount) return addLog("Insufficient USDT for Safe Earn.", 'error', market.day);
      setWallet(prev => ({ ...prev, USDT: prev.USDT - amount, SafeEarn: prev.SafeEarn + amount }));
      addLog(\`Allocated \${formatCurrency(amount)} to Safe Earn.\`, 'info', market.day);
    } else {
      if (type === 'Buy Low') {
        if (wallet.USDT < amount) return addLog("Insufficient USDT for Buy Low.", 'error', market.day);
        setWallet(prev => ({ ...prev, USDT: prev.USDT - amount }));
      } else if (type === 'Sell High' && asset) {
        if (wallet[asset] < amount) return addLog(\`Insufficient \${asset} for Sell High.\`, 'error', market.day);
        setWallet(prev => ({ ...prev, [asset]: prev[asset] - amount }));
      }
      setActiveInvestment({ type, asset, amount, target, apr, offset });
      // Always update the template if it's a Buy Low or Sell High investment
      if (type && asset && offset !== undefined) {
        setAutoTemplate({ type: type as 'Buy Low' | 'Sell High', asset, offset });
      }
      addLog(\`Active \${type} on \${asset} at $\${target.toLocaleString()} (\${apr.toFixed(1)}% APR).\`, 'info', market.day);
    }`;

const newHandleInvest = `    if (type === 'Buy Low') {
      if (wallet.USDT < amount) return addLog("Insufficient USDT for Buy Low.", 'error', market.day);
      setWallet(prev => ({ ...prev, USDT: prev.USDT - amount }));
    } else if (type === 'Sell High' && asset) {
      if (wallet[asset] < amount) return addLog(\`Insufficient \${asset} for Sell High.\`, 'error', market.day);
      setWallet(prev => ({ ...prev, [asset]: prev[asset] - amount }));
    }
    setActiveInvestment({ type, asset, amount, target, apr, offset });
    // Always update the template if it's a Buy Low or Sell High investment
    if (type && asset && offset !== undefined) {
      setAutoTemplate({ type: type as 'Buy Low' | 'Sell High', asset, offset });
    }
    addLog(\`Active \${type} on \${asset} at $\${target.toLocaleString()} (\${apr.toFixed(1)}% APR).\`, 'info', market.day);`;
code = code.replace(oldHandleInvest, newHandleInvest);

// 9. Net worth Calc
const oldNetWorth = `  // User's requested formula: Networth = total daily income + APR earnings + Capital gains
  const netWorth = totalIncome + wallet.totalAprEarnings + totalCapitalGains;`;
const newNetWorth = `  // Actual real-time calculation of Net Worth from all liquid balances and active investments
  const netWorth = wallet.USDT + (wallet.BTC * market.prices.BTC) + (wallet.ETH * market.prices.ETH) + activeValue;`;
code = code.replace(oldNetWorth, newNetWorth);

// 10. UI elements
const safeEarnSpan = `<div className="border border-[#141414] p-2 bg-white/50">
                  <span className="text-[9px] uppercase font-bold opacity-50 block">Safe Earn</span>
                  <span className="font-mono font-bold text-sm">{formatCurrency(wallet.SafeEarn)}</span>
                </div>`;
code = code.replace(safeEarnSpan, "");

const safeEarnButton = `<button 
                onClick={() => handleInvest('Safe Earn', null, 0, 5)}
                className="text-[9px] uppercase font-bold border border-[#141414] px-2 py-1 hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
              >
                Safe Earn (5%)
              </button>`;
code = code.replace(safeEarnButton, "");

fs.writeFileSync('src/App.tsx', code, 'utf-8');
console.log("Refactoring complete");
